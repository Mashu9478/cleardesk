import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import bcrypt from 'bcryptjs';
import { safeEqual, sign } from './crypto';
import { q1 } from './db';

export type Role = 'admin' | 'client';
export type Session = { role: Role; id: number; exp: number };

const COOKIE = { admin: 'cd_admin', client: 'cd_client' } as const;
const DAYS = 14;

function encode(s: Session): string {
  const body = Buffer.from(JSON.stringify(s)).toString('base64url');
  return `${body}.${sign(body)}`;
}

function decode(raw: string | undefined): Session | null {
  if (!raw) return null;
  const [body, sig] = raw.split('.');
  if (!body || !sig || !safeEqual(sign(body), sig)) return null;
  try {
    const s = JSON.parse(Buffer.from(body, 'base64url').toString()) as Session;
    return s.exp > Date.now() ? s : null;
  } catch {
    return null;
  }
}

export async function startSession(role: Role, id: number) {
  const exp = Date.now() + DAYS * 86400_000;
  (await cookies()).set(COOKIE[role], encode({ role, id, exp }), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires: new Date(exp),
  });
}

export async function endSession(role: Role) {
  (await cookies()).delete(COOKIE[role]);
}

export async function getSession(role: Role): Promise<Session | null> {
  const s = decode((await cookies()).get(COOKIE[role])?.value);
  return s && s.role === role ? s : null;
}

/** Use at the top of every admin page, server action and admin API route. */
export async function requireAdmin(): Promise<{ id: number; email: string }> {
  const s = await getSession('admin');
  if (!s) redirect('/admin/login');
  const user = await q1<{ id: number; email: string }>('SELECT id, email FROM admin_users WHERE id = $1', [s.id]);
  if (!user) redirect('/admin/login');
  return user;
}

export type ClientUser = { id: number; name: string; email: string; business_name: string | null; currency: string };

/** Use at the top of every portal page, server action and portal API route. */
export async function requireClient(): Promise<ClientUser> {
  const s = await getSession('client');
  if (!s) redirect('/portal/login');
  const c = await q1<ClientUser>(
    "SELECT id, name, email, business_name, currency FROM clients WHERE id = $1 AND status <> 'archived'",
    [s.id],
  );
  if (!c) redirect('/portal/login');
  return c;
}

export const hashPassword = (p: string) => bcrypt.hash(p, 10);
export const checkPassword = (p: string, hash: string) => bcrypt.compare(p, hash);
