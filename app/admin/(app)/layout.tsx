import { requireAdmin } from '@/lib/auth';
import { q1 } from '@/lib/db';
import NavLinks from './NavLinks';
import { logout } from '../login/actions';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const me = await requireAdmin();
  const c = await q1<{ approvals: number; inbox: number; ready: number }>(`
    SELECT
      (SELECT count(*)::int FROM messages WHERE status = 'pending_approval') AS approvals,
      (SELECT count(*)::int FROM messages WHERE direction = 'in' AND created_at > now() - interval '3 days') AS inbox,
      (SELECT count(*)::int FROM leads WHERE stage = 'ready') AS ready
  `);
  const items = [
    { href: '/admin', label: 'Overview' },
    { href: '/admin/leads', label: 'Leads' },
    { href: '/admin/search', label: 'Find leads' },
    { href: '/admin/approvals', label: 'Approvals', count: c?.approvals },
    { href: '/admin/inbox', label: 'Replies', count: c?.inbox },
    { href: '/admin/handover', label: 'Ready for you', count: c?.ready },
    { href: '/admin/clients', label: 'Clients' },
    { href: '/admin/activity', label: 'Activity log' },
    { href: '/admin/settings', label: 'Settings' },
  ];
  return (
    <div className="shell">
      <aside className="sidebar">
        <a href="/admin" className="brand">
          Clear<span>Desk</span>
        </a>
        <NavLinks items={items} />
        <div className="foot">
          <div style={{ marginBottom: 6, wordBreak: 'break-all' }}>{me.email}</div>
          <div className="row" style={{ gap: 14 }}>
            <a href="/" target="_blank">Public site</a>
            <form action={logout}>
              <button className="btn-link" style={{ color: '#9fc3dd' }}>Sign out</button>
            </form>
          </div>
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
