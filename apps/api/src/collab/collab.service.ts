import { HttpException, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import { IncomingMessage } from 'node:http';
import { Duplex } from 'node:stream';
import Redis from 'ioredis';
import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import { DataSource } from 'typeorm';
import { RawData, WebSocket, WebSocketServer } from 'ws';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as syncProtocol from 'y-protocols/sync';
import * as Y from 'yjs';
import { MetricsService } from '../metrics/metrics.service';
import { WorkspacesService } from '../workspaces/workspaces.service';

// y-websocket wire protocol, so the stock `y-websocket` client works unchanged.
const MSG_SYNC = 0;
const MSG_AWARENESS = 1;

// Redis relay message types (replica <-> replica).
const R_UPDATE = 0;
const R_AWARENESS = 1;
const R_SYNC_REQUEST = 2;

// Transaction origins, used to avoid echo loops and redundant persistence.
const LOAD = Symbol('load');
const REMOTE = Symbol('remote');

const PERSIST_DEBOUNCE_MS = Number(process.env.PERSIST_DEBOUNCE_MS ?? 1500);
const PERSIST_MAX_WAIT_MS = 10_000;
const ROOM_IDLE_MS = Number(process.env.ROOM_IDLE_MS ?? 5000);
const AUTO_VERSION_MS = Number(process.env.AUTO_VERSION_MS ?? 10 * 60_000);
const HEARTBEAT_MS = 30_000;
const REDIS_SUBSCRIBE_WAIT_MS = 2000;
const ID_LEN = 36;

interface Room {
  id: string;
  doc: Y.Doc;
  awareness: awarenessProtocol.Awareness;
  /** connection -> awareness client ids it controls (cleaned up on disconnect) */
  conns: Map<WebSocket, Set<number>>;
  ready: Promise<void>;
  persistTimer?: NodeJS.Timeout;
  idleTimer?: NodeJS.Timeout;
  dirtySince?: number;
  lastAutoSnapshot: number;
}

const send = (ws: WebSocket, data: Uint8Array) => {
  if (ws.readyState !== WebSocket.OPEN) return;
  ws.send(data, (err) => err && ws.terminate());
};

const channel = (docId: string) => `collab:${docId}`;

@Injectable()
export class CollabService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger('Collab');
  private readonly rooms = new Map<string, Room>();
  private readonly instanceId = randomUUID();
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: 5 * 1024 * 1024 });
  private pub?: Redis;
  private sub?: Redis;
  private heartbeat?: NodeJS.Timeout;

  constructor(
    private readonly httpHost: HttpAdapterHost,
    private readonly jwt: JwtService,
    private readonly workspaces: WorkspacesService,
    private readonly ds: DataSource,
    private readonly metrics: MetricsService,
  ) {}

  // ───────────────────────── lifecycle ─────────────────────────

  onApplicationBootstrap() {
    const url = process.env.REDIS_URL;
    if (url) {
      this.pub = new Redis(url, { maxRetriesPerRequest: null });
      this.sub = new Redis(url, { maxRetriesPerRequest: null });
      this.pub.on('error', (e) => this.log.warn(`redis pub: ${e.message}`));
      this.sub.on('error', (e) => this.log.warn(`redis sub: ${e.message}`));
      this.sub.on('messageBuffer', (ch: Buffer, msg: Buffer) => this.onRedisMessage(ch, msg));
    } else {
      this.log.warn('REDIS_URL not set: running single-instance (no cross-replica fan-out)');
    }

    this.httpHost.httpAdapter.getHttpServer().on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
      void this.onUpgrade(req, socket, head);
    });

    this.heartbeat = setInterval(() => this.pingAll(), HEARTBEAT_MS);
  }

  async onModuleDestroy() {
    if (this.heartbeat) clearInterval(this.heartbeat);
    for (const ws of this.wss.clients) ws.terminate();
    await Promise.all([...this.rooms.values()].map((r) => this.persist(r)));
    for (const room of this.rooms.values()) {
      clearTimeout(room.idleTimer);
      room.awareness.destroy();
    }
    this.rooms.clear();
    this.wss.close();
    this.pub?.disconnect();
    this.sub?.disconnect();
  }

  // ───────────────────────── upgrade / auth ─────────────────────────

  private async onUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    const reject = (status: number, text: string) => {
      socket.write(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\n\r\n`);
      socket.destroy();
    };
    socket.on('error', () => socket.destroy());

    const url = new URL(req.url ?? '/', 'http://localhost');
    const match = /^\/collab\/([0-9a-f-]{36})\/([0-9a-f-]{36})$/i.exec(url.pathname);
    if (!match) return reject(404, 'Not Found');
    const [, workspaceId, docId] = match;

    try {
      const token = url.searchParams.get('token');
      if (!token) return reject(401, 'Unauthorized');
      let userId: string;
      try {
        userId = (await this.jwt.verifyAsync<{ sub: string }>(token)).sub;
      } catch {
        return reject(401, 'Unauthorized');
      }
      const membership = await this.workspaces.requireRole(workspaceId, userId, ['owner', 'editor', 'viewer']);
      const found = await this.ds.query('SELECT 1 FROM documents WHERE id = $1 AND "workspaceId" = $2', [docId, workspaceId]);
      if (!found.length) return reject(404, 'Not Found');

      const room = await this.getRoom(docId);
      const canWrite = membership.role !== 'viewer';
      this.wss.handleUpgrade(req, socket, head, (ws) => this.attach(ws, room, canWrite));
    } catch (e) {
      if (e instanceof HttpException) return reject(e.getStatus(), 'Rejected');
      this.log.error(`upgrade failed: ${(e as Error).message}`);
      reject(500, 'Internal Server Error');
    }
  }

  // ───────────────────────── rooms ─────────────────────────

  private async getRoom(docId: string): Promise<Room> {
    let room = this.rooms.get(docId);
    if (room) {
      clearTimeout(room.idleTimer);
    } else {
      room = this.createRoom(docId);
    }
    await room.ready;
    return room;
  }

  private createRoom(docId: string): Room {
    const doc = new Y.Doc();
    const awareness = new awarenessProtocol.Awareness(doc);
    awareness.setLocalState(null); // the server itself is not a participant
    const room: Room = {
      id: docId,
      doc,
      awareness,
      conns: new Map(),
      ready: Promise.resolve(),
      lastAutoSnapshot: Date.now(),
    };

    doc.on('update', (update: Uint8Array, origin: unknown) => {
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MSG_SYNC);
      syncProtocol.writeUpdate(enc, update);
      const msg = encoding.toUint8Array(enc);
      room.conns.forEach((_ids, ws) => send(ws, msg));
      if (origin !== REMOTE && origin !== LOAD) {
        this.publish(room, R_UPDATE, update);
        this.schedulePersist(room);
      }
    });

    awareness.on(
      'update',
      ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
        if (origin instanceof WebSocket) {
          const ids = room.conns.get(origin);
          if (ids) {
            added.forEach((id) => ids.add(id));
            removed.forEach((id) => ids.delete(id));
          }
        }
        const changed = added.concat(updated, removed);
        const update = awarenessProtocol.encodeAwarenessUpdate(awareness, changed);
        const enc = encoding.createEncoder();
        encoding.writeVarUint(enc, MSG_AWARENESS);
        encoding.writeVarUint8Array(enc, update);
        const msg = encoding.toUint8Array(enc);
        room.conns.forEach((_ids, ws) => send(ws, msg));
        if (origin !== REMOTE) this.publish(room, R_AWARENESS, update);
      },
    );

    this.rooms.set(docId, room);
    this.metrics.activeDocuments.set(this.rooms.size);
    room.ready = this.load(room).catch((e) => {
      this.dropRoom(room);
      throw e;
    });
    return room;
  }

  private async load(room: Room) {
    const rows: { state: Buffer | null; content: string }[] = await this.ds.query(
      'SELECT state, content FROM documents WHERE id = $1',
      [room.id],
    );
    const row = rows[0];
    if (row?.state) {
      Y.applyUpdate(room.doc, new Uint8Array(row.state), LOAD);
    } else if (row?.content) {
      room.doc.transact(() => room.doc.getText('content').insert(0, row.content), LOAD); // legacy plain-text doc
    }
    if (this.sub) {
      // Redis is a soft dependency: never let an unreachable Redis block clients from editing.
      // ioredis keeps retrying and re-subscribes automatically once it is back.
      let timer: NodeJS.Timeout | undefined;
      const giveUp = new Promise<void>((resolve) => (timer = setTimeout(resolve, REDIS_SUBSCRIBE_WAIT_MS)));
      const subscribed = this.sub
        .subscribe(channel(room.id))
        .then(() => undefined)
        .catch((e) => this.log.warn(`redis subscribe failed for ${room.id}: ${e.message}`));
      await Promise.race([subscribed, giveUp]);
      clearTimeout(timer);
      // Ask other replicas for any unsaved state they hold for this doc.
      this.publish(room, R_SYNC_REQUEST, new Uint8Array(0));
    }
  }

  private dropRoom(room: Room) {
    clearTimeout(room.persistTimer);
    clearTimeout(room.idleTimer);
    room.awareness.destroy();
    room.doc.destroy();
    this.rooms.delete(room.id);
    this.metrics.activeDocuments.set(this.rooms.size);
    void this.sub?.unsubscribe(channel(room.id)).catch(() => undefined);
  }

  // ───────────────────────── connections ─────────────────────────

  private attach(ws: WebSocket, room: Room, canWrite: boolean) {
    room.conns.set(ws, new Set());
    this.metrics.wsConnections.inc();
    let alive = true;
    ws.on('pong', () => (alive = true));
    (ws as WebSocket & { checkAlive?: () => boolean }).checkAlive = () => {
      const was = alive;
      alive = false;
      return was;
    };
    ws.on('message', (data: RawData) => this.onMessage(room, ws, canWrite, data));
    ws.on('close', () => this.detach(room, ws));
    ws.on('error', () => ws.terminate());

    // Initial handshake: our state vector (client replies with what we miss), then current presence.
    const hello = encoding.createEncoder();
    encoding.writeVarUint(hello, MSG_SYNC);
    syncProtocol.writeSyncStep1(hello, room.doc);
    send(ws, encoding.toUint8Array(hello));

    const states = room.awareness.getStates();
    if (states.size > 0) {
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MSG_AWARENESS);
      encoding.writeVarUint8Array(enc, awarenessProtocol.encodeAwarenessUpdate(room.awareness, [...states.keys()]));
      send(ws, encoding.toUint8Array(enc));
    }
  }

  private onMessage(room: Room, ws: WebSocket, canWrite: boolean, raw: RawData) {
    try {
      const bytes = Array.isArray(raw) ? Buffer.concat(raw) : raw instanceof ArrayBuffer ? Buffer.from(raw) : raw;
      const decoder = decoding.createDecoder(new Uint8Array(bytes));
      const type = decoding.readVarUint(decoder);
      switch (type) {
        case MSG_SYNC: {
          // Read-only members may ask for state (step1) but their writes are dropped.
          if (!canWrite && decoding.peekVarUint(decoder) !== syncProtocol.messageYjsSyncStep1) return;
          const enc = encoding.createEncoder();
          encoding.writeVarUint(enc, MSG_SYNC);
          syncProtocol.readSyncMessage(decoder, enc, room.doc, ws);
          if (encoding.length(enc) > 1) send(ws, encoding.toUint8Array(enc));
          this.metrics.syncMessages.inc({ type: 'sync' });
          break;
        }
        case MSG_AWARENESS:
          awarenessProtocol.applyAwarenessUpdate(room.awareness, decoding.readVarUint8Array(decoder), ws);
          this.metrics.syncMessages.inc({ type: 'awareness' });
          break;
      }
    } catch (e) {
      this.log.warn(`bad message: ${(e as Error).message}`);
    }
  }

  private detach(room: Room, ws: WebSocket) {
    const ids = room.conns.get(ws);
    room.conns.delete(ws);
    this.metrics.wsConnections.dec();
    if (ids && ids.size) awarenessProtocol.removeAwarenessStates(room.awareness, [...ids], null);
    if (room.conns.size === 0) {
      void this.persist(room);
      room.idleTimer = setTimeout(() => void this.release(room), ROOM_IDLE_MS);
    }
  }

  private async release(room: Room) {
    if (room.conns.size > 0 || this.rooms.get(room.id) !== room) return;
    await this.persist(room);
    if (room.conns.size === 0 && this.rooms.get(room.id) === room) this.dropRoom(room);
  }

  private pingAll() {
    for (const ws of this.wss.clients) {
      const check = (ws as WebSocket & { checkAlive?: () => boolean }).checkAlive;
      if (check && !check()) ws.terminate();
      else ws.ping();
    }
  }

  // ───────────────────────── persistence ─────────────────────────

  private schedulePersist(room: Room) {
    room.dirtySince ??= Date.now();
    clearTimeout(room.persistTimer);
    const wait = Math.max(0, Math.min(PERSIST_DEBOUNCE_MS, room.dirtySince + PERSIST_MAX_WAIT_MS - Date.now()));
    room.persistTimer = setTimeout(() => void this.persist(room), wait);
  }

  private async persist(room: Room) {
    clearTimeout(room.persistTimer);
    if (room.dirtySince === undefined) return;
    room.dirtySince = undefined;
    const state = Buffer.from(Y.encodeStateAsUpdate(room.doc));
    const content = room.doc.getText('content').toString();
    try {
      await this.ds.query('UPDATE documents SET state = $1, content = $2, "updatedAt" = now() WHERE id = $3', [
        state,
        content,
        room.id,
      ]);
      if (Date.now() - room.lastAutoSnapshot > AUTO_VERSION_MS) {
        room.lastAutoSnapshot = Date.now();
        await this.ds.query(
          `INSERT INTO document_versions ("documentId", label, content, state, "createdBy")
           SELECT id, 'Auto-save', $2, $3, "createdBy" FROM documents WHERE id = $1`,
          [room.id, content, state],
        );
      }
    } catch (e) {
      this.log.error(`persist failed for ${room.id}: ${(e as Error).message}`);
      this.schedulePersist(room); // retry later; the in-memory CRDT state is still intact
    }
  }

  // ───────────────────────── redis fan-out ─────────────────────────

  private publish(room: Room, type: number, data: Uint8Array) {
    if (!this.pub) return;
    const msg = Buffer.concat([Buffer.from(this.instanceId, 'ascii'), Buffer.from([type]), data]);
    this.pub.publish(channel(room.id), msg).catch((e) => this.log.warn(`publish failed: ${e.message}`));
  }

  private onRedisMessage(ch: Buffer, msg: Buffer) {
    const room = this.rooms.get(ch.toString().slice('collab:'.length));
    if (!room || msg.subarray(0, ID_LEN).toString('ascii') === this.instanceId) return;
    const type = msg[ID_LEN];
    const data = new Uint8Array(msg.subarray(ID_LEN + 1));
    try {
      if (type === R_UPDATE) Y.applyUpdate(room.doc, data, REMOTE);
      else if (type === R_AWARENESS) awarenessProtocol.applyAwarenessUpdate(room.awareness, data, REMOTE);
      else if (type === R_SYNC_REQUEST) this.publish(room, R_UPDATE, Y.encodeStateAsUpdate(room.doc));
    } catch (e) {
      this.log.warn(`bad relay message: ${(e as Error).message}`);
    }
  }

  // ───────────────────────── API used by REST services ─────────────────────────

  /** Latest text of a document if it is live in this process, else undefined. */
  liveContent(docId: string): string | undefined {
    return this.rooms.get(docId)?.doc.getText('content').toString();
  }

  /** Snapshot the current document (live state if loaded, otherwise from the database). */
  async snapshot(docId: string, userId: string, label: string) {
    const room = this.rooms.get(docId);
    let state: Buffer;
    let content: string;
    if (room) {
      await room.ready;
      state = Buffer.from(Y.encodeStateAsUpdate(room.doc));
      content = room.doc.getText('content').toString();
    } else {
      const rows = await this.ds.query('SELECT state, content FROM documents WHERE id = $1', [docId]);
      state = rows[0]?.state ?? Buffer.from(Y.encodeStateAsUpdate(new Y.Doc()));
      content = rows[0]?.content ?? '';
    }
    const res = await this.ds.query(
      `INSERT INTO document_versions ("documentId", label, content, state, "createdBy")
       VALUES ($1, $2, $3, $4, $5) RETURNING id, label, "createdAt"`,
      [docId, label, content, state, userId],
    );
    return res[0] as { id: string; label: string; createdAt: Date };
  }

  /**
   * Replace the live document text with a stored version's text. Done as a normal CRDT edit
   * so every connected client (on every replica) sees it and nobody's session breaks.
   */
  async restoreText(docId: string, content: string) {
    const room = await this.getRoom(docId);
    room.doc.transact(() => {
      const text = room.doc.getText('content');
      text.delete(0, text.length);
      text.insert(0, content);
    }, 'restore');
    await this.persist(room);
    if (room.conns.size === 0) room.idleTimer = setTimeout(() => void this.release(room), ROOM_IDLE_MS);
  }

  /** Disconnect everyone and drop the in-memory room (document deleted). */
  evict(docId: string) {
    const room = this.rooms.get(docId);
    if (!room) return;
    room.dirtySince = undefined;
    for (const ws of room.conns.keys()) ws.close(4404, 'document deleted');
    this.dropRoom(room);
  }
}
