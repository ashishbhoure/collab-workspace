# Runbook

## Status of each layer

| Layer | Verified how | Not verified |
|---|---|---|
| API, web, real-time, versions | unit + API e2e (real Postgres/Redis, 2 replicas) + Playwright on the Docker stack | production TLS, real browsers other than Chromium |
| Docker images / Compose | built and run locally; Trivy scan wired into CI (report-only) | image size/hardening review |
| Terraform (AWS) | `fmt`, `init`, `validate` (Docker `hashicorp/terraform`) | **`plan`/`apply` never run; IAM policies untested; costs are estimates** |
| CI (`ci.yml`) | **green on GitHub Actions**: unit + API e2e (Postgres, Redis), Playwright browser e2e on the Docker stack, Helm lint, image build + Trivy report, Terraform validate | Trivy is report-only |
| Deploy workflow (`deploy.yml`) | YAML parses, action tags exist | never executed (no AWS account connected) |
| Helm chart | `helm lint`, `helm template`, kubeconform | **never installed on a cluster** (web probe/readonly-FS behaviour untested) |
| Prometheus / Grafana | `promtool check`, dashboard JSON parses | never run against live metrics; Grafana queries untested |
| Load tests | run on a laptop, see [load-testing.md](load-testing.md) | anything on real infrastructure |

## Local operations

| Task | Command |
|---|---|
| Start everything | `docker compose up -d --build` |
| Tail API logs | `docker compose logs -f api` |
| Reset the database | `docker compose down -v` (destroys data) |
| API readiness | `curl 127.0.0.1:4000/ready` (checks Postgres) |
| Metrics | `curl 127.0.0.1:4000/metrics` |
| Observability stack | `docker compose -f docker-compose.yml -f docker-compose.observability.yml up -d` |

## Deploying to AWS (when you choose to)

Follow `infra/terraform/README.md`. Cost of the default configuration is roughly **$120-135/month (about $4/day)** by the
Terraform author's estimate from memory (±25 %, not from the live price list). The NAT gateway and load balancer bill even
with no traffic. Always run `terraform destroy` after a demo.

Order of operations: create ECR repos → push images → apply the rest → set the `AWS_DEPLOY_ROLE_ARN` repository variable →
create a GitHub environment `production` → push to `main`.

## Incident playbook

| Symptom | Check | Action |
|---|---|---|
| Alert `ApiDown` / ALB 5xx | `/ready` (DB reachable?), ECS service events, CloudWatch logs | roll back: redeploy the previous task definition revision (ECS circuit breaker does this automatically on failed deploys) |
| Edits not appearing for some users | `collab_ws_connections` per replica, Redis health | clients reconnect automatically; if Redis is down, users on different replicas stop seeing each other until it returns (CRDT merges when it does) |
| High latency | `http_request_duration_seconds` p95, CPU per task, `collab_active_documents` | scale out (CPU target tracking does this); check DB CPU/free storage alarms |
| Document looks stale after restart | state is flushed on SIGTERM and every 1.5-10 s while editing | check API logs for `persist failed`; the in-memory CRDT retries |
| Someone deleted a document | no soft delete | restore from an RDS snapshot; version history is deleted with the document |

## Rollback
- **ECS:** redeploy the previous task definition revision for `api` then `web`
  (`aws ecs update-service --task-definition <family>:<rev>`).
- **Helm:** `helm rollback collab <revision>`.
- **Database migrations:** each migration has a `down`; they are additive so far. Never use `synchronize`.
