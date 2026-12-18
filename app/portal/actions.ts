'use server';

import { redirect } from 'next/navigation';
import { q, q1 } from '@/lib/db';
import { checkPassword, endSession, hashPassword, startSession } from '@/lib/auth';

export type PortalAuthState = { error?: string };

export async function clientLogin(_: PortalAuthState, form: FormData): Promise<PortalAuthState> {
  const email = String(form.get('email') || '').trim().toLowerCase();
  const password = String(form.get('password') || '');
  if (!email || !password) return { error: 'Enter your email and password.' };
  const c = await q1<{ id: number; password_hash: string | null }>(
    "SELECT id, password_hash FROM clients WHERE lower(email) = $1 AND status <> 'archived'",
    [email],
  );
  if (!c || !c.password_hash || !(await checkPassword(password, c.password_hash))) {
    await new Promise((r) => setTimeout(r, 600));
    return { error: 'Wrong email or password. If you have not set a password yet, use the invite link Hamas sent you.' };
  }
  await startSession('client', c.id);
  redirect('/portal');
}

export async function clientLogout() {
  await endSession('client');
  redirect('/portal/login');
}

/** Invite link: set a password (min 8 chars), then sign in. */
export async function acceptInvite(_: PortalAuthState, form: FormData): Promise<PortalAuthState> {
  const t = String(form.get('token') || '');
  const password = String(form.get('password') || '');
  const confirm = String(form.get('confirm') || '');
  if (password.length < 8) return { error: 'Please use at least 8 characters.' };
  if (password !== confirm) return { error: 'The two passwords do not match.' };
  const c = await q1<{ id: number }>(
    "SELECT id FROM clients WHERE invite_token = $1 AND invite_expires > now() AND status <> 'archived'",
    [t],
  );
  if (!c) return { error: 'This invite link has expired or was already used. Please ask Hamas for a new one.' };
  await q(
    'UPDATE clients SET password_hash = $2, invite_token = NULL, invite_expires = NULL WHERE id = $1 AND invite_token = $3',
    [c.id, await hashPassword(password), t],
  );
  await startSession('client', c.id);
  redirect('/portal');
}
