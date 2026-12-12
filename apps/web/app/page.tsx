'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { ApiError, api, post, useSession, Workspace } from './lib/api';
import { ErrorText, Shell } from './lib/ui';

export default function Dashboard() {
  const { user, logout } = useSession();
  const [workspaces, setWorkspaces] = useState<Workspace[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;
    api<Workspace[]>('/workspaces').then(setWorkspaces, (e) => setError(e.message));
  }, [user]);

  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const name = String(new FormData(form).get('name')).trim();
    if (!name) return;
    try {
      const ws = await post<{ id: string; name: string; createdAt: string }>('/workspaces', { name });
      setWorkspaces((cur) => [{ ...ws, role: 'owner' }, ...(cur ?? [])]);
      form.reset();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create workspace');
    }
  }

  return (
    <Shell user={user} onLogout={logout}>
      <h1>Your workspaces</h1>
      <form onSubmit={create} className="row">
        <input name="name" placeholder="New workspace name" maxLength={100} required data-testid="new-workspace-name" />
        <button data-testid="create-workspace">Create</button>
      </form>
      <ErrorText>{error}</ErrorText>
      {workspaces === null ? (
        <p className="muted">Loading…</p>
      ) : workspaces.length === 0 ? (
        <p className="muted">No workspaces yet. Create one to get started.</p>
      ) : (
        <ul className="list">
          {workspaces.map((w) => (
            <li key={w.id}>
              <Link href={`/w/${w.id}`} data-testid="workspace-link">{w.name}</Link>
              <span className={`badge ${w.role}`}>{w.role}</span>
            </li>
          ))}
        </ul>
      )}
    </Shell>
  );
}
