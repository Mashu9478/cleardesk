import Link from 'next/link';
import { q1 } from '@/lib/db';
import InviteForm from './InviteForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Set up your client login' };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const c =
    token && token.length >= 16
      ? await q1<{ name: string; email: string; business_name: string | null }>(
          "SELECT name, email, business_name FROM clients WHERE invite_token = $1 AND invite_expires > now() AND status <> 'archived'",
          [token],
        )
      : null;

  return (
    <div className="auth">
      <div className="card">
        <div className="brand">
          Clear<span>Desk</span>
        </div>
        {c ? (
          <>
            <p className="muted" style={{ marginBottom: 6 }}>
              Welcome, {c.name.split(/\s+/)[0]}!
            </p>
            <p style={{ fontSize: 14, marginBottom: 18 }}>
              Set a password for your client area{c.business_name ? ` for ${c.business_name}` : ''}. You will sign in
              with <strong>{c.email}</strong>.
            </p>
            <InviteForm token={token} email={c.email} />
          </>
        ) : (
          <>
            <div className="notice warn" style={{ margin: '12px 0 16px' }}>
              This invite link has expired or was already used.
            </div>
            <p style={{ fontSize: 14 }}>
              Invite links work for 7 days. Please ask Hamas for a new one, or sign in if you already set a password.
            </p>
            <Link className="btn btn-primary" href="/portal/login">
              Go to sign in
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
