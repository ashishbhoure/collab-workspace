# Post variants (attach brag.mp4, or the three images in post/)

## X (image thread idea)
1. (video) share-copy.txt
2. (post-1-live.png) The editor: Yjs CRDT over WebSockets, so concurrent edits merge. Presence chips show who is in the doc.
3. (post-3-roles.png) Roles: viewers read, editors write. The server drops a viewer's edits, the UI isn't the only guard.
4. (post-2-versions.png) Versions: a restore is a normal edit, so every open screen updates live.

## LinkedIn
I built a real-time collaborative workspace from scratch: Next.js + NestJS, Yjs for conflict-free live editing, PostgreSQL for data, Redis to fan updates out across API instances, Terraform and Helm for deployment, GitHub Actions for CI. Roles, presence and version history included. Code and write-up: github.com/ashishbhoure/collab-workspace
