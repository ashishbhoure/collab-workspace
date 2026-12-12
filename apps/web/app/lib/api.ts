'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

// Empty = same origin (behind the ALB / ingress). Set to e.g. http://localhost:4000 for local dev.
export const API = process.env.NEXT_PUBLIC_API_URL ?? '';

export interface User { id: string; email: string; name: string }
export interface Workspace { id: string; name: string; role: 'owner' | 'editor' | 'viewer'; createdAt: string }
export interface DocSummary { id: string; title: string; updatedAt: string; createdBy: string }
export interface Member { userId: string; email: string; name: string; role: string }
export interface Version { id: string; label: string; createdAt: string }

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const TOKEN_KEY = 'collab.token';
const USER_KEY = 'collab.user';

export const getToken = () => (typeof window === 'undefined' ? null : localStorage.getItem(TOKEN_KEY));

export function setSession(token: string, user: User) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = Array.isArray(body.message) ? body.message.join(', ') : body.message ?? res.statusText;
    throw new ApiError(res.status, msg);
  }
  return body as T;
}

export const post = <T,>(path: string, data?: unknown) =>
  api<T>(path, { method: 'POST', body: data === undefined ? undefined : JSON.stringify(data) });

export const patch = <T,>(path: string, data: unknown) => api<T>(path, { method: 'PATCH', body: JSON.stringify(data) });

export function collabUrl() {
  const base = API || window.location.origin;
  return `${base.replace(/^http/, 'ws')}/collab`;
}

/** Redirects to /login when there is no session; returns the stored user once known. */
export function useSession() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    const raw = localStorage.getItem(USER_KEY);
    if (!getToken() || !raw) {
      router.replace('/login');
      return;
    }
    setUser(JSON.parse(raw));
  }, [router]);

  const logout = useCallback(() => {
    clearSession();
    router.replace('/login');
  }, [router]);

  return { user, logout };
}
