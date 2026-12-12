'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError, api, DocSummary, Member, post, useSession, Workspace } from '../../lib/api';
import { ErrorText, Shell } from '../../lib/ui';

export default function WorkspacePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, logout } = useSession();
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [docs, setDocs] = useState<DocSummary[] | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [error, setError] = useState('');
  const [inviteMsg, setInviteMsg] = useState('');

  const load = useCallback(async () => {
    try {
      const [all, d, m] = await Promise.all([
        api<Workspace[]>('/workspaces'),
        api<DocSummary[]>(`/workspaces/${id}/documents`),
        api<Member[]>(`/workspaces/${id}/members`),
      ]);
      setWorkspace(all.find((w) => w.id === id) ?? null);
      setDocs(d);
      setMembers(m);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) router.replace('/');
      else setError((e as Error).message);
    }
  }, [id, router]);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  const canEdit = workspace?.role === 'owner' || workspace?.role === 'editor';

  async function createDoc(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const title = String(new FormData(form).get('title')).trim();
    if (!title) return;
    try {
      const doc = await post<{ id: string }>(`/workspaces/${id}/documents`, { title });
      router.push(`/w/${id}/d/${doc.id}`);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function invite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setInviteMsg('');
    setError('');
    try {
      await post(`/workspaces/${id}/members`, { email: String(f.get('email')), role: String(f.get('role')) });
      setInviteMsg('Member added');
      form.reset();
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <Shell user={user} onLogout={logout} crumbs={[{ label: workspace?.name ?? '…' }]}>
      <div className="grid">
        <section>
          <h2>Documents</h2>
          {canEdit && (
            <form onSubmit={createDoc} className="row">
              <input name="title" placeholder="New document title" maxLength={200} required data-testid="new-doc-title" />
              <button data-testid="create-doc">Create</button>
            </form>
          )}
          <ErrorText>{error}</ErrorText>
          {docs === null ? (
            <p className="muted">Loading…</p>
          ) : docs.length === 0 ? (
            <p className="muted">No documents yet.</p>
          ) : (
            <ul className="list">
              {docs.map((d) => (
                <li key={d.id}>
                  <Link href={`/w/${id}/d/${d.id}`} data-testid="doc-link">{d.title}</Link>
                  <span className="muted small">{new Date(d.updatedAt).toLocaleString()}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside>
          <h2>Members</h2>
          <ul className="list compact">
            {members.map((m) => (
              <li key={m.userId}>
                <span>{m.name} <span className="muted small">{m.email}</span></span>
                <span className={`badge ${m.role}`}>{m.role}</span>
              </li>
            ))}
          </ul>
          {workspace?.role === 'owner' && (
            <form onSubmit={invite} className="stack">
              <input name="email" type="email" placeholder="Teammate's email" required data-testid="invite-email" />
              <select name="role" defaultValue="editor" data-testid="invite-role">
                <option value="editor">Editor (can edit)</option>
                <option value="viewer">Viewer (read-only)</option>
              </select>
              <button data-testid="invite-submit">Add member</button>
              {inviteMsg && <p className="ok" role="status">{inviteMsg}</p>}
            </form>
          )}
        </aside>
      </div>
    </Shell>
  );
}
