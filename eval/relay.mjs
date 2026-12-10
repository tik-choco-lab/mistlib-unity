// Minimal loopback-only Nostr relay for evaluation. No signature verification.
import { WebSocketServer } from 'ws';

const MAX_RETAINED = 5000;

function matches(filter, ev) {
  if (filter.kinds && !filter.kinds.includes(ev.kind)) return false;
  if (filter.authors && !filter.authors.includes(ev.pubkey)) return false;
  if (filter.since && ev.created_at < filter.since) return false;
  return Object.entries(filter)
    .filter(([key]) => key.startsWith('#'))
    .every(([key, values]) =>
      (ev.tags || []).some((tag) => tag[0] === key.slice(1) && values.includes(tag[1])));
}

export function startRelay(port = 0) {
  const retained = [];
  const server = new WebSocketServer({ host: '127.0.0.1', port });
  const send = (ws, msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));

  server.on('connection', (ws) => {
    ws.subs = new Map();
    ws.on('error', () => {});
    ws.on('message', (data) => {
      let msg;
      try { msg = JSON.parse(data); } catch { return; }
      const [type, a, ...rest] = msg;
      if (type === 'REQ') {
        ws.subs.set(a, rest);
        for (const ev of retained) if (rest.some((f) => matches(f, ev))) send(ws, ['EVENT', a, ev]);
        send(ws, ['EOSE', a]);
      } else if (type === 'CLOSE') {
        ws.subs.delete(a);
      } else if (type === 'EVENT') {
        send(ws, ['OK', a.id, true, '']);
        if (a.kind < 20000 || a.kind >= 30000) {
          retained.push(a);
          if (retained.length > MAX_RETAINED) retained.shift();
        }
        for (const client of server.clients) {
          for (const [id, filters] of client.subs) {
            if (filters.some((f) => matches(f, a))) send(client, ['EVENT', id, a]);
          }
        }
      }
    });
  });

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.on('listening', () => resolve({
      port: server.address().port,
      close: () => { for (const c of server.clients) c.terminate(); server.close(); },
    }));
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const relay = await startRelay(Number(process.argv[2] || 0));
  console.log(`ws://127.0.0.1:${relay.port}`);
}
