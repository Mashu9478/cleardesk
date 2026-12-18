import '@/app/portal/portal.css';
import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { q } from '@/lib/db';
import { Badge, Empty, PageHead } from '@/components/ui';
import { CLIENT_STATUS, fmtDay } from '@/lib/clients';
import { countryName } from '@/lib/constants';
import { timeAgo } from '@/lib/format';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Clients' };

type Row = {
  id: number;
  name: string;
  business_name: string | null;
  email: string;
  country: string | null;
  status: string;
  has_password: boolean;
  pending: number;
  overdue: number;
  next_due: string | null;
  last_activity: Date | string | null;
  created_at: Date | string;
};

const FILTERS = [
  { id: 'current', label: 'Active & paused' },
  { id: 'active', label: 'Active' },
  { id: 'paused', label: 'Paused' },
  { id: 'archived', label: 'Archived' },
  { id: 'all', label: 'All' },
];

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const status = FILTERS.some((f) => f.id === sp.status) ? sp.status! : 'current';
  const where =
    status === 'current' ? "c.status <> 'archived'" : status === 'all' ? 'TRUE' : 'c.status = $1';
  const rows = await q<Row>(
    `SELECT c.id, c.name, c.business_name, c.email, c.country, c.status, c.created_at,
       (c.password_hash IS NOT NULL) AS has_password,
       (SELECT count(*)::int FROM tasks t WHERE t.client_id = c.id AND t.status <> 'done') AS pending,
       (SELECT count(*)::int FROM tasks t WHERE t.client_id = c.id AND t.status <> 'done' AND t.due_date < CURRENT_DATE) AS overdue,
       (SELECT to_char(min(t.due_date), 'YYYY-MM-DD') FROM tasks t WHERE t.client_id = c.id AND t.status <> 'done') AS next_due,
       GREATEST(
         c.created_at,
         (SELECT max(GREATEST(t.created_at, t.done_at)) FROM tasks t WHERE t.client_id = c.id),
         (SELECT max(d.created_at) FROM documents d WHERE d.client_id = c.id),
         (SELECT max(l.created_at) FROM ledger l WHERE l.client_id = c.id),
         (SELECT max(r.created_at) FROM reports r WHERE r.client_id = c.id)
       ) AS last_activity
     FROM clients c
     WHERE ${where}
     ORDER BY (SELECT count(*) FROM tasks t WHERE t.client_id = c.id AND t.status <> 'done' AND t.due_date < CURRENT_DATE) DESC,
              last_activity DESC NULLS LAST`,
    where.includes('$1') ? [status] : [],
  );

  return (
    <>
      <PageHead
        title="Clients"
        sub="Everyone whose paperwork you handle. Each client has a private login to follow along."
        actions={
          <Link className="btn btn-primary" href="/admin/clients/new">
            + New client
          </Link>
        }
      />
      <div className="tabs">
        {FILTERS.map((f) => (
          <Link key={f.id} href={f.id === 'current' ? '/admin/clients' : `/admin/clients?status=${f.id}`} className={f.id === status ? 'active' : ''}>
            {f.label}
          </Link>
        ))}
      </div>
      {rows.length ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Client</th>
                <th>Country</th>
                <th>Status</th>
                <th>Pending tasks</th>
                <th>Next due</th>
                <th>Last activity</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={r.overdue ? 'overdue' : ''}>
                  <td>
                    <Link href={`/admin/clients/${r.id}`} className="cell-title">
                      {r.business_name || r.name}
                    </Link>
                    <div className="cell-sub">
                      {r.business_name ? `${r.name} · ` : ''}
                      {r.email}
                    </div>
                    {!r.has_password ? (
                      <div style={{ marginTop: 4 }}>
                        <Badge tone="amber">No login yet</Badge>
                      </div>
                    ) : null}
                  </td>
                  <td className="nowrap">{r.country === 'PK' ? 'Pakistan' : countryName(r.country)}</td>
                  <td>
                    <Badge tone={CLIENT_STATUS[r.status]?.tone}>{CLIENT_STATUS[r.status]?.label ?? r.status}</Badge>
                  </td>
                  <td className="nowrap">
                    {r.pending}
                    {r.overdue ? (
                      <>
                        {' '}
                        <Badge tone="red">{r.overdue} overdue</Badge>
                      </>
                    ) : null}
                  </td>
                  <td className="nowrap">{fmtDay(r.next_due)}</td>
                  <td className="nowrap muted">{timeAgo(r.last_activity)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card">
          <Empty>
            {status === 'current' ? (
              <>
                No clients yet. When a lead says yes, open it and choose “Make client”, or{' '}
                <Link href="/admin/clients/new">add a client by hand</Link>.
              </>
            ) : (
              'No clients with this status.'
            )}
          </Empty>
        </div>
      )}
    </>
  );
}
