# ADR 0003: Redis pub/sub fan-out with debounced Postgres persistence

**Status:** accepted

## Context
Clients editing one document may be connected to different API replicas. State must survive restarts.

## Decision
- Per document, each replica holds the live `Y.Doc` in memory and publishes local updates and awareness changes to Redis
  channel `collab:<docId>`; other replicas holding that document apply them with a `REMOTE` origin.
- On loading a document a replica publishes a *sync request*; holders answer with their full state, covering updates
  that are in memory but not yet persisted elsewhere.
- Each replica persists only **locally originated** updates, debounced (1.5 s, max wait 10 s), plus on last disconnect and
  on SIGTERM.

## Alternatives considered
- Sticky routing by document id: simpler, but breaks on rebalancing/failover and complicates autoscaling.
- Persist every update: durable but write-heavy; the CRDT already tolerates losing in-flight updates on a crash because
  clients keep their state and re-sync.
- Redis streams for durability: unnecessary while Postgres holds the state.

## Consequences
- Worst case on a crash: the last ≤ 10 s of edits exist only on clients; they re-send them on reconnect.
- Redis is a soft dependency for cross-replica visibility only; a Redis outage degrades to per-replica collaboration and
  converges afterwards.
- Pub/sub is fire-and-forget: a replica that is briefly disconnected from Redis may miss updates; reconnecting clients
  and the sync-request mechanism repair that.
- Each replica persists a full-state blob; this is simple but not minimal. Last-writer wins at the *row* level is safe
  because every persisted state is a superset after convergence.
