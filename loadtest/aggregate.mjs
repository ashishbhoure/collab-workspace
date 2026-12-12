// Merge per-generator results. Latency percentiles are reported as the WORST generator's value
// (conservative; exact merging would need the raw samples).
import { readFileSync, writeFileSync } from 'node:fs';

const [label, gens] = [process.argv[2], Number(process.argv[3])];
const runs = Array.from({ length: gens }, (_, i) => JSON.parse(readFileSync(`results/${label}-gen${i + 1}.json`, 'utf8')));
const sum = (f) => runs.reduce((a, r) => a + f(r), 0);
const worst = (f) => Math.max(...runs.map(f));

const out = {
  label,
  generators: gens,
  connectionsTarget: sum((r) => r.config.connectionsTarget),
  connectionsEstablished: sum((r) => r.connections.established),
  droppedDuringTest: sum((r) => r.connections.droppedDuringTest),
  deliveryRatePct: +((sum((r) => r.propagation.deliveriesObserved) / sum((r) => r.propagation.deliveriesExpected)) * 100).toFixed(2),
  deliveriesPerSec: +sum((r) => r.throughput.updatesPerSecDelivered).toFixed(0),
  latencyMs: {
    p50_worst: worst((r) => r.propagation.latencyMs.p50),
    p95_worst: worst((r) => r.propagation.latencyMs.p95),
    p99_worst: worst((r) => r.propagation.latencyMs.p99),
  },
  timeToSyncP95Ms_worst: worst((r) => r.timeToSyncMs.p95),
};
console.log(JSON.stringify(out, null, 2));
writeFileSync(`results/${label}-aggregate.json`, JSON.stringify({ ...out, at: new Date().toISOString() }, null, 2));
