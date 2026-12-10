// Orchestrator: node run.mjs [--trials 10] [--pairs ...] [--scenarios first,messages,reconnect] [--timeout 60]
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { parseArgs } from 'node:util';
import http from 'node:http';
import { chromium } from 'playwright';
import { startRelay } from './relay.mjs';

const HERE = import.meta.dirname;
const CACHE = path.join(HERE, '.cache');
const LIB = process.env.EVAL_NATIVE_LIB || path.join(HERE, '../Packages/com.tik-choco.mistlib/Runtime/Plugins/Linux/x86_64/libmistlib.so');
const { values: opt } = parseArgs({ options: {
  trials: { type: 'string', default: '10' },
  pairs: { type: 'string', default: 'native-native,native-web,web-web,csharp-native' },
  scenarios: { type: 'string', default: 'first,messages,reconnect' },
  timeout: { type: 'string', default: '60' },
  'chromium-mdns': { type: 'boolean', default: false },
} });
const TRIALS = Number(opt.trials);
const TIMEOUT = Number(opt.timeout) * 1000;
const SCENARIOS = opt.scenarios.split(',');
// 'reconnect' runs all of these; each can also be named on its own.
const RECONNECT = ['kill-only', 'kill-same-id', 'kill-new-id', 'reinit-new-id'];
const METHODS = ['ReliableOrdered', 'UnreliableOrdered', 'Unreliable', 'ReliableUnordered'];
const COUNT = 200;
const HELLO_METHOD = Number(process.env.EVAL_HELLO_METHOD ?? 3); // ReliableUnordered
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = () => crypto.randomBytes(6).toString('hex');

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outDir = path.join(HERE, 'results', stamp);
const tmpRoot = path.join(CACHE, 'tmp', stamp);
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(tmpRoot, { recursive: true });

// ---- peers ----
const live = new Set();
const versions = {};

class PeerBase {
  constructor(type) {
    this.type = type;
    this.events = [];
    this.waiters = new Set();
    this.stderr = '';
  }
  push(e) {
    this.events.push(e);
    for (const w of [...this.waiters]) w(e);
  }
  // Resolves with the first matching event at or after index `from`, or null on timeout/exit.
  wait(match, ms = TIMEOUT, from = 0) {
    const found = this.events.slice(from).find(match);
    if (found) return Promise.resolve(found);
    return new Promise((resolve) => {
      const done = (value) => { clearTimeout(timer); this.waiters.delete(waiter); resolve(value); };
      const waiter = (e) => { if (match(e)) done(e); else if (e.ev === 'exit') done(null); };
      const timer = setTimeout(done, Math.max(0, ms), null);
      this.waiters.add(waiter);
    });
  }
}

class ProcessPeer extends PeerBase {
  constructor(type) {
    super(type);
    const dir = fs.mkdtempSync(path.join(tmpRoot, `${type}-`));
    const [cmd, args] = type === 'native'
      ? ['python3', ['-I', path.join(HERE, 'native_peer.py'), LIB]]
      : [path.join(CACHE, 'dotnet/dotnet'), [path.join(HERE, 'csharp/bin/Release/net8.0/MistEvalPeer.dll'), LIB]];
    this.proc = spawn(cmd, args, { cwd: dir, env: { ...process.env, TMPDIR: dir, RUST_LOG: 'off',
      DOTNET_CLI_HOME: CACHE, DOTNET_CLI_TELEMETRY_OPTOUT: '1' } });
    live.add(this.proc);
    this.proc.stderr.on('data', (d) => { this.stderr = (this.stderr + d).slice(-4000); });
    this.proc.stdin.on('error', () => {});
    this.proc.on('error', (e) => this.push({ ev: 'exit', error: e.message }));
    this.proc.on('exit', (code, signal) => { live.delete(this.proc); this.push({ ev: 'exit', code, signal }); });
    readline.createInterface({ input: this.proc.stdout }).on('line', (line) => {
      try { this.push(JSON.parse(line)); } catch { this.stderr += line + '\n'; }
    });
  }
  send(cmd) { if (this.proc.stdin.writable) this.proc.stdin.write(JSON.stringify(cmd) + '\n'); }
  kill() { this.proc.kill('SIGKILL'); }
}

// One browser tab per peer, each in its own context, so the wasm engine is per peer.
// "kill" closes the tab without leaving the room, the browser analogue of a crashed process.
class WebPeer extends PeerBase {
  constructor() {
    super('web');
    this.closed = false;
    this.opened = this.open().catch((e) => { this.stderr += e.stack; this.push({ ev: 'exit', error: e.message }); });
  }
  async open() {
    const b = await getBrowser();
    this.context = await b.newContext();
    await this.context.route('**/*', (route) => {
      const { hostname } = new URL(route.request().url());
      if (hostname === '127.0.0.1' || hostname === 'localhost') return route.continue();
      blockedRequests.push(route.request().url());
      return route.abort();
    });
    this.page = await this.context.newPage();
    await this.page.exposeFunction('peerEmit', (e) => this.push(e));
    this.page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') this.stderr = (this.stderr + m.text() + '\n').slice(-4000); });
    this.page.on('pageerror', (e) => { this.stderr = (this.stderr + e.message + '\n').slice(-4000); });
    await this.page.goto(`${httpBase}/web_peer.html`);
  }
  send(cmd) {
    this.opened.then(() => this.closed || this.page.evaluate((c) => window.peerCommand(c), cmd)).catch(() => {});
  }
  kill() {
    if (this.closed) return;
    this.closed = true;
    this.context?.close().catch(() => {});
    this.push({ ev: 'exit', signal: 'tab-closed' });
  }
}

class Peer {
  constructor(type) { return type === 'web' ? new WebPeer() : new ProcessPeer(type); }
}

let browserPromise;
let browserVersion;
const blockedRequests = [];
function getBrowser() {
  browserPromise ??= chromium.launch({ headless: true,
    args: opt['chromium-mdns'] ? [] : ['--disable-features=WebRtcHideLocalIpsWithMdns'] })
    .then((b) => { browserVersion = b.version(); return b; });
  return browserPromise;
}

const httpServer = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const file = path.normalize(path.join(HERE, decodeURIComponent(url.pathname)));
  const allowed = file === path.join(HERE, 'web_peer.html') ||
    file.startsWith(path.join(HERE, 'node_modules/@tik-choco/mistlib') + path.sep);
  if (!allowed || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  const type = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm' }[path.extname(file)];
  res.writeHead(200, { 'content-type': type ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => httpServer.listen(0, '127.0.0.1', r));
const httpBase = `http://127.0.0.1:${httpServer.address().port}`;

const isMist = (kind, from) => (e) => e.ev === 'mist' && e.kind === kind && (from === undefined || e.from === from);

let config; // set in main()
async function start(type, nodeId = `${type}-${rand()}`) {
  const peer = new Peer(type);
  peer.nodeId = nodeId;
  const ready = await peer.wait((e) => e.ev === 'ready', 30000);
  if (!ready) { peer.kill(); throw new Error(`${type} peer did not start: ${peer.stderr}`); }
  versions[type] = { version: ready.version, buildInfo: ready.buildInfo };
  await init(peer, nodeId);
  return peer;
}

async function init(peer, nodeId) {
  const from = peer.events.length;
  peer.nodeId = nodeId;
  peer.send({ cmd: 'init', nodeId, config });
  const e = await peer.wait((x) => x.ev === 'init', 30000, from);
  if (!e?.ok) throw new Error(`init failed: ${e?.config ?? peer.stderr}`);
  const got = JSON.parse(e.config || '{}');
  const relays = got.signaling?.nostr?.relays;
  const ice = got.iceServers;
  // Abort rather than risk talking to public relays or STUN.
  if (JSON.stringify(relays) !== JSON.stringify(config.signaling.nostr.relays) || ice?.length !== 0) {
    console.error('ISOLATION FAILURE: effective config', { relays, ice });
    cleanup();
    process.exit(2);
  }
  versions.effective = { relays, iceServers: ice };
}

// Retries a tagged hello until `to` receives it. Returns the receipt time or null.
// EVAL_HELLO_AFTER_CONNECTED=1 holds the first send until the sender has seen PeerConnected for the
// receiver, as an application that waits for the event would.
const HELLO_AFTER_CONNECTED = process.env.EVAL_HELLO_AFTER_CONNECTED === '1';
async function hello(src, dst, deadline, from, srcFrom = 0) {
  const tag = rand();
  if (HELLO_AFTER_CONNECTED) await src.wait(isMist(2, dst.nodeId), deadline - Date.now(), srcFrom);
  while (Date.now() < deadline) {
    src.send({ cmd: 'hello', target: dst.nodeId, tag, method: HELLO_METHOD });
    const got = await dst.wait((e) => e.ev === 'hello' && e.tag === tag, 200, from);
    if (got) return got.t;
  }
  return null;
}

// Joins `joiners` to the room and measures from t0 until a and b can message each other.
async function connect(a, b, room, joiners, t0, marks) {
  for (const p of joiners) p.send({ cmd: 'join', room });
  const deadline = Date.now() + TIMEOUT;
  const side = async (me, other, label) => {
    const from = marks.get(me);
    if (joiners.includes(me)) {
      const called = await me.wait((e) => e.ev === 'joinCalled', TIMEOUT, from);
      const joined = await me.wait(isMist(10), TIMEOUT, from);
      if (called && joined) metrics[`${label}RoomJoinedMs`] = joined.t - called.t;
    }
    const connected = await me.wait(isMist(2, other.nodeId), deadline - Date.now(), from);
    if (connected) metrics[`${label}PeerConnectedMs`] = connected.t - t0;
  };
  const metrics = {};
  const connectedBoth = Promise.all([side(a, b, 'a'), side(b, a, 'b')]);
  const [ab, ba] = await Promise.all([hello(a, b, deadline, marks.get(b), marks.get(a)), hello(b, a, deadline, marks.get(a), marks.get(b))]);
  // After a same-id restart the survivor may never report a new PeerConnected; do not block on it.
  await Promise.race([connectedBoth, sleep(2000)]);
  if (ab) metrics.firstMessageAtoBMs = ab - t0;
  if (ba) metrics.firstMessageBtoAMs = ba - t0;
  if (ab && ba) metrics.bidirectionalMs = Math.max(ab, ba) - t0;
  return { ok: Boolean(ab && ba), metrics: { ...metrics },
    reason: ab && ba ? undefined : `no message ${!ab ? 'a->b ' : ''}${!ba ? 'b->a' : ''} within timeout` };
}

const marksFor = (...peers) => new Map(peers.map((p) => [p, p.events.length]));
const diagnostics = (peers) => peers.map((p) => ({ type: p.type, nodeId: p.nodeId,
  events: p.events.filter((e) => e.ev !== 'stats' && e.ev !== 'hello').slice(-60), stderr: p.stderr }));

async function pairUp(types, peers) {
  const a = await start(types[0]);
  peers.push(a);
  const b = await start(types[1]);
  peers.push(b);
  const room = `room-${rand()}`;
  const marks = marksFor(a, b);
  const result = await connect(a, b, room, [a, b], Date.now(), marks);
  return { a, b, room, result };
}

async function messages(a, b, room) {
  const out = [];
  for (const mode of ['direct', 'broadcast']) {
    for (let method = 0; method < METHODS.length; method++) {
      const phase = `${mode}-${method}`;
      const marks = marksFor(a, b);
      for (const [src, dst] of [[a, b], [b, a]]) {
        src.send({ cmd: 'burst', phase, method, count: COUNT, intervalMs: 5,
          target: mode === 'direct' ? dst.nodeId : '', room: mode === 'direct' ? '' : room });
      }
      await Promise.all([a, b].map((p) => p.wait((e) => e.ev === 'burstDone', TIMEOUT, marks.get(p))));
      await sleep(3000);
      for (const [dst, direction] of [[b, 'a->b'], [a, 'b->a']]) {
        dst.send({ cmd: 'stats', phase });
        const s = await dst.wait((e) => e.ev === 'stats' && e.phase === phase, 10000, marks.get(dst));
        const m = s?.methods[method] ?? { unique: 0, dup: 0, outOfOrder: 0, latencies: [] };
        out.push({ mode, method: METHODS[method], direction, sent: COUNT, ...m });
      }
    }
  }
  return out;
}

// Variants: 'a' always survives; 'b' is killed or re-initialised.
async function reconnect(types, variant, peers) {
  let { a, b, room, result } = await pairUp(types, peers);
  if (!result.ok) return { ok: false, reason: `initial connection: ${result.reason}`, metrics: {} };
  await sleep(1000);
  const oldId = b.nodeId;
  const nodeId = variant === 'kill-same-id' ? oldId : `${types[1]}-${rand()}`;
  const marks = marksFor(a);
  const t0 = Date.now();
  const gone = a.wait(isMist(3, oldId), TIMEOUT, marks.get(a));
  let next;
  if (variant === 'reinit-new-id') {
    const from = b.events.length;
    b.send({ cmd: 'leave' });
    await b.wait((e) => e.ev === 'left', 10000, from);
    marks.set(b, b.events.length);
    await init(b, nodeId);
  } else {
    b.kill();
    if (variant === 'kill-only') {
      const e = await gone;
      return { ok: Boolean(e), metrics: e ? { disconnectMs: e.t - t0 } : {},
        reason: e ? undefined : 'no PeerDisconnected within timeout' };
    }
    b = await start(types[1], nodeId);
    peers.push(b);
    marks.set(b, 0);
  }
  next = await connect(a, b, room, [b], t0, marks);
  const e = await gone;
  if (e) next.metrics.disconnectMs = e.t - t0;
  return next;
}

// ---- isolation audit (reads /proc for our own children) ----
const violations = new Map();
let auditSamples = 0;
const loopbackOrAny = (hex) => /^0+$/.test(hex) || (hex.length === 8 ? hex.endsWith('7F')
  : hex === '00000000000000000000000001000000' || (hex.startsWith('0000000000000000FFFF0000') && hex.endsWith('7F')));

// Peer processes plus every descendant of them and of this Node process (Chromium and its
// network service, dotnet), found through /proc/<pid>/stat parent links.
function auditedPids() {
  const parents = new Map();
  for (const entry of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(entry)) continue;
    try {
      const stat = fs.readFileSync(`/proc/${entry}/stat`, 'utf8');
      parents.set(Number(entry), Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]));
    } catch { /* exited */ }
  }
  const pids = new Set([process.pid]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const [pid, ppid] of parents) {
      if (!pids.has(pid) && pids.has(ppid)) { pids.add(pid); grew = true; }
    }
  }
  pids.delete(process.pid); // the orchestrator itself only talks to the loopback relay and HTTP server
  auditedPidCount = Math.max(auditedPidCount, pids.size);
  return pids;
}
let auditedPidCount = 0;

function audit() {
  const inodes = new Map();
  for (const pid of auditedPids()) {
    try {
      for (const fd of fs.readdirSync(`/proc/${pid}/fd`)) {
        try {
          const m = /^socket:\[(\d+)\]$/.exec(fs.readlinkSync(`/proc/${pid}/fd/${fd}`));
          if (m) inodes.set(m[1], pid);
        } catch { /* fd closed */ }
      }
    } catch { /* exited */ }
  }
  for (const table of ['tcp', 'tcp6', 'udp', 'udp6']) {
    for (const line of fs.readFileSync(`/proc/net/${table}`, 'utf8').split('\n').slice(1)) {
      const f = line.trim().split(/\s+/);
      if (f.length > 9 && inodes.has(f[9]) && !loopbackOrAny(f[2].split(':')[0])) {
        violations.set(`${table} ${f[2]}`, { table, remoteHex: f[2], pid: inodes.get(f[9]) });
      }
    }
  }
  auditSamples++;
}

// ---- reporting ----
const pct = (values, p) => {
  if (!values.length) return '-';
  const s = [...values].sort((x, y) => x - y);
  return s[Math.max(0, Math.ceil(p * s.length) - 1)].toFixed(1);
};

function summarize(data) {
  const lines = ['# MistLib connection evaluation', '', '## Versions', '```json',
    JSON.stringify(data.versions, null, 2), '```', '', '## Isolation audit',
    `Non-loopback remote sockets: ${data.audit.violations.length} (${data.audit.samples} samples, ` +
    `up to ${data.audit.maxAuditedProcesses} peer/browser processes). ` +
    'Unconnected UDP destinations are not visible to this audit.',
    `Browser requests to non-loopback hosts (aborted): ${data.audit.blockedBrowserRequests.length}.`,
    `Chromium mDNS host-candidate obfuscation: ${data.options['chromium-mdns'] ? 'on (browser default)' : 'off (--disable-features=WebRtcHideLocalIpsWithMdns)'}.`, '', '## Not run', ''];
  for (const n of data.notRun) lines.push(`- ${n}`);
  const engines = new Set(['native', 'web', 'csharp'].map((k) => data.versions[k]?.version).filter(Boolean));
  if (engines.size > 1) {
    lines.push('', `**Warning:** peers ran different engine versions (${[...engines].join(', ')}). ` +
      'Update `@tik-choco/mistlib` in eval/package.json to the bundled engine version.');
  }
  const hello = METHODS[HELLO_METHOD];
  lines.push('', '## Connection and reconnection', '',
    `Times in ms as median / p95 / max (n). t0 is the join call (\`first\`) or the moment peer b is killed or`,
    `leaves (reconnect scenarios). "Both ways" is when a \`${hello}\` (${HELLO_METHOD}) test message, resent every`,
    '200 ms, has arrived in both directions; a trial succeeds only then (`kill-only`: when PeerDisconnected arrives).',
    '`disconnect` is when the surviving peer a reports PeerDisconnected for the old b.', '',
    '| pair | scenario | success | RoomJoined (b) | PeerConnected (a) | both ways | disconnect |',
    '|---|---|---|---|---|---|---|');
  const cell = (trials, name) => {
    const v = trials.map((t) => t.metrics?.[name]).filter((x) => x !== undefined);
    return v.length ? `${pct(v, 0.5)} / ${pct(v, 0.95)} / ${pct(v, 1)} (${v.length})` : '-';
  };
  for (const [key, trials] of Map.groupBy(data.trials.filter((t) => t.scenario !== 'messages'),
    (t) => `${t.pair} | ${t.scenario}`)) {
    const ok = trials.filter((t) => t.ok).length;
    lines.push(`| ${key} | ${ok}/${trials.length} (${(100 * ok / trials.length).toFixed(0)}%) | ` +
      `${cell(trials, 'bRoomJoinedMs')} | ${cell(trials, 'aPeerConnectedMs')} | ${cell(trials, 'bidirectionalMs')} | ` +
      `${cell(trials, 'disconnectMs')} |`);
  }
  lines.push('', '## Messages', '',
    `${COUNT} messages per method and direction, one every 5 ms, sent right after both-way delivery was confirmed.`,
    'Latency is receive minus send wall-clock time on one machine; browser clocks have 1 ms resolution, so',
    'native-web values can be slightly negative.', '',
    '| pair | mode | method | direction | received/sent | dup | out of order | p50 ms | p95 ms |', '|---|---|---|---|---|---|---|---|---|');
  const rows = data.trials.flatMap((t) => (t.messages ?? []).map((m) => ({ pair: t.pair, ...m })));
  for (const [key, g] of Map.groupBy(rows, (r) => `${r.pair} | ${r.mode} | ${r.method} | ${r.direction}`)) {
    const sum = (f) => g.reduce((n, r) => n + r[f], 0);
    const lat = g.flatMap((r) => r.latencies);
    lines.push(`| ${key} | ${sum('unique')}/${sum('sent')} | ${sum('dup')} | ${sum('outOfOrder')} | ${pct(lat, 0.5)} | ${pct(lat, 0.95)} |`);
  }
  lines.push('', '## Failures', '');
  for (const t of data.trials.filter((x) => !x.ok)) lines.push(`- ${t.pair} / ${t.scenario} #${t.trial}: ${t.reason}`);
  return lines.join('\n') + '\n';
}

function cleanup() { for (const p of live) p.kill('SIGKILL'); }

// ---- main ----
const data = { options: { ...opt, helloMethod: HELLO_METHOD, helloAfterConnected: HELLO_AFTER_CONNECTED }, trials: [], notRun: [], versions };
const pairs = opt.pairs.split(',').filter((pair) => {
  if (pair.startsWith('csharp')) {
    const dir = path.join(HERE, 'csharp');
    fs.copyFileSync(path.join(dir, 'MistEvalPeer.csproj.template'), path.join(dir, 'MistEvalPeer.csproj'));
    const build = spawnSync(path.join(CACHE, 'dotnet/dotnet'), ['build', '-c', 'Release', path.join(dir, 'MistEvalPeer.csproj')],
      { encoding: 'utf8', env: { ...process.env, DOTNET_CLI_HOME: CACHE, NUGET_PACKAGES: path.join(CACHE, 'nuget'), DOTNET_CLI_TELEMETRY_OPTOUT: '1' } });
    // Without a NuGet restore (blocked in some sandboxes), compile with csc directly.
    const fallback = build.status === 0 ? build
      : spawnSync('bash', [path.join(dir, 'build-csc.sh')], { encoding: 'utf8' });
    if (fallback.status !== 0) {
      data.notRun.push(`${pair}: .NET build unavailable or failed: ${build.error?.message ?? build.stdout.slice(-1500)} / csc: ${fallback.stdout.slice(-500)}${fallback.stderr.slice(-500)}`);
      return false;
    }
  }
  return true;
});

const relay = await startRelay();
config = { signaling: { mode: 'nostr', nostr: { relays: [`ws://127.0.0.1:${relay.port}`],
  inviteSalt: 'mistlib-unity-eval', inviteCode: rand() } },
  // Engine 0.7.1 takes ICE servers as a flat top-level key; a nested `webrtc` object is rejected.
  iceServers: [] };
const auditTimer = setInterval(audit, 250);

Object.assign(versions, { node: process.version, nodeOpenssl: process.versions.openssl,
  python: spawnSync('python3', ['--version'], { encoding: 'utf8' }).stdout.trim(),
  kernel: `${os.type()} ${os.release()}`, glibc: process.report.getReport().header.glibcVersionRuntime,
  csharp: '.NET (not Unity Mono/IL2CPP)' });

async function trial(pair, scenario, i, body) {
  const peers = [];
  let record;
  try { record = await body(peers); } catch (e) { record = { ok: false, reason: e.message, metrics: {} }; }
  if (!record.ok || process.env.EVAL_TIMELINE) record.diagnostics = diagnostics(peers);
  audit();
  for (const p of peers) p.send({ cmd: 'quit' });
  await sleep(500);
  for (const p of peers) p.kill();
  data.trials.push({ pair, scenario, trial: i, ...record });
  console.log(`${pair} ${scenario} #${i}: ${record.ok ? 'ok' : 'FAIL ' + record.reason}`);
  // Written after every trial so an interrupted run keeps its data.
  data.audit = { samples: auditSamples, maxAuditedProcesses: auditedPidCount,
    violations: [...violations.values()], blockedBrowserRequests: blockedRequests };
  if (browserVersion) versions.chromium = browserVersion;
  fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify(data));
  fs.writeFileSync(path.join(outDir, 'summary.md'), summarize(data));
}

for (const pair of pairs) {
  // For csharp-native the native peer survives and the C# peer restarts / re-initialises.
  const types = pair === 'csharp-native' ? ['native', 'csharp'] : pair.split('-');
  for (let i = 1; i <= TRIALS; i++) {
    if (SCENARIOS.includes('first')) {
      await trial(pair, 'first', i, async (peers) => (await pairUp(types, peers)).result);
    }
    if (SCENARIOS.includes('messages')) {
      await trial(pair, 'messages', i, async (peers) => {
        const { a, b, room, result } = await pairUp(types, peers);
        return result.ok ? { ...result, metrics: {}, messages: await messages(a, b, room) } : result;
      });
    }
    for (const variant of RECONNECT) {
      if (SCENARIOS.includes('reconnect') || SCENARIOS.includes(variant)) {
        await trial(pair, variant, i, (peers) => reconnect(types, variant, peers));
      }
    }
  }
}

clearInterval(auditTimer);
cleanup();
if (browserPromise) await (await browserPromise).close();
relay.close();
httpServer.close();
console.log(path.join(outDir, 'summary.md'));
