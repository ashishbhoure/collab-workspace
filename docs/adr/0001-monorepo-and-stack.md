# ADR 0001: Monorepo, TypeScript end to end, NestJS + Next.js

**Status:** accepted

## Context
Single developer, two target audiences (full-stack and cloud/DevOps), and a
need for shared tooling, one CI pipeline and easy local setup.

## Decision
- npm workspaces monorepo: `apps/api` (NestJS), `apps/web` (Next.js), `infra/`.
- TypeScript everywhere to share types and reduce context switching.
- Docker Compose for local dev; Terraform for cloud; GitHub Actions for CI/CD.

## Consequences
- One repo, one CI, atomic changes across API and UI.
- Slightly heavier tooling than separate repos, acceptable at this size.
- Revisit if services need independent release cadence.
