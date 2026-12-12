# Collab Workspace

A real-time collaborative document workspace, built as a **full-stack product on production-grade cloud infrastructure**:
live multi-user editing (CRDT), workspaces with roles, version history, and everything around it that a real
service needs: CI/CD, infrastructure as code, containers, Kubernetes packaging, metrics, alerts and load tests.

| | |
|---|---|
| **App** | Next.js 15 (React 19), NestJS 11, TypeScript end to end |
| **Real-time** | WebSockets + [Yjs](https://yjs.dev) CRDT, y-websocket protocol, presence, Redis pub/sub fan-out across API replicas |
| **Data** | PostgreSQL 16 (migrations, never `synchronize`), Redis 7 |
| **Infra** | Docker, Terraform (AWS: VPC, ECS Fargate, ALB, RDS, ElastiCache, Secrets Manager, CloudWatch), GitHub Actions CI/CD with OIDC |
| **Kubernetes** | Helm chart (HPA, PDB, probes, hardened pod security, ServiceMonitor) |
| **Observability** | Prometheus metrics, alert rules, Grafana dashboard |
| **Quality** | 17 API e2e tests (real Postgres + Redis, two API replicas), Playwright browser e2e (3 users), k6 + Yjs load tests |

> **Honest status:** everything runs and is tested locally on Docker. The Terraform, deploy workflow and Helm chart
> are validated (`terraform validate`, `helm lint`, kubeconform, promtool) but have **not** been applied to a real AWS
> account or Kubernetes cluster. CI (tests, browser e2e, Helm, Docker, Terraform validate) is green on GitHub Actions. See [docs/runbook.md](docs/runbook.md#status-of-each-layer).

## How collaboration works

```mermaid
flowchart LR
  B1[Browser A] <-- WebSocket --> A1[API replica 1]
  B2[Browser B] <-- WebSocket --> A2[API replica 2]
  A1 <-- pub/sub --> R[(Redis)]
  A2 <-- pub/sub --> R
  A1 --> P[(PostgreSQL)]
  A2 --> P
```

Edits are CRDT updates, so concurrent typing merges deterministically with no locks and no "last write wins".
Each API replica keeps live documents in memory, relays updates to the other replicas through Redis, and persists
the document state to Postgres (debounced). Any replica can serve any client, so the API scales horizontally.
Details and trade-offs: [docs/architecture.md](docs/architecture.md).

## Run it

```bash
cp .env.example .env
docker compose up --build            # web :3000, api :4000, postgres, redis
```
Open http://localhost:3000, register two users in two browsers, create a workspace, invite the other user by
email, open the same document, and type.

Local development without Docker for the apps (Postgres and Redis still from Compose):
```bash
docker compose up -d postgres redis
npm install
npm run dev:api     # http://127.0.0.1:4000/health
npm run dev:web     # http://localhost:3000   (set NEXT_PUBLIC_API_URL=http://localhost:4000)
```

With metrics (Prometheus :9090, Grafana :3001, `admin`/`admin`):
```bash
docker compose -f docker-compose.yml -f docker-compose.observability.yml up -d
```

Horizontal scaling demo (3 API replicas behind an nginx gateway, a local stand-in for the ALB):
```bash
docker compose -f docker-compose.yml -f docker-compose.scale.yml up -d --build --scale api=3
```

## Tests

| Command | What it covers |
|---|---|
| `npm test` | Unit tests |
| `docker compose up -d postgres redis && npm run test:e2e -w apps/api` | API e2e: auth, roles, IDOR checks, CRDT sync **between two API replicas**, viewer write rejection, persistence, versions + restore, metrics |
| `RATE_LIMIT=100000 AUTH_RATE_LIMIT=1000 docker compose up -d --build` then `npm run e2e -w e2e` | Browser e2e (Playwright): three real browsers, live typing both ways, presence, read-only viewer, version restore, reload persistence |
| `node loadtest/ws-load.mjs --docs 20 --per-doc 10` | WebSocket load test with real Yjs clients, see [docs/load-testing.md](docs/load-testing.md) |
| `k6 run loadtest/k6-rest.js` | REST load test |

Use `127.0.0.1` rather than `localhost` for host-to-Docker database connections on Windows (IPv6 resolves first and
Docker's IPv6 forward can reset connections).

## Security notes
- Passwords hashed with bcrypt; JWT access tokens (1 h); identical error for unknown email and wrong password.
- Authorization on every route through one primitive (`requireRole`): non-members get `404` (workspace existence is not
  leaked), insufficient role gets `403`. Documents are always looked up *scoped to the workspace* so ids can't cross workspaces.
- Validation with `whitelist` + `forbidNonWhitelisted`; `helmet`; rate limiting (tighter on login/register); `trust proxy`
  so limits key on the real client IP behind a load balancer.
- WebSocket auth: the JWT travels in the query string (browsers can't set headers on WebSockets). Tokens are short-lived;
  put the service behind TLS and keep access logs free of query strings.
- Viewer updates are dropped **server-side**, not just disabled in the UI.
- Known trade-off: the web client stores the token in `localStorage` (simple, but exposed to XSS). An httpOnly-cookie
  session is the stricter alternative.

## Repository layout
```
apps/api            NestJS: auth, workspaces, documents, collab (WebSocket/Yjs), metrics, migrations
apps/web            Next.js UI: auth, workspaces, live editor with presence, version history
e2e/                Playwright browser tests
loadtest/           Yjs WebSocket load generator + k6 REST script + recorded results
infra/terraform     AWS: VPC, ECS Fargate, ALB, RDS, ElastiCache, secrets, alarms, OIDC role (+ bootstrap/ for state)
infra/k8s           Helm chart + kind setup
infra/observability Prometheus config/alerts, Grafana dashboard
infra/local         nginx gateway used by the scaling demo
docs/               architecture, load testing, runbook, ADRs, demo recordings, resume notes
.github/workflows   ci.yml (test, e2e, helm, docker+trivy, terraform) and deploy.yml (ECS CD via OIDC)
```
