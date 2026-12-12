import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import WebSocket from 'ws';
import { WebsocketProvider } from 'y-websocket';
import * as Y from 'yjs';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/common/configure-app';

const run = Date.now();
const password = 'correct-horse-battery';

async function waitFor(check: () => boolean | Promise<boolean>, what: string, ms = 5000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`timed out waiting for: ${what}`);
}

describe('real-time collaboration (e2e: two API replicas + Postgres + Redis)', () => {
  let replicaA: INestApplication;
  let replicaB: INestApplication;
  let portA: number;
  let portB: number;
  const clients: WebsocketProvider[] = [];

  const boot = async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = mod.createNestApplication();
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    return { app, port: (app.getHttpServer().address() as { port: number }).port };
  };

  const api = (port: number) => request(`http://127.0.0.1:${port}`);
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  const register = async (n: string) => {
    const res = await api(portA).post('/auth/register').send({ email: `${n}-${run}@rt.dev`, password, name: n }).expect(201);
    return { token: res.body.accessToken as string };
  };

  const connect = (port: number, wid: string, did: string, token: string, name: string) => {
    const doc = new Y.Doc();
    const provider = new WebsocketProvider(`ws://127.0.0.1:${port}/collab`, `${wid}/${did}`, doc, {
      WebSocketPolyfill: WebSocket as never,
      params: { token },
      disableBc: true,
    });
    provider.awareness.setLocalStateField('user', { name });
    clients.push(provider);
    return { doc, provider, text: doc.getText('content') };
  };

  let owner: { token: string };
  let editor: { token: string };
  let viewer: { token: string };
  let outsider: { token: string };
  let wid: string;
  let did: string;

  beforeAll(async () => {
    ({ app: replicaA, port: portA } = await boot());
    ({ app: replicaB, port: portB } = await boot());
    owner = await register('owner');
    editor = await register('editor');
    viewer = await register('viewer');
    outsider = await register('outsider');
    const ws = await api(portA).post('/workspaces').set(auth(owner.token)).send({ name: 'RT' }).expect(201);
    wid = ws.body.id;
    await api(portA).post(`/workspaces/${wid}/members`).set(auth(owner.token)).send({ email: `editor-${run}@rt.dev`, role: 'editor' }).expect(201);
    await api(portA).post(`/workspaces/${wid}/members`).set(auth(owner.token)).send({ email: `viewer-${run}@rt.dev`, role: 'viewer' }).expect(201);
    const doc = await api(portA).post(`/workspaces/${wid}/documents`).set(auth(owner.token)).send({ title: 'Live' }).expect(201);
    did = doc.body.id;
  });

  afterAll(async () => {
    clients.forEach((c) => c.destroy());
    await replicaA.close();
    await replicaB.close();
  });

  it('rejects unauthenticated, non-member and unknown-document sockets', async () => {
    const status = (url: string) =>
      new Promise<number>((resolve) => {
        const ws = new WebSocket(url);
        ws.on('unexpected-response', (_req, res) => resolve(res.statusCode ?? 0));
        ws.on('open', () => resolve(101));
        ws.on('error', () => undefined);
      });
    const base = `ws://127.0.0.1:${portA}/collab/${wid}/${did}`;
    expect(await status(base)).toBe(401);
    expect(await status(`${base}?token=garbage`)).toBe(401);
    expect(await status(`${base}?token=${outsider.token}`)).toBe(404);
    expect(await status(`ws://127.0.0.1:${portA}/collab/${wid}/00000000-0000-0000-0000-000000000000?token=${owner.token}`)).toBe(404);
  });

  it('syncs edits and presence between clients on different replicas', async () => {
    const a = connect(portA, wid, did, owner.token, 'Owner');
    const b = connect(portB, wid, did, editor.token, 'Editor');
    await waitFor(() => a.provider.synced && b.provider.synced, 'initial sync');

    a.text.insert(0, 'Hello');
    await waitFor(() => b.text.toString() === 'Hello', 'A -> B over redis');
    b.text.insert(5, ' world');
    await waitFor(() => a.text.toString() === 'Hello world', 'B -> A over redis');

    // concurrent edits converge
    a.text.insert(0, '[A]');
    b.text.insert(b.text.length, '[B]');
    await waitFor(() => a.text.toString() === b.text.toString() && a.text.toString().includes('[A]') && a.text.toString().includes('[B]'), 'concurrent convergence');

    await waitFor(() => a.provider.awareness.getStates().size === 2 && b.provider.awareness.getStates().size === 2, 'presence on both replicas');
    const names = [...b.provider.awareness.getStates().values()].map((s) => s.user?.name).sort();
    expect(names).toEqual(['Editor', 'Owner']);

    // leaving removes presence everywhere
    a.provider.destroy();
    await waitFor(() => b.provider.awareness.getStates().size === 1, 'presence cleanup after disconnect');
  });

  it('drops writes from viewers but lets them read', async () => {
    const e = connect(portA, wid, did, editor.token, 'Editor2');
    const v = connect(portB, wid, did, viewer.token, 'Viewer');
    await waitFor(() => e.provider.synced && v.provider.synced, 'sync');
    expect(v.text.toString()).toBe(e.text.toString());

    const before = e.text.toString();
    v.text.insert(0, 'HACK');
    await new Promise((r) => setTimeout(r, 400));
    expect(e.text.toString()).toBe(before);

    e.text.insert(0, 'ok-');
    // (the viewer's own local 'HACK' stays only in its local doc; it must still receive remote edits)
    await waitFor(() => v.text.toString().includes('ok-'), 'viewer still receives updates');
  });

  it('persists to Postgres and a fresh client gets the saved state', async () => {
    clients.splice(0).forEach((c) => c.destroy());
    await new Promise((r) => setTimeout(r, 800)); // rooms idle out after persisting

    const doc = await api(portB).get(`/workspaces/${wid}/documents/${did}`).set(auth(owner.token)).expect(200);
    expect(doc.body.content).toContain('Hello world');

    const fresh = connect(portB, wid, did, owner.token, 'Fresh');
    await waitFor(() => fresh.provider.synced && fresh.text.toString().includes('Hello world'), 'state loaded from DB');
  });

  it('versions: snapshot, edit, restore propagates to live clients', async () => {
    const c = connect(portA, wid, did, owner.token, 'Owner');
    const d = connect(portB, wid, did, editor.token, 'Editor');
    await waitFor(() => c.provider.synced && d.provider.synced, 'sync');
    const original = c.text.toString();

    const v1 = await api(portA).post(`/workspaces/${wid}/documents/${did}/versions`).set(auth(owner.token)).send({ label: 'Draft 1' }).expect(201);
    c.text.insert(0, 'CHANGED ');
    await waitFor(() => d.text.toString().startsWith('CHANGED '), 'edit visible');

    await api(portA).post(`/workspaces/${wid}/documents/${did}/versions/${v1.body.id}/restore`).set(auth(owner.token)).expect(200);
    await waitFor(() => c.text.toString() === original && d.text.toString() === original, 'restore reaches both replicas');

    const list = await api(portA).get(`/workspaces/${wid}/documents/${did}/versions`).set(auth(viewer.token)).expect(200);
    const labels = list.body.map((v: { label: string }) => v.label);
    expect(labels).toContain('Draft 1');
    expect(labels.some((l: string) => l.startsWith('Before restoring'))).toBe(true);

    const one = await api(portA).get(`/workspaces/${wid}/documents/${did}/versions/${v1.body.id}`).set(auth(viewer.token)).expect(200);
    expect(one.body.content).toBe(original);

    await api(portA).post(`/workspaces/${wid}/documents/${did}/versions`).set(auth(viewer.token)).send({}).expect(403);
    await api(portA).post(`/workspaces/${wid}/documents/${did}/versions/${v1.body.id}/restore`).set(auth(viewer.token)).expect(403);
  });

  it('deleting a document disconnects live clients', async () => {
    const c = connect(portA, wid, did, owner.token, 'Owner');
    await waitFor(() => c.provider.synced, 'sync');
    await api(portA).delete(`/workspaces/${wid}/documents/${did}`).set(auth(owner.token)).expect(204);
    await waitFor(() => !c.provider.wsconnected, 'socket closed');
  });

  it('keeps editing and persisting when Redis is unreachable (degrades to single replica)', async () => {
    const goodRedis = process.env.REDIS_URL;
    process.env.REDIS_URL = 'redis://127.0.0.1:6390'; // nothing listens here
    const { app: lonely, port } = await boot();
    process.env.REDIS_URL = goodRedis;
    try {
      const doc = await api(port).post(`/workspaces/${wid}/documents`).set(auth(owner.token)).send({ title: 'No redis' }).expect(201);
      const c = connect(port, wid, doc.body.id, owner.token, 'Owner');
      await waitFor(() => c.provider.synced, 'sync without redis', 8000);
      c.text.insert(0, 'still works');
      await waitFor(async () => {
        const res = await api(port).get(`/workspaces/${wid}/documents/${doc.body.id}`).set(auth(owner.token));
        return res.body.content === 'still works';
      }, 'content readable');
    } finally {
      await lonely.close();
    }
  });

  it('exposes Prometheus metrics', async () => {
    const res = await api(portA).get('/metrics').expect(200);
    expect(res.text).toContain('collab_ws_connections');
    expect(res.text).toContain('http_request_duration_seconds');
  });
});
