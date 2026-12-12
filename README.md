# Collab Workspace

A real-time collaborative document workspace, built as a **full-stack product on
production-grade cloud infrastructure**.

> Status: phase 1 (scaffold). See [docs/architecture.md](docs/architecture.md) for the roadmap.

## Stack
- **Web:** Next.js, React, TypeScript
- **API:** NestJS, TypeScript (WebSockets + Yjs CRDT in phase 3)
- **Data:** PostgreSQL, Redis
- **Infra:** Docker, Terraform (AWS), GitHub Actions, Kubernetes/Helm, Prometheus + Grafana

## Run locally
```bash
cp .env.example .env
docker compose up --build      # web :3000, api :4000, postgres :5432, redis :6379
```
Or without Docker for the apps:
```bash
npm install
npm run dev:api   # http://localhost:4000/health
npm run dev:web   # http://localhost:3000
```

## Scripts
| Command | What it does |
|---------|--------------|
| `npm test` | Unit tests (api) |
| `npm run test:e2e -w apps/api` | E2E tests against Postgres (`docker compose up -d postgres` first) |
| `npm run lint` | Type-check all apps |
| `npm run build` | Build all apps |
| `npm run up` / `down` | Docker Compose up / down |

## Layout
```
apps/api        NestJS service
apps/web        Next.js frontend
infra/terraform AWS infrastructure as code
infra/k8s       Helm charts (phase 6)
docs            architecture + decision records
.github         CI pipeline
```
