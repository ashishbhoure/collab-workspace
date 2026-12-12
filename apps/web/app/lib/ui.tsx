'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import type { User } from './api';

export function Shell({ user, onLogout, crumbs, children }: {
  user: User | null;
  onLogout: () => void;
  crumbs?: { href?: string; label: string }[];
  children: ReactNode;
}) {
  return (
    <>
      <header className="topbar">
        <nav className="crumbs">
          <Link href="/" className="brand">Collab</Link>
          {crumbs?.map((c) => (
            <span key={c.label}>
              <span className="sep">/</span>
              {c.href ? <Link href={c.href}>{c.label}</Link> : <span>{c.label}</span>}
            </span>
          ))}
        </nav>
        <div className="who">
          {user && <span data-testid="user-name">{user.name}</span>}
          <button className="ghost" onClick={onLogout}>Sign out</button>
        </div>
      </header>
      <main className="page">{children}</main>
    </>
  );
}

export const ErrorText = ({ children }: { children?: ReactNode }) =>
  children ? <p className="error" role="alert">{children}</p> : null;

/** Deterministic colour per user, used for presence chips. */
export function colorFor(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 70% 45%)`;
}
