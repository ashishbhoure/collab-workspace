# Architecture

## System

```mermaid
flowchart TB
  subgraph Client
    UI[Next.js app<br/>textarea bound to Y.Text]
  end
  subgraph AWS["AWS (Terraform)"]
    ALB[Application Load Balancer<br/>idle timeout 3600s for WebSockets]
    subgraph ECS["ECS Fargate (private subnets)"]
      WEB[web x N]
      API[api x N<br/>REST + /collab WebSocket]
    end
    RDS[(RDS PostgreSQL 16)]
    REDIS[(ElastiCache Redis)]
    SM[Secrets Manager]
    CW[CloudWatch alarms + logs]
  end
  UI -->|HTTPS / WSS| ALB
  ALB -->|/auth /workspaces /collab /health| API
  ALB -->|everything else| WEB
  API --> RDS
  API <-->|pub/sub per document| REDIS
  SM -.->|DATABASE_URL, JWT_SECRET| API
  API -.-> CW
```

The same containers run on Kubernetes through the Helm chart in `infra/k8s`; locally Docker Compose plays the role of ECS.

## The real-time path

1. The browser opens `wss://…/collab/<workspaceId>/<documentId>?token=<JWT>` (stock `y-websocket` client).
2. On HTTP upgrade the API verifies the JWT, checks workspace membership and that the document belongs to that workspace,
   then joins (or creates) the in-memory **room** for the document. Bad token → 401, non-member/unknown doc → 404.
3. **Sync:** standard Yjs handshake (state vector → missing updates). After that every change is a small binary update that
   the room broadcasts to all connections.
4. **Presence:** Yjs awareness (name, colour) is relayed the same way and cleaned up when a socket closes.
5. **Read-only members** may request state but their updates are dropped by the server.
6. **Fan-out between replicas:** every local update/awareness change is published to Redis channel `collab:<docId>`.
   Replicas that hold the same document apply it with a `REMOTE` origin (so it is not re-published or re-persisted).
   A replica that loads a document announces itself with a *sync request*; replicas holding it answer with their full
   state, which closes the gap between "last persisted" and "live in another replica's memory".
7. **Persistence:** debounced (1.5 s, forced after 10 s) write of the binary state plus a plain-text projection to
   Postgres, only for locally originated updates, and flushed when the last client leaves. Idle rooms are dropped after 5 s.
8. **Versions:** manual and periodic ("Auto-save") snapshots in `document_versions`. *Restore* snapshots the current
   state first, then replaces the live text through a normal CRDT edit, so every connected client on every replica sees it
   and nobody has to reload.

## Data model

| Table | Notes |
|---|---|
| `users` | unique email, bcrypt hash |
| `workspaces`, `workspace_members` | role ∈ owner / editor / viewer, one owner, cascade deletes |
| `documents` | `state bytea` (Yjs, source of truth), `content text` (read-only projection) |
| `document_versions` | snapshot of text + state, indexed by `(documentId, createdAt desc)` |

Schema changes ship as migrations that run at startup (`migrationsRun`), never `synchronize`.

## Operations

- **Probes:** `/health` (liveness), `/ready` (checks Postgres). Both exempt from rate limiting.
- **Metrics (`/metrics`, Prometheus):** `http_request_duration_seconds{method,route,status_code}`, `collab_ws_connections`,
  `collab_active_documents`, `collab_sync_messages_total{type}`, Node defaults. `/metrics` is blocked at the ALB and
  scraped internally.
- **Graceful shutdown:** `enableShutdownHooks` flushes every live document to Postgres on SIGTERM; the Helm chart adds a
  `preStop` sleep and grace period so sockets drain during rolling updates.
- **Zero-downtime deploys:** ECS rolling update (min healthy 100 %, circuit breaker with rollback) / Kubernetes
  `maxUnavailable: 0`.

## Known limitations (deliberate scope)

- The editor is a plain-text textarea (remote carets are not drawn; the local caret is preserved across remote edits).
  A rich-text editor such as Tiptap/ProseMirror binds to the same `Y.Doc` without server changes.
- A replica that is partitioned from Redis keeps serving its own clients and persisting its state; CRDT merging means
  replicas converge when Redis returns, but clients on different replicas do not see each other during the partition.
- Awareness (presence) for users on *other* replicas appears on the next awareness heartbeat (≤ 15 s) for clients that
  joined after them.
- Version history stores full snapshots (simple and restorable); delta storage or pruning would be the next step at scale.
- JWT is checked at connect time; a socket stays open until it closes even if the token expires.

## Roadmap status

| Phase | Scope | Status |
|---|---|---|
| 1 | Scaffold, Docker Compose, CI | done |
| 2 | Auth, workspaces, roles, documents, migrations, rate limiting, web UI | done |
| 3 | WebSockets + Yjs, presence, Redis fan-out | done, tested across two replicas |
| 4 | Version history, Playwright e2e | done |
| 5 | Terraform (AWS) + CD pipeline | written and validated, **not applied** |
| 6 | Helm chart, Prometheus, Grafana, alerts | written and validated, **not run on a cluster** |
| 7 | Load tests | run locally, results in [load-testing.md](load-testing.md) |
| 8 | Docs, ADRs, demo recordings | done |
