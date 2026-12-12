'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { ApiError, post, setSession, User } from './api';
import { ErrorText } from './ui';

export default function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const isRegister = mode === 'register';

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    setBusy(true);
    const f = new FormData(e.currentTarget);
    try {
      const body: Record<string, string> = { email: String(f.get('email')), password: String(f.get('password')) };
      if (isRegister) body.name = String(f.get('name'));
      const res = await post<{ accessToken: string; user: User }>(`/auth/${mode}`, body);
      setSession(res.accessToken, res.user);
      router.replace('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reach the server');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <form onSubmit={submit} className="card">
        <h1>{isRegister ? 'Create your account' : 'Welcome back'}</h1>
        {isRegister && (
          <label>Name<input name="name" required maxLength={100} autoComplete="name" /></label>
        )}
        <label>Email<input name="email" type="email" required autoComplete="email" /></label>
        <label>
          Password
          <input name="password" type="password" required minLength={isRegister ? 8 : 1} autoComplete={isRegister ? 'new-password' : 'current-password'} />
        </label>
        <ErrorText>{error}</ErrorText>
        <button disabled={busy}>{busy ? 'Please wait…' : isRegister ? 'Sign up' : 'Sign in'}</button>
        <p className="muted">
          {isRegister ? <>Have an account? <Link href="/login">Sign in</Link></> : <>New here? <Link href="/register">Create an account</Link></>}
        </p>
      </form>
    </main>
  );
}
