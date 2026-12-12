# ADR 0002: Yjs CRDT over operational transform

**Status:** accepted

## Context
Several people edit the same text at once, with offline gaps and reconnects, and the API runs as multiple replicas.

## Options
1. **Operational Transform** (Google Docs style): needs a central, ordered server per document; transformation functions
   are hard to get right; scaling across replicas requires sticky routing or a distributed sequencer.
2. **CRDT (Yjs)**: updates commute, so replicas and clients can apply them in any order and still converge.
3. Last-write-wins on whole documents: loses edits.

## Decision
Yjs with the y-websocket wire protocol. The server is just a relay + persistence layer; it never "resolves" conflicts.

## Consequences
- Any replica can serve any client; replicas converge through Redis pub/sub, with no sticky sessions or leader election.
- The stock browser provider handles handshake, reconnection and presence.
- Storage is a binary update log (we store compacted state) plus a text projection for reads; histories grow with edits,
  so snapshots/pruning matter at scale.
- Authorization is enforced at the server (viewers' updates are dropped), because a CRDT peer is otherwise trusted.
- Plain-text editing with a diff-based textarea binding is the simple path; rich text (ProseMirror/Tiptap) binds to the
  same document without server changes.
