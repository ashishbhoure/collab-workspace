# Load testing

## Method

- `loadtest/ws-load.mjs` opens many **real Yjs clients** (the same `y-websocket` provider the browser uses) over many
  documents. In each document one writer appends timestamped markers twice a second; every other client measures how long
  the marker took to arrive. It reports connections established, time to first sync, end-to-end propagation latency
  percentiles, delivery rate (observed ÷ expected deliveries) and throughput. `--bases a,b` spreads each document's clients
  over several API replicas, so every edit has to cross Redis.
- `loadtest/run-parallel.sh` runs several generator processes and aggregates them (one Node process saturates at roughly
  1,500 deliveries/s, so a single generator can't load a single API process).
- `loadtest/k6-rest.js` covers the REST path (thresholds: p95 < 300 ms, < 1 % errors).
- Raw output: `loadtest/results/*.json`.

## Environment, read before quoting any number

Everything ran on **one 8-core Windows laptop**: generators, Postgres, Redis and the API all share it. Docker Desktop on
Windows adds a large per-request cost to anything that crosses its port forwarding (measured below), so I report
Docker and no-Docker runs separately. **None of these numbers describe the AWS deployment.** Capacity claims need load
generators on separate hosts against the real stack.

## WebSocket collaboration results

### API as a host process (no Docker in the data path; Postgres/Redis in Docker)

| Setup | Clients | Docs | Delivery | Propagation p50 / p95 / p99 | Throughput |
|---|---|---|---|---|---|
| 1 API process, 1 generator | **1,000** | 100 | **100 %** | 201 ms / **794 ms** / 1.07 s | 1,680 deliveries/s, all connected in 6.4 s |
| 1 API process, 2 generators | 2,000 | 200 | 91.4 % | 1.27 s / 5.3 s / 6.3 s (worst generator) | 3,209 deliveries/s |
| **2 API processes**, 2 generators, clients split across both (all edits cross Redis) | 2,000 | 200 | **100 %** | 1.32 s / **3.9 s** / 4.7 s (worst generator) | 3,015 deliveries/s |

Reading: one Node process serves 1,000 clients comfortably and saturates somewhere between 1,000 and 2,000 under this
load profile (2 edits/s per document, 10 clients per document). Doubling the processes under identical load lifted
delivery from 91 % to 100 % and cut p95 by about 27 %, with all cross-replica traffic going through Redis. The gain is
modest because the generators were themselves near their limit (total throughput barely moved).

### API in Docker Compose (Docker Desktop on Windows)

| Setup | Clients | Delivery | Propagation p50 / p95 / p99 |
|---|---|---|---|
| 1 container | 200 | 100 % | 50 ms / **90 ms** / 107 ms |
| 1 container | 1,000 | 96.4 % | 1.6 s / 2.9 s / 3.9 s |
| 3 containers + nginx | 1,000 | 99.0 % | 2.2 s / 4.5 s / 5.4 s |
| 3 containers + nginx | 2,000 | 66.5 % within window | 8.1 s / 13.4 s / 14.9 s |

The same 1,000-client test is 3-4× slower through Docker Desktop than as a host process (p95 2.9 s vs 0.8 s; connection
setup 15-34 s vs 6 s), and adding containers behind nginx did **not** help there. I did not isolate every cause, but
the per-request measurements below show Docker Desktop's forwarding is a major cost on this machine.

## REST results

| Measurement | Result |
|---|---|
| Bare 5-line Node HTTP server (baseline, host) | ~4,900 req/s |
| API `GET /health` as host process | ~770 req/s (1 connection), ~970 req/s (100 connections) |
| API `GET /health` in Docker via published port | ~200 req/s (1 connection), ~230 req/s (100 connections) |
| API authenticated `GET /workspaces` / `GET document`, host process, 50 connections | ~320 / ~250 req/s |
| k6 (in Docker, through the host), 200 VUs, 3 authenticated reads per iteration | 0 % errors, ~128 req/s, **p95 1.47 s, threshold `p(95)<300ms` FAILED** |

So the REST path **does not meet its own latency threshold on this setup**, and I'm not going to quote it as a
strength. What the data supports:

- ~1 ms of CPU per request is Nest/Express itself (host `/health` ≈ 770-970 req/s vs ≈ 4,900 for bare Node).
- Docker Desktop's port forwarding adds ~4-5 ms per request on this machine (200 vs 770 req/s on one connection).
- Authenticated routes cost a further 2-3 ms: JWT verification (`createPublicKey` shows ~3 % in the profile),
  the membership query and the data query through TypeORM (query-builder name replacement and result hydration appear
  in the profile). Folding the membership check into the data query, caching memberships for a few seconds, and
  using raw SQL on hot reads are the next optimisations; none are done yet.
- On Linux/ECS the Docker-forwarding component disappears, but I have **not measured** it.

## CPU profile of the API (600 WebSocket clients, host process)

Top self time: `(idle)` 68 %, module loading at startup 6 %, socket writes (`writev`) 4.6 %. No Yjs, auth or JSON
function in the top 15: per-update cost is dominated by socket writes.

## Claims that are safe to make

- "Cross-replica real-time sync verified in automated tests (two API replicas + Redis) and under load: 2,000 clients split
  over two API processes, 100 % delivery."
- "Sustained 1,000 concurrent WebSocket clients on a single Node process on a laptop with p95 end-to-end propagation under
  0.8 s and 100 % delivery."
- "Profiled and benchmarked the service, identified Docker Desktop networking and ORM overhead as the main costs, and
  documented where the REST path misses its latency target."

Not safe: any figure above 2,000 connections, any AWS capacity claim, or any REST latency claim.

## Known issues surfaced by testing

1. REST p95 target not met (above); optimisation plan listed.
2. Connection setup under a burst is slow through Docker (time to first sync p50 ≈ 3 s at 200 clients; in the biggest
   Docker run only 1,489 of 1,800 clients connected in 60 s). Each upgrade does two sequential queries (membership,
   document existence) before joining the room. Not fixed.
3. Single-process WebSocket capacity ends between 1,000 and 2,000 clients for this workload, so run several replicas
   (the autoscaling policies in `infra/terraform` and the HPA in the Helm chart scale on CPU).

## Reproduce

```bash
# API as a host process (use 127.0.0.1, not localhost, on Windows)
docker compose up -d postgres redis && npm run build -w apps/api
PORT=4100 RATE_LIMIT=1000000 AUTH_RATE_LIMIT=1000 JWT_SECRET=x \
  REDIS_URL=redis://127.0.0.1:6379 DATABASE_URL=postgresql://collab:collab@127.0.0.1:5432/collab \
  node apps/api/dist/main.js
cd loadtest
node ws-load.mjs --base http://127.0.0.1:4100 --docs 100 --per-doc 10 --duration 15 --out results/host-1000.json
BASE=http://127.0.0.1:4100 ./run-parallel.sh host-2000 2 100 10 20                      # several generators
BASE=http://127.0.0.1:4100 BASES=http://127.0.0.1:4100,http://127.0.0.1:4101 ./run-parallel.sh two-replicas 2 100 10 20
docker run --rm -i -e BASE=http://host.docker.internal:4000 grafana/k6 run - < k6-rest.js
```
