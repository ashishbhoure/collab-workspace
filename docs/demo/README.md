# Demo recordings

`participant-1.webm`, `participant-2.webm`, `participant-3.webm` are screen recordings of the three browsers (Alice the
owner, Bob the editor, Carol the viewer) from the Playwright test `e2e/tests/collab.spec.ts`, captured while it ran against
the Docker Compose stack: live typing in both directions, presence chips, a read-only viewer, saving a version, and
restoring it on every screen. The files are unlabeled, one per participant.

Regenerate with:
```bash
RATE_LIMIT=100000 AUTH_RATE_LIMIT=1000 docker compose up -d --build
npm run e2e -w e2e          # videos land in e2e/test-results/videos
```
