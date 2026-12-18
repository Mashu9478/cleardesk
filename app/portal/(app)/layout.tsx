import '../portal.css';
import { requireClient } from '@/lib/auth';
import { q1 } from '@/lib/db';
import { getContact } from '@/components/public/contact';
import { clientLogout } from '../actions';
import PortalNav from './PortalNav';

export const dynamic = 'force-dynamic';
export const metadata = { title: { default: 'Client area', template: '%s · ClearDesk client area' } };

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const me = await requireClient();
  const [c, contact] = await Promise.all([
    q1<{ pending: number }>("SELECT count(*)::int AS pending FROM tasks WHERE client_id = $1 AND status <> 'done'", [me.id]),
    getContact(),
  ]);
  return (
    <div className="shell">
      <aside className="sidebar">
        <a href="/portal" className="brand">
          Clear<span>Desk</span>
        </a>
        <PortalNav pending={c?.pending ?? 0} />
        <div className="foot">
          <div style={{ color: '#fff', fontWeight: 600 }}>{me.business_name || me.name}</div>
          <div style={{ marginBottom: 12, wordBreak: 'break-all' }}>{me.email}</div>
          <div style={{ marginBottom: 12 }}>
            Need something?{' '}
            <a href={contact.whatsappUrl} target="_blank" rel="noopener noreferrer">
              WhatsApp Hamas
            </a>
          </div>
          <form action={clientLogout}>
            <button className="btn-link" style={{ color: '#9fc3dd' }}>
              Sign out
            </button>
          </form>
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
