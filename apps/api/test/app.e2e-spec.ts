import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/common/configure-app';

const run = Date.now();
const email = (n: string) => `${n}-${run}@test.dev`;
const password = 'correct-horse-battery';

describe('API (e2e, real Postgres)', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());

  const register = async (n: string) => {
    const res = await http().post('/auth/register').send({ email: email(n), password, name: n }).expect(201);
    return { token: res.body.accessToken as string, id: res.body.user.id as string };
  };
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('auth', () => {
    it('registers, rejects duplicates, logs in, and returns /me', async () => {
      const { token } = await register('alice');
      await http().post('/auth/register').send({ email: email('alice'), password, name: 'a' }).expect(409);

      const login = await http().post('/auth/login').send({ email: email('alice'), password }).expect(201);
      expect(login.body.accessToken).toBeDefined();

      const me = await http().get('/auth/me').set(auth(token)).expect(200);
      expect(me.body.email).toBe(email('alice'));
      expect(me.body.passwordHash).toBeUndefined();
    });

    it('rejects bad credentials, bad input and missing tokens', async () => {
      await http().post('/auth/login').send({ email: email('alice'), password: 'wrong-password' }).expect(401);
      await http().post('/auth/login').send({ email: 'nobody@test.dev', password }).expect(401);
      await http().post('/auth/register').send({ email: 'not-an-email', password, name: 'x' }).expect(400);
      await http().post('/auth/register').send({ email: email('short'), password: '123', name: 'x' }).expect(400);
      await http().get('/auth/me').expect(401);
      await http().get('/auth/me').set(auth('garbage')).expect(401);
    });
  });

  describe('workspaces, roles and documents', () => {
    let owner: { token: string; id: string };
    let editor: { token: string; id: string };
    let viewer: { token: string; id: string };
    let outsider: { token: string; id: string };
    let wid: string;
    let did: string;

    beforeAll(async () => {
      owner = await register('owner');
      editor = await register('editor');
      viewer = await register('viewer');
      outsider = await register('outsider');
      const ws = await http().post('/workspaces').set(auth(owner.token)).send({ name: 'Team' }).expect(201);
      wid = ws.body.id;
      await http().post(`/workspaces/${wid}/members`).set(auth(owner.token)).send({ email: email('editor'), role: 'editor' }).expect(201);
      await http().post(`/workspaces/${wid}/members`).set(auth(owner.token)).send({ email: email('viewer'), role: 'viewer' }).expect(201);
    });

    it('lists workspaces per member and hides them from outsiders', async () => {
      const mine = await http().get('/workspaces').set(auth(editor.token)).expect(200);
      expect(mine.body.map((w: { id: string }) => w.id)).toContain(wid);
      const theirs = await http().get('/workspaces').set(auth(outsider.token)).expect(200);
      expect(theirs.body).toEqual([]);
    });

    it('only the owner can add members, and cannot grant owner', async () => {
      await http().post(`/workspaces/${wid}/members`).set(auth(editor.token)).send({ email: email('outsider'), role: 'viewer' }).expect(403);
      await http().post(`/workspaces/${wid}/members`).set(auth(owner.token)).send({ email: email('outsider'), role: 'owner' }).expect(400);
      await http().post(`/workspaces/${wid}/members`).set(auth(outsider.token)).send({ email: email('outsider'), role: 'viewer' }).expect(404);
    });

    it('editor can create/update documents; viewer can only read', async () => {
      const created = await http().post(`/workspaces/${wid}/documents`).set(auth(editor.token)).send({ title: 'Spec' }).expect(201);
      did = created.body.id;

      await http().patch(`/workspaces/${wid}/documents/${did}`).set(auth(editor.token)).send({ title: 'Spec v2' }).expect(200);
      const read = await http().get(`/workspaces/${wid}/documents/${did}`).set(auth(viewer.token)).expect(200);
      expect(read.body.title).toBe('Spec v2');
      expect(read.body.state).toBeUndefined(); // binary CRDT state never leaves the server

      await http().post(`/workspaces/${wid}/documents`).set(auth(viewer.token)).send({ title: 'nope' }).expect(403);
      await http().patch(`/workspaces/${wid}/documents/${did}`).set(auth(viewer.token)).send({ title: 'x' }).expect(403);
      // content is only editable through the real-time channel
      await http().patch(`/workspaces/${wid}/documents/${did}`).set(auth(editor.token)).send({ title: 'ok', content: 'x' }).expect(400);
      await http().delete(`/workspaces/${wid}/documents/${did}`).set(auth(viewer.token)).expect(403);
    });

    it('list view omits content', async () => {
      const list = await http().get(`/workspaces/${wid}/documents`).set(auth(viewer.token)).expect(200);
      expect(list.body.length).toBeGreaterThan(0);
      expect(list.body[0].content).toBeUndefined();
    });

    it('outsiders get 404 on everything, and ids cannot cross workspaces', async () => {
      await http().get(`/workspaces/${wid}/documents`).set(auth(outsider.token)).expect(404);
      await http().get(`/workspaces/${wid}/documents/${did}`).set(auth(outsider.token)).expect(404);

      // outsider's own workspace must not expose the owner's document id
      const other = await http().post('/workspaces').set(auth(outsider.token)).send({ name: 'Mine' }).expect(201);
      await http().get(`/workspaces/${other.body.id}/documents/${did}`).set(auth(outsider.token)).expect(404);
    });

    it('rejects malformed ids and unknown fields', async () => {
      await http().get(`/workspaces/not-a-uuid/documents`).set(auth(owner.token)).expect(400);
      await http().post(`/workspaces/${wid}/documents`).set(auth(owner.token)).send({ title: 't', admin: true }).expect(400);
    });

    it('editor can delete a document', async () => {
      await http().delete(`/workspaces/${wid}/documents/${did}`).set(auth(editor.token)).expect(204);
      await http().get(`/workspaces/${wid}/documents/${did}`).set(auth(owner.token)).expect(404);
    });
  });
});
