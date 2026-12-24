import { redirect } from 'next/navigation';
import { q1 } from '@/lib/db';
import { getSession } from '@/lib/auth';
import LoginForm from './LoginForm';
import ResetForm from './ResetForm';
import { resetKeyValid, setupKeyValid } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin sign in' };

export default async function AdminLogin({ searchParams }: { searchParams: Promise<{ setup?: string; reset?: string }> }) {
  const { setup = '', reset = '' } = await searchParams;
  if (!reset && (await getSession('admin'))) redirect('/admin');
  const hasAdmin = await q1<{ email: string }>('SELECT email FROM admin_users ORDER BY id LIMIT 1');
  const resetOk = !!hasAdmin && (await resetKeyValid(reset));
  return (
    <div className="auth">
      <div className="card">
        <div className="brand">
          Clear<span>Desk</span>
        </div>
        <p className="muted" style={{ marginBottom: 18 }}>Admin dashboard</p>
        {reset ? (
          resetOk ? (
            <ResetForm resetKey={reset} email={hasAdmin!.email} />
          ) : (
            <div className="notice warn">This reset link is not valid or has expired. Ask for a new one.</div>
          )
        ) : !hasAdmin && !(await setupKeyValid(setup)) ? (
          <div className="notice warn">The admin account has not been created yet. Open the private setup link to create it.</div>
        ) : (
          <LoginForm firstRun={!hasAdmin} setupKey={setup} />
        )}
      </div>
    </div>
  );
}
