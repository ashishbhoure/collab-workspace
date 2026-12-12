# AWS infrastructure (Terraform)

ECS Fargate behind an ALB, RDS PostgreSQL 16, ElastiCache Redis, Secrets Manager,
CloudWatch alarms, and a GitHub OIDC role for CD (`.github/workflows/deploy.yml`).

```
Internet -> ALB (public subnets, :80 / :443)
              |-- /auth/* /workspaces/* /collab/* /health /ready -> api tasks (:4000)
              |-- /metrics                                        -> fixed 404 (scraped internally only)
              '-- everything else                                 -> web tasks (:3000)
Private subnets: ECS tasks (egress via NAT), RDS (api only), Redis (api only)
```

## Files

| File | Purpose |
| --- | --- |
| `main.tf` | VPC, public/private subnets, IGW, NAT, route tables |
| `ecr.tf` | ECR repos (scan on push, keep last 10 images) |
| `security.tf` | Security groups: ALB -> tasks, api -> RDS/Redis only |
| `database.tf`, `cache.tf`, `secrets.tf` | RDS, Redis, generated JWT/DB secrets |
| `iam.tf` | Task roles (least privilege), GitHub OIDC provider + deploy role |
| `alb.tf`, `ecs.tf`, `autoscaling.tf` | Load balancer, services, CPU target tracking |
| `monitoring.tf` | SNS topic + alarms (ALB 5xx, API CPU, RDS CPU / free storage) |
| `bootstrap/` | Optional S3 + DynamoDB remote-state backend |

## Deploy

Prerequisites: Terraform >= 1.6, AWS credentials with admin-ish rights for the first apply.

```bash
cd infra/terraform
cp terraform.tfvars.example terraform.tfvars   # set github_repo, alarm_email, ...

# Optional: remote state. Apply ./bootstrap, then uncomment the backend block in versions.tf.
# (cd bootstrap && terraform init && terraform apply)

terraform init
terraform plan -out tfplan

# Chicken-and-egg: ECS tasks need images in ECR. Create the repos first,
terraform apply -target=aws_ecr_repository.app -target=aws_ecr_lifecycle_policy.app
# push an image for each service (or run the Deploy workflow's build steps once), then
terraform apply tfplan   # re-plan if state changed
```

Without images the services' first rollout fails its health checks and the circuit
breaker rolls it back; pushing images and re-running the workflow fixes it.

Then set the repo variable `AWS_DEPLOY_ROLE_ARN` to `terraform output github_deploy_role_arn`,
create a GitHub environment named `production`, and push to `main` (or run the Deploy workflow).
If the account already has a GitHub OIDC provider, set `create_github_oidc_provider = false`.

Notes:
- Without `certificate_arn` the site is plain HTTP on the ALB DNS name. Provide an ACM certificate
  ARN (same region) to get HTTPS and an HTTP -> HTTPS redirect, then point a DNS record at the ALB.
- Terraform owns the *shape* of the task definitions; CD registers new revisions with new image tags.
  The services use `ignore_changes = [task_definition, desired_count]` so `terraform apply` does not
  roll back a deployed image or fight autoscaling.
- `DATABASE_URL` uses `sslmode=no-verify` (TLS on, CA not verified). Pin the RDS CA bundle for full verification.
- The API runs TypeORM migrations at startup (`migrationsRun`), so the first task creates the schema.
- `/metrics` is blocked at the ALB. To scrape it, run Prometheus inside the VPC against the task IPs
  (the api security group currently only accepts the ALB; add an ingress rule from your scraper's SG).

## Tear down

```bash
terraform destroy
```

Defaults (`deletion_protection = false`) allow a clean destroy: no final snapshot is kept, secrets are
deleted immediately, ECR repos are force-deleted with their images. With `deletion_protection = true`,
first set it to `false` and apply, then destroy. The `bootstrap/` bucket has `prevent_destroy`; remove that
and empty the bucket manually to delete it.

## Cost estimate

<!--
Approximate monthly cost of the DEFAULT config in ap-south-1 (Mumbai), on-demand, USD, 730 h/month.
These are estimates from published list prices as I remember them; check the AWS Pricing Calculator
before relying on them. Prices change and vary by region; data transfer and traffic are excluded.

  NAT gateway (1)                    ~$41   ($0.056/h) + $0.056/GB processed
  ALB                                ~$18   + LCU usage (~$5-10 at low traffic)
  Public IPv4 addresses (2 ALB + 1 NAT)  ~$11  ($0.005/h each)
  Fargate api (0.25 vCPU / 0.5 GB)   ~$10
  Fargate web (0.25 vCPU / 0.5 GB)   ~$10
  RDS db.t4g.micro, single-AZ        ~$13   + 20 GB gp3 ~$2.5 + backups (free up to DB size)
  ElastiCache cache.t4g.micro        ~$12
  Secrets Manager (2 secrets)        ~$0.8
  CloudWatch logs + alarms (5)       ~$1-5
  ECR storage                        ~$0.5
  -------------------------------------------------
  Total                              ~$120-135 / month  (~$4 / day, ~$0.17 / hour)
-->

Rough monthly cost of the default config (single NAT, 1 task each for api/web, single-AZ RDS) at
approximate `ap-south-1` on-demand list prices, from memory and not checked against the live price
list. Treat it as +/- 25% and confirm with the AWS Pricing Calculator:

| Item | ~USD / month |
| --- | --- |
| NAT gateway | 41 (+ per-GB processing) |
| ALB | 18 (+ LCUs, ~5-10 at low traffic) |
| Public IPv4 (ALB x2, NAT x1) | 11 |
| Fargate api + web (0.25 vCPU / 0.5 GB each) | 20 |
| RDS db.t4g.micro + 20 GB | 15 |
| ElastiCache cache.t4g.micro | 12 |
| Secrets, logs, alarms, ECR | 3-8 |
| **Total** | **about 120-135** |

Leaving it running for a month costs roughly **$120-135**, about **$4/day**. The NAT gateway and ALB are
the biggest line items and are billed even with zero traffic. Autoscaling to 4 tasks per service adds
about $10 per extra task per month. `multi_az = true` roughly doubles RDS (+$15), `single_nat = false`
adds ~$41 + an IPv4 address. Run `terraform destroy` when you are done experimenting. The AWS free tier
(if your account is eligible) offsets a little of RDS/ALB for the first 12 months but not NAT or Fargate.
