// Automated proxy for the two manual checks, on loopback only: browser_peer.html in headless Chromium
// against a native 0.7.1 peer that replies like Samples~/BasicRoom with replyToMessages on.
//   A: first connection and round trip.
//   B: the native peer leaves, re-initializes with a new node ID in the same process, and rejoins,
//      three times (the call order of repeated Play Mode sessions). This is not Unity.
// Usage: node check-browser-page.mjs [--chromium-mdns]
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import readline from 'node:readline';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { startRelay } from './relay.mjs';

const HERE = import.meta.dirname;
// CHECK_NATIVE_LIB / CHECK_WASM_DIR swap in another engine build for comparison (both should match).
const LIB = process.env.CHECK_NATIVE_LIB ??
  path.join(HERE, '../Packages/com.tik-choco.mistlib/Runtime/Plugins/Linux/x86_64/libmistlib.so');
const WASM_DIR = path.resolve(process.env.CHECK_WASM_DIR ?? path.join(HERE, 'node_modules/@tik-choco/mistlib'));
const REJOINS = Number(process.env.CHECK_REJOINS ?? 3);
const STEP_TIMEOUT = Number(process.env.CHECK_STEP_TIMEOUT_MS ?? 30000);
// Time between leaving and the next session; Play Mode sessions are normally seconds apart.
const REJOIN_PAUSE = Number(process.env.CHECK_REJOIN_PAUSE_MS ?? 0);
// Known issue (engines 0.7.1 and 0.8.0-beta.6): a browser page that stays joined while the other peer
// re-initializes in the same process again and again sometimes stops connecting to the new node ID,
// while a fresh page connects to it at once. When the page sees no PeerConnected within STALL_MS,
// the check applies the documented recovery (Leave, then Join with a new node ID in the page) and
// reports the stall. With --strict, a stall fails the check instead.
const STALL_MS = Number(process.env.CHECK_STALL_MS ?? 15000);
const { values: opt } = parseArgs({ options: {
  'chromium-mdns': { type: 'boolean', default: false },
  strict: { type: 'boolean', default: false },
} });
let stalls = 0;
const rand = () => crypto.randomBytes(6).toString('hex');
const loopback = (u) => ['127.0.0.1', 'localhost'].includes(new URL(u).hostname);
const results = [];
const started = Date.now();
const pageErrors = [];
const uncaught = [];
const foreign = [];
let relay, server, browser, native, page, pageNodeId;
let nativeErrors = '';

function check(condition, message) { if (!condition) throw new Error(message); }

// ---- native peer ----
const events = [];
const waiters = new Set();
function push(e) { events.push(e); for (const w of [...waiters]) w(e); }
function waitNative(match, what, from = 0) {
  const found = events.slice(from).find(match);
  if (found) return Promise.resolve(found);
  return new Promise((resolve, reject) => {
    const done = (e) => { clearTimeout(timer); waiters.delete(waiter); e ? resolve(e) : reject(new Error(`timeout: ${what}`)); };
    const waiter = (e) => { if (match(e)) done(e); else if (e.ev === 'exit') done(null); };
    const timer = setTimeout(done, STEP_TIMEOUT, null);
    waiters.add(waiter);
  });
}
const command = (c) => native.stdin.write(JSON.stringify(c) + '\n');
const waitPage = (fn, arg, what) => page.waitForFunction(fn, arg, { timeout: STEP_TIMEOUT, polling: 20 })
  .catch((e) => { throw new Error(`${what}: ${e.message.split('\n')[0]}`); });

async function nativeJoin(config, room) {
  const nodeId = `native-${rand()}`;
  let from = events.length;
  command({ cmd: 'init', nodeId, config, reply: true });
  const init = await waitNative((e) => e.ev === 'init', 'native init', from);
  check(init.ok, `native init failed: ${init.config}`);
  const effective = JSON.parse(init.config);
  check(JSON.stringify(effective.signaling?.nostr?.relays) === JSON.stringify(config.signaling.nostr.relays) &&
    effective.iceServers?.length === 0, 'native effective config is not loopback-only');
  from = events.length;
  command({ cmd: 'join', room });
  return { nodeId, from };
}

// Waits for PeerConnected on both sides, sends one message (no retry), and waits for the reply.
async function exchange(peer, label, t0, { recover = false } = {}) {
  const connected = (id) => window.mistCheck.peers.includes(id);
  const extra = {};
  if (!recover || opt.strict) {
    await waitPage(connected, peer.nodeId, `page PeerConnected ${peer.nodeId}`);
  } else {
    const ok = await page.waitForFunction(connected, peer.nodeId, { timeout: STALL_MS, polling: 20 })
      .then(() => true, () => false);
    if (!ok) {
      stalls++;
      extra.stalledMs = Date.now() - t0;
      const recoverAt = Date.now();
      await page.click('#leave');
      await page.click('#join');
      pageNodeId = await page.evaluate(() => window.mistCheck.nodeId);
      peer.from = events.length;
      await waitPage(connected, peer.nodeId, `page PeerConnected ${peer.nodeId} after page Leave and Join`);
      extra.recoveredMs = Date.now() - recoverAt;
    }
  }
  const pageConnectedMs = Date.now() - t0;
  await waitNative((e) => e.ev === 'mist' && e.kind === 2 && e.from === pageNodeId, 'native PeerConnected', peer.from);
  const text = `${label}-${rand()}`;
  await page.fill('#text', text);
  const sentAt = Date.now();
  await page.click('#send');
  await waitPage((t) => window.mistCheck.roundTrips.includes(t), text, `round trip ${label}`);
  const roundTripMs = Date.now() - sentAt;
  const shown = await page.textContent('#roundTrip');
  check(shown.startsWith('Round trip complete') && shown.includes(text), 'page does not show "Round trip complete"');
  return { ...extra, pageConnectedMs, roundTripMs };
}

// First time a PeerDisconnected for `id` was recorded by the page after its first `n` peer events.
const disconnectedAt = ({ id, n }) =>
  window.mistCheck.peerEvents.slice(n).find((e) => e.type === 'disconnected' && e.id === id)?.t;

async function run() {
  relay = await startRelay();
  const relayUrl = `ws://127.0.0.1:${relay.port}`;
  server = http.createServer((req, res) => {
    const wasmPrefix = '/node_modules/@tik-choco/mistlib/';
    const pathname = path.posix.normalize(decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname));
    const file = pathname.startsWith(wasmPrefix)
      ? path.join(WASM_DIR, pathname.slice(wasmPrefix.length))
      : path.join(HERE, pathname);
    const allowed = file === path.join(HERE, 'browser_peer.html') || file.startsWith(WASM_DIR + path.sep);
    if (!allowed || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    const type = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.wasm': 'application/wasm' }[path.extname(file)];
    res.writeHead(200, { 'content-type': type ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));

  native = spawn('python3', ['-I', path.join(HERE, 'native_peer.py'), LIB], { env: { ...process.env, RUST_LOG: 'off' } });
  native.stdin.on('error', () => {});
  native.stderr.on('data', (d) => { nativeErrors = (nativeErrors + d).slice(-4000); });
  native.on('error', (e) => push({ ev: 'exit', error: e.message }));
  native.on('exit', (code, signal) => push({ ev: 'exit', code, signal }));
  readline.createInterface({ input: native.stdout }).on('line', (line) => {
    try { push(JSON.parse(line)); } catch { nativeErrors += line + '\n'; }
  });
  const ready = await waitNative((e) => e.ev === 'ready', 'native peer start');

  browser = await chromium.launch({ headless: true,
    args: opt['chromium-mdns'] ? [] : ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const context = await browser.newContext();
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (loopback(url)) return route.continue();
    foreign.push(url);
    return route.abort();
  });
  page = await context.newPage();
  // Uncaught exceptions fail the check; engine console errors are only printed when it fails.
  page.on('pageerror', (e) => { uncaught.push(e.message); pageErrors.push(e.message); });
  page.on('console', (m) => { if (m.type() === 'error') pageErrors.push(m.text()); });
  page.on('websocket', (ws) => { if (!loopback(ws.url())) foreign.push(ws.url()); });

  const settings = { relay: relayUrl, salt: 'mistlib-unity-check', code: `check-${rand()}`, room: `room-${rand()}` };
  const config = { signaling: { mode: 'nostr', nostr: { relays: [relayUrl], inviteSalt: settings.salt,
    inviteCode: settings.code } }, iceServers: [] };
  await page.goto(`http://127.0.0.1:${server.address().port}/browser_peer.html?${new URLSearchParams(settings)}`);
  await waitPage(() => window.mistCheck?.version, null, 'engine load in page');
  const version = await page.evaluate(() => window.mistCheck.version);
  console.log(`engine: native ${ready.version}, web ${version}; Chromium ${browser.version()}; relay ${relayUrl}`);
  check(version === ready.version, `engine versions differ: native ${ready.version}, web ${version}`);
  check(await page.textContent('#config') === JSON.stringify(config), 'page config differs from the expected config');
  check(await page.isDisabled('#send'), 'Send is enabled before any PeerConnected');

  let step = 'A: first connection';
  try {
    let t0 = Date.now();
    await page.click('#join');
    pageNodeId = await page.evaluate(() => window.mistCheck.nodeId);
    const effective = await page.evaluate(() => window.mistCheck.effectiveConfig);
    check(JSON.stringify(effective?.signaling?.nostr?.relays) === JSON.stringify([relayUrl]) &&
      effective.iceServers?.length === 0, 'page effective config is not loopback-only');
    let peer = await nativeJoin(config, settings.room);
    await waitPage(() => window.mistCheck.joined, null, 'page RoomJoined');
    await waitNative((e) => e.ev === 'mist' && e.kind === 10, 'native RoomJoined', peer.from);
    results.push({ step, ms: await exchange(peer, 'a', t0) });

    for (let i = 1; i <= REJOINS; i++) {
      step = `B: native rejoin ${i}/${REJOINS}`;
      const old = { id: peer.nodeId, n: await page.evaluate(() => window.mistCheck.peerEvents.length) };
      const from = events.length;
      t0 = Date.now();
      command({ cmd: 'leave' });
      await waitNative((e) => e.ev === 'left', 'native leave', from);
      if (REJOIN_PAUSE) await new Promise((r) => setTimeout(r, REJOIN_PAUSE));
      peer = await nativeJoin(config, settings.room);
      await waitPage(disconnectedAt, old, `page PeerDisconnected ${old.id}`);
      const pageDisconnectedMs = await page.evaluate(disconnectedAt, old) - t0;
      const ms = await exchange(peer, `b${i}`, t0, { recover: true });
      check(await page.evaluate((id) => !window.mistCheck.peers.includes(id), old.id), `old peer ${old.id} still listed`);
      results.push({ step, ms: { pageDisconnectedMs, ...ms } });
    }

    step = 'page Leave, then Join with a new node ID';
    const from = events.length;
    const oldPageId = pageNodeId;
    await page.click('#leave');
    check(await page.isDisabled('#send'), 'Send is enabled after Leave');
    await waitNative((e) => e.ev === 'mist' && e.kind === 3 && e.from === oldPageId, 'native PeerDisconnected', from);
    peer.from = events.length;
    t0 = Date.now();
    await page.click('#join');
    pageNodeId = await page.evaluate(() => window.mistCheck.nodeId);
    check(pageNodeId !== oldPageId, 'page kept its node ID after Leave and Join');
    results.push({ step, ms: await exchange(peer, 'page', t0) });

    step = 'isolation';
    check(foreign.length === 0, `non-loopback requests: ${foreign.join(', ')}`);
    check(uncaught.length === 0, `uncaught page errors: ${uncaught.join('; ')}`);
  } catch (e) {
    results.push({ step, reason: e.message });
    throw e;
  }
}

// Hard stop so a hang cannot exceed the time budget.
const OVERALL = 110000 + REJOINS * (REJOIN_PAUSE + STEP_TIMEOUT);
const watchdog = setTimeout(() => {
  console.error(`FAIL: overall ${OVERALL / 1000} s timeout`);
  native?.kill('SIGKILL');
  process.exit(1);
}, OVERALL);
let failure;
try { await run(); } catch (e) { failure = e; }
for (const r of results) {
  const status = !r.ms ? 'FAIL' : r.ms.stalledMs !== undefined ? 'PASS (known issue: page stalled, recovered)' : 'PASS';
  console.log(r.ms ? `${status} ${r.step}: ${Object.entries(r.ms).map(([k, v]) => `${k}=${v}`).join(' ')}`
    : `FAIL ${r.step}: ${r.reason}`);
}
if (stalls) {
  console.log(`known issue: the open page did not connect to the re-initialized peer within ${STALL_MS} ms ` +
    `in ${stalls} of ${REJOINS} sessions; Leave and Join in the page recovered it each time`);
}
if (failure) {
  console.error(`FAIL: ${failure.message}`);
  if (nativeErrors) console.error(`native stderr: ${nativeErrors}`);
  if (pageErrors.length) console.error(`page errors: ${pageErrors.join('; ')}`);
  // The last events on both sides, to tell which side stopped.
  const tail = events.filter((e) => e.ev !== 'log').slice(-15)
    .map((e) => `${e.ev}${e.kind !== undefined ? ':' + e.kind : ''}${e.from ? ' ' + e.from : ''}`);
  console.error(`native events (last 15): ${tail.join(', ')}`);
  const state = await page?.evaluate(() => ({ joined: window.mistCheck.joined, peers: window.mistCheck.peers,
    peerEvents: window.mistCheck.peerEvents.slice(-8) })).catch(() => null);
  if (state) console.error(`page state: ${JSON.stringify(state)}`);
}
console.log(`${failure ? 'FAILED' : 'PASSED'} in ${((Date.now() - started) / 1000).toFixed(1)} s`);
if (native?.stdin.writable) command({ cmd: 'quit' });
await browser?.close();
relay?.close();
server?.close();
const killNative = setTimeout(() => native?.kill('SIGKILL'), 2000);
native?.once('exit', () => clearTimeout(killNative));
clearTimeout(watchdog);
process.exitCode = failure ? 1 : 0;
