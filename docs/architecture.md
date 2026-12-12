# Architecture

```
            ┌────────────┐
 Browser ──▶│ CloudFront │──▶ Next.js (web)
   │        └────────────┘
   │  REST + WebSocket
   ▼
┌─────────┐   pub/sub    ┌───────┐
│ API  ×N │◀────────────▶│ Redis │  presence, fan-out between API replicas
└────┬────┘              └───────┘
     │
     ▼
┌────────────┐
│ PostgreSQL │  users, workspaces, docs, snapshots, version history
└────────────┘
```

## Key design points (to fill in as built)
- **Stateless API replicas.** Any replica can serve any client; Redis pub/sub
  relays document updates between replicas so horizontal scaling works.
- **Conflict resolution.** CRDT (Yjs): concurrent edits merge deterministically
  without a central lock. Persisted as periodic snapshots + update log.
- **Zero-downtime deploys.** Health/readiness probes, graceful shutdown
  (`enableShutdownHooks`), rolling or blue/green releases.

## Roadmap
| Phase | Scope |
|-------|-------|
| 1 | Scaffold, Docker Compose, CI (this commit) |
| 2 | Auth (JWT/OAuth), workspaces, documents CRUD, PostgreSQL |
| 3 | Real-time editing: WebSockets + Yjs, presence, Redis fan-out |
| 4 | Version history, roles/permissions, E2E tests (Playwright) |
| 5 | Terraform: VPC, ECR, ECS/EKS, RDS, ElastiCache, ALB; CD pipeline |
| 6 | Kubernetes/Helm, autoscaling, Prometheus + Grafana, alerts |
| 7 | k6 load tests, tuning, record the numbers |
| 8 | Docs, diagrams, demo video |
