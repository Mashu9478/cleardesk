import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { q1 } from '@/lib/db';
import { getContact } from '@/components/public/contact';
import LoginForm from './LoginForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Client login' };

export default async function PortalLogin() {
  const s = await getSession('client');
  if (s) {
    const ok = await q1("SELECT 1 FROM clients WHERE id = $1 AND status <> 'archived'", [s.id]);
    if (ok) redirect('/portal');
  }
  const c = await getContact();
  return (
    <div className="auth">
      <div className="card">
        <div className="brand">
          Clear<span>Desk</span>
        </div>
        <p className="muted" style={{ marginBottom: 18 }}>Client area: sign in to see your tasks, documents and reports.</p>
        <LoginForm />
        <p className="muted" style={{ fontSize: 13, marginTop: 16, marginBottom: 0 }}>
          Forgot your password or need access?{' '}
          <a href={c.whatsappUrl} target="_blank" rel="noopener noreferrer">
            Message Hamas on WhatsApp
          </a>{' '}
          or email <a href={`mailto:${c.email}`}>{c.email}</a>.
        </p>
        <p style={{ fontSize: 13, marginTop: 12, marginBottom: 0 }}>
          <Link href="/">← Back to the website</Link>
        </p>
      </div>
    </div>
  );
}
