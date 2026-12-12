# ADR 0004: ECS Fargate as the AWS target, plus a Helm chart

**Status:** accepted

## Context
The goal is a deployable, cost-conscious reference setup that also shows Kubernetes skills.

## Decision
- **AWS runtime: ECS Fargate behind an ALB.** No cluster to patch, native ALB path routing, WebSockets work with a long
  idle timeout, per-task IAM roles, CPU target-tracking autoscaling, rolling deploys with circuit-breaker rollback.
- **Kubernetes packaging: a Helm chart** (HPA, PDB, probes, pod security, ServiceMonitor) targeting any cluster
  (kind locally, EKS later). Kept separate so the app isn't tied to either runtime.
- Terraform owns infrastructure and the *shape* of task definitions; CD (GitHub Actions + OIDC) registers new revisions
  with SHA-tagged images and the services ignore `task_definition`/`desired_count` drift.

## Alternatives considered
- EKS from day one: ~$75/month for the control plane before any workload, more operational surface.
- Single EC2 + Compose: cheapest, but no zero-downtime deploys or horizontal scaling story.

## Consequences
- Default cost is dominated by the NAT gateway and ALB (see `infra/terraform/README.md`); tear down after demos.
- Two deployment descriptions exist (Terraform/ECS and Helm); both are validated statically but neither has been applied.
