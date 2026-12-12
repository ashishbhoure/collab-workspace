// WebSocket collaboration load test.
//
// Opens many real Yjs clients (the same y-websocket provider the browser uses) spread over many
// documents. In each document one "writer" appends timestamped markers; every other client in that
// document measures how long the marker took to arrive. Reports connection success, time-to-sync
// and end-to-end propagation latency percentiles.
//
// usage: node ws-load.mjs [--base http://localhost:4000] [--docs 50] [--per-doc 10]
//                         [--duration 30] [--rate 2] [--batch 50] [--bases http://a:4000,http://b:4000]
//                         [--out results/run.json]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import WebSocket from 'ws';
import { WebsocketProvider } from 'y-websocket';
import * as Y from 'yjs';

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : def;
};
const BASE = arg('base', 'http://localhost:4000');
const DOCS = Number(arg('docs', 50));
const PER_DOC = Number(arg('per-doc', 10));
const DURATION_S = Number(arg('duration', 30));
const RATE = Number(arg('rate', 2)); // writer edits per second per document
const BATCH = Number(arg('batch', 50)); // connections opened per 250ms
const OUT = arg('out', '');
// --bases a,b,c spreads each document's clients round-robin over several API replicas (cross-replica test)
const BASES = arg('bases', BASE).split(',');
const WS_BASES = BASES.map((b) => b.replace(/^http/, 'ws') + '/collab');
let nextBase = 0;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (arr, p) => (arr.length ? arr[Math.min(arr.length - 1, Math.floor((p / 100) * arr.length))] : NaN);

async function http(path, method, token, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${await res.text()}`);
  return res.json();
}

// ---------- setup ----------
const email = `load-${Date.now()}@loadtest.dev`;
const { accessToken: token } = await http('/auth/register', 'POST', null, { email, password: 'load-test-password', name: 'Load' });
const ws = await http('/workspaces', 'POST', token, { name: 'Load test' });
const docIds = [];
for (let i = 0; i < DOCS; i++) docIds.push((await http(`/workspaces/${ws.id}/documents`, 'POST', token, { title: `doc-${i}` })).id);
console.log(`setup: ${DOCS} docs x ${PER_DOC} clients = ${DOCS * PER_DOC} connections, ${RATE} edits/s/doc for ${DURATION_S}s`);

// ---------- connect ----------
const latencies = [];
const syncTimes = [];
let failures = 0;
let closedEarly = 0;
let writesSent = 0;
const clients = [];
const MARK = /@(\d+):(\d+)@/g;

function makeClient(docId, isWriter) {
  const doc = new Y.Doc();
  const text = doc.getText('content');
  const t0 = Date.now();
  const provider = new WebsocketProvider(WS_BASES[nextBase++ % WS_BASES.length], `${ws.id}/${docId}`, doc, {
    WebSocketPolyfill: WebSocket,
    params: { token },
    disableBc: true,
    resyncInterval: -1,
  });
  const c = { doc, text, provider, isWriter, seq: 0, up: false };
  provider.on('sync', (synced) => {
    if (synced && !c.up) {
      c.up = true;
      syncTimes.push(Date.now() - t0);
    }
  });
  provider.on('connection-error', () => failures++);
  provider.on('connection-close', () => {
    if (c.up && !c.closing) closedEarly++;
  });
  if (!isWriter) {
    text.observe((event) => {
      if (event.transaction.local) return;
      const now = Date.now();
      for (const d of event.changes.delta) {
        if (typeof d.insert !== 'string') continue;
        for (const m of d.insert.matchAll(MARK)) latencies.push(now - Number(m[2]));
      }
    });
  }
  return c;
}

const tConnect = Date.now();
let opened = 0;
for (let d = 0; d < DOCS; d++) {
  for (let k = 0; k < PER_DOC; k++) {
    clients.push(makeClient(docIds[d], k === 0));
    if (++opened % BATCH === 0) await sleep(250);
  }
}
const deadline = Date.now() + 60_000;
while (clients.some((c) => !c.up) && Date.now() < deadline) await sleep(200);
const connected = clients.filter((c) => c.up).length;
console.log(`connected: ${connected}/${clients.length} in ${((Date.now() - tConnect) / 1000).toFixed(1)}s`);

// ---------- edit phase ----------
const writers = clients.filter((c) => c.isWriter && c.up);
const timer = setInterval(() => {
  for (const w of writers) {
    w.seq++;
    w.text.insert(w.text.length, `@${w.seq}:${Date.now()}@`);
    writesSent++;
  }
}, 1000 / RATE);
const memStart = process.memoryUsage().rss;
await sleep(DURATION_S * 1000);
clearInterval(timer);
await sleep(2000); // let in-flight updates land

// ---------- report ----------
latencies.sort((a, b) => a - b);
syncTimes.sort((a, b) => a - b);
const expected = writesSent * (PER_DOC - 1);
const result = {
  config: { base: BASE, replicas: BASES.length, docs: DOCS, perDoc: PER_DOC, connectionsTarget: DOCS * PER_DOC, durationS: DURATION_S, editsPerSecPerDoc: RATE },
  connections: { established: connected, failed: failures, droppedDuringTest: closedEarly },
  timeToSyncMs: { p50: pct(syncTimes, 50), p95: pct(syncTimes, 95), max: syncTimes.at(-1) },
  propagation: {
    writes: writesSent,
    deliveriesExpected: expected,
    deliveriesObserved: latencies.length,
    deliveryRatePct: expected ? +((latencies.length / expected) * 100).toFixed(2) : 0,
    latencyMs: { p50: pct(latencies, 50), p95: pct(latencies, 95), p99: pct(latencies, 99), max: latencies.at(-1) },
  },
  throughput: { updatesPerSecDelivered: +(latencies.length / DURATION_S).toFixed(1) },
  loadGeneratorRssMb: +(process.memoryUsage().rss / 1048576).toFixed(0),
  note: 'Latency is measured inside one process (single clock) over localhost unless --base points elsewhere.',
};
console.log(JSON.stringify(result, null, 2));
if (OUT) {
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify({ ...result, at: new Date().toISOString() }, null, 2));
}
for (const c of clients) {
  c.closing = true;
  c.provider.destroy();
}
await sleep(500);
process.exit(0);
