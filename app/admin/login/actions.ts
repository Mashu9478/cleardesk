'use server';

import { redirect } from 'next/navigation';
import { q, q1 } from '@/lib/db';
import { checkPassword, endSession, hashPassword, startSession } from '@/lib/auth';

export type LoginState = { error?: string };

export async function login(_: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get('email') || '').trim().toLowerCase();
  const password = String(form.get('password') || '');
  const user = await q1<{ id: number; password_hash: string }>(
    'SELECT id, password_hash FROM admin_users WHERE email = $1',
    [email],
  );
  if (!user || !(await checkPassword(password, user.password_hash))) {
    await new Promise((r) => setTimeout(r, 600));
    return { error: 'Wrong email or password.' };
  }
  await startSession('admin', user.id);
  redirect('/admin');
}

/** First-run only: creates the single admin account. Refuses once an admin exists. */
export async function setup(_: LoginState, form: FormData): Promise<LoginState> {
  const existing = await q1('SELECT 1 FROM admin_users LIMIT 1');
  if (existing) return { error: 'An admin account already exists. Please sign in.' };
  if (!(await setupKeyValid(String(form.get('key') || '')))) {
    return { error: 'This setup link is not valid. Use the private setup link you were given.' };
  }
  const email = String(form.get('email') || '').trim().toLowerCase();
  const password = String(form.get('password') || '');
  const confirm = String(form.get('confirm') || '');
  if (!email.includes('@')) return { error: 'Enter a valid email.' };
  if (password.length < 10) return { error: 'Use at least 10 characters for the password.' };
  if (password !== confirm) return { error: 'The two passwords do not match.' };
  const row = await q<{ id: number }>(
    'INSERT INTO admin_users (email, password_hash) VALUES ($1, $2) RETURNING id',
    [email, await hashPassword(password)],
  );
  await q("DELETE FROM settings WHERE key = 'setup_key'");
  await startSession('admin', row[0].id);
  redirect('/admin');
}

/** First-run setup needs the private key stored in settings.setup_key (one-time). */
export async function setupKeyValid(key: string): Promise<boolean> {
  if (!key) return false;
  const row = await q1<{ value: string }>("SELECT value FROM settings WHERE key = 'setup_key'");
  return !!row?.value && row.value === key;
}

export async function logout() {
  await endSession('admin');
  redirect('/admin/login');
}
