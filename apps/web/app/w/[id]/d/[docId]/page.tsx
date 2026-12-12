'use client';

import { useParams, useRouter } from 'next/navigation';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { api, DocSummary, patch, post, useSession, Version, Workspace } from '../../../../lib/api';
import { ErrorText, Shell } from '../../../../lib/ui';
import Editor, { Status } from './Editor';

export default function DocumentPage() {
  const { id, docId } = useParams<{ id: string; docId: string }>();
  const router = useRouter();
  const { user, logout } = useSession();
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [title, setTitle] = useState('');
  const [versions, setVersions] = useState<Version[]>([]);
  const [status, setStatus] = useState<Status>('connecting');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadVersions = useCallback(
    () => api<Version[]>(`/workspaces/${id}/documents/${docId}/versions`).then(setVersions, () => undefined),
    [id, docId],
  );

  useEffect(() => {
    if (!user) return;
    Promise.all([api<Workspace[]>('/workspaces'), api<DocSummary>(`/workspaces/${id}/documents/${docId}`)]).then(
      ([all, doc]) => {
        setWorkspace(all.find((w) => w.id === id) ?? null);
        setTitle(doc.title);
      },
      () => router.replace(`/w/${id}`),
    );
    void loadVersions();
  }, [user, id, docId, router, loadVersions]);

  const canEdit = workspace?.role === 'owner' || workspace?.role === 'editor';

  async function saveTitle() {
    if (!canEdit || !title.trim()) return;
    try {
      await patch(`/workspaces/${id}/documents/${docId}`, { title: title.trim() });
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function saveVersion(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const label = String(new FormData(form).get('label') ?? '').trim();
    try {
      await post(`/workspaces/${id}/documents/${docId}/versions`, label ? { label } : {});
      form.reset();
      setNotice('Version saved');
      await loadVersions();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function restore(v: Version) {
    if (!window.confirm(`Restore "${v.label}"? The current text is saved as a version first.`)) return;
    try {
      await post(`/workspaces/${id}/documents/${docId}/versions/${v.id}/restore`);
      setNotice(`Restored "${v.label}"`);
      await loadVersions();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function remove() {
    if (!window.confirm('Delete this document for everyone?')) return;
    await api(`/workspaces/${id}/documents/${docId}`, { method: 'DELETE' });
    router.replace(`/w/${id}`);
  }

  const onStatus = useCallback((s: Status) => setStatus(s), []);

  return (
    <Shell user={user} onLogout={logout} crumbs={[{ href: `/w/${id}`, label: workspace?.name ?? '…' }, { label: title || '…' }]}>
      <div className="doc-head">
        <input
          className="title"
          value={title}
          readOnly={!canEdit}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={saveTitle}
          maxLength={200}
          aria-label="Document title"
          data-testid="doc-title"
        />
        <span className={`status ${status}`} data-testid="status">{status}</span>
        {canEdit && <button className="ghost danger" onClick={remove}>Delete</button>}
      </div>
      <ErrorText>{error}</ErrorText>
      {notice && <p className="ok" role="status">{notice}</p>}

      <div className="grid doc">
        {user && workspace ? (
          <Editor workspaceId={id} docId={docId} user={user} readOnly={!canEdit} onStatus={onStatus} />
        ) : (
          <p className="muted">Loading…</p>
        )}

        <aside>
          <h2>History</h2>
          {canEdit && (
            <form onSubmit={saveVersion} className="row">
              <input name="label" placeholder="Version label (optional)" maxLength={100} data-testid="version-label" />
              <button data-testid="save-version">Save</button>
            </form>
          )}
          <ul className="list compact" data-testid="versions">
            {versions.length === 0 && <li className="muted">No versions yet</li>}
            {versions.map((v) => (
              <li key={v.id}>
                <span>
                  {v.label}
                  <span className="muted small block">{new Date(v.createdAt).toLocaleString()}</span>
                </span>
                {canEdit && <button className="ghost" onClick={() => restore(v)}>Restore</button>}
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </Shell>
  );
}
