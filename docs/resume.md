# Resume and interview notes

Everything below is something this repository actually demonstrates. Numbers come from `docs/load-testing.md` and were
measured on a laptop; keep the qualifiers.

## Project line

**Collab Workspace**: real-time collaborative document platform (Next.js, NestJS, Yjs CRDT, PostgreSQL, Redis) with
AWS infrastructure as code, CI/CD, Kubernetes packaging and observability. *(link to repo and demo video)*

## Bullets (pick 3-5)

**Full-stack**
- Built a real-time collaborative editor on Yjs CRDTs and WebSockets (Next.js 15, NestJS, PostgreSQL) with presence,
  workspaces, role-based access (owner/editor/viewer) and version history with one-click restore that propagates live to
  every connected client.
- Designed a horizontally scalable sync layer: stateless API replicas relay CRDT updates through Redis pub/sub and persist
  debounced state to PostgreSQL; verified cross-replica convergence in automated tests and under a 2,000-client load test
  (100 % delivery across two replicas).
- Enforced authorization server-side on both REST and WebSocket paths (workspace-scoped lookups to prevent IDOR, viewer
  writes dropped at the server, rate limiting, input whitelisting) with a 17-test API e2e suite and a 3-browser Playwright
  suite in CI.

**Cloud / DevOps**
- Wrote Terraform for an AWS deployment (VPC with private subnets and NAT, ECS Fargate behind an ALB, RDS PostgreSQL,
  ElastiCache Redis, Secrets Manager, CloudWatch alarms, least-privilege IAM) and a GitHub Actions CD pipeline using OIDC
  (no long-lived AWS keys), with rolling deploys and circuit-breaker rollback. *(Validated with `terraform validate`; say so if
  asked: not applied to a live account unless you do that before the interview.)*
- Packaged the services in a Helm chart (HPA, PodDisruptionBudget, probes, hardened pod security, ServiceMonitor) and added
  Prometheus metrics, alert rules and a Grafana dashboard; CI runs unit, e2e, Playwright, Helm lint, image scanning (Trivy)
  and Terraform validation.
- Load-tested with a custom Yjs WebSocket generator and k6: sustained 1,000 concurrent clients on one Node process at
  p95 end-to-end propagation under 0.8 s; CPU-profiled the service and benchmarked against a bare Node baseline to
  separate framework, ORM and Docker-networking costs; documented the REST path's missed latency target.

## Stories interviewers will ask about (all real, all in the repo)

1. **"How do concurrent edits not conflict?"** CRDT merge semantics; why not OT (ADR 0002); what the server does and
   doesn't do.
2. **"What happens when you have 3 replicas?"** Redis fan-out, sync-request on room load, persistence only for local
   updates, failure modes (ADR 0003).
3. **"A bug you found by testing."** My own e2e test caught a wrong assumption (a viewer's local, unsent edit);
   the load test found that Docker Desktop networking, not the app, dominated my first numbers, and a bare-Node baseline plus
   a CPU profile showed where the time really went. The REST latency miss is documented rather than hidden.
4. **"Security?"** non-member 404 vs 403, scoped lookups, server-side viewer enforcement, JWT in the WebSocket query string
   and why (browsers can't set WS headers), `localStorage` token trade-off, `trust proxy` so rate limits key on client IP.
5. **"What would you do next?"** cache memberships / fold auth queries (REST + connect time), httpOnly cookie sessions,
   rich-text binding (Tiptap), snapshot pruning, apply and load test on real AWS from separate generators.

## Do before you put this on a resume
- Done: public repo `ashishbhoure/collab-workspace`, CI green. (First runs found three real problems that are now fixed: Jest not exiting in CI, a container healthcheck that used IPv6 `localhost`, and a wrong action tag.)
- Optional but strong: `terraform apply` once, capture the live URL, a load test against it and a screenshot of the
  dashboards, then `terraform destroy`.
- Don't quote numbers beyond those in `docs/load-testing.md`.
