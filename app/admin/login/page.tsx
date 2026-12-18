import { redirect } from 'next/navigation';
import { q1 } from '@/lib/db';
import { getSession } from '@/lib/auth';
import LoginForm from './LoginForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin sign in' };

export default async function AdminLogin() {
  if (await getSession('admin')) redirect('/admin');
  const hasAdmin = await q1('SELECT 1 FROM admin_users LIMIT 1');
  return (
    <div className="auth">
      <div className="card">
        <div className="brand">
          Clear<span>Desk</span>
        </div>
        <p className="muted" style={{ marginBottom: 18 }}>Admin dashboard</p>
        <LoginForm firstRun={!hasAdmin} />
      </div>
    </div>
  );
}
