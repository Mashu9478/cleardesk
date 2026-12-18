import Link from 'next/link';
import { requireClient } from '@/lib/auth';
import { q, q1 } from '@/lib/db';
import { Badge, Empty, PageHead, Stat } from '@/components/ui';
import {
  DOC_COLS,
  TASK_COLS,
  TASK_STATUS,
  fmtDay,
  fmtSize,
  monthLabel,
  type DocMeta,
  type Task,
} from '@/lib/clients';
import { fmtDate } from '@/lib/format';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Overview' };

function greeting() {
  const h = Number(new Date().toLocaleString('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Asia/Karachi' }));
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export default async function PortalHome() {
  const me = await requireClient();
  const [stats, upcoming, recent, docs, reports] = await Promise.all([
    q1<{ pending: number; overdue: number; done_month: number; docs: number }>(
      `SELECT
         (SELECT count(*)::int FROM tasks WHERE client_id = $1 AND status <> 'done') AS pending,
         (SELECT count(*)::int FROM tasks WHERE client_id = $1 AND status <> 'done' AND due_date < CURRENT_DATE) AS overdue,
         (SELECT count(*)::int FROM tasks WHERE client_id = $1 AND status = 'done' AND done_at >= date_trunc('month', now())) AS done_month,
         (SELECT count(*)::int FROM documents WHERE client_id = $1) AS docs`,
      [me.id],
    ),
    q<Task>(
      `SELECT ${TASK_COLS} FROM tasks WHERE client_id = $1 AND status <> 'done'
       ORDER BY due_date ASC NULLS LAST, id LIMIT 6`,
      [me.id],
    ),
    q<Task>(`SELECT ${TASK_COLS} FROM tasks WHERE client_id = $1 AND status = 'done' ORDER BY done_at DESC LIMIT 5`, [me.id]),
    q<DocMeta>(`SELECT ${DOC_COLS} FROM documents WHERE client_id = $1 ORDER BY created_at DESC LIMIT 5`, [me.id]),
    q<{ id: number; period: string; created_at: Date | string }>(
      'SELECT id, period, created_at FROM reports WHERE client_id = $1 ORDER BY period DESC LIMIT 3',
      [me.id],
    ),
  ]);
  const latest = reports[0];

  return (
    <>
      <PageHead
        title={`${greeting()}, ${me.name.split(/\s+/)[0]}`}
        sub={`Here is everything we are handling${me.business_name ? ` for ${me.business_name}` : ''}.`}
      />

      <div className="grid grid-4" style={{ marginBottom: 20 }}>
        <Stat
          label="Tasks pending"
          value={stats?.pending ?? 0}
          sub={stats?.overdue ? <span style={{ color: 'var(--red)' }}>{stats.overdue} overdue</span> : 'All on schedule'}
        />
        <Stat label="Done this month" value={stats?.done_month ?? 0} sub="Tasks completed" />
        <Stat label="Documents" value={stats?.docs ?? 0} sub={<Link href="/portal/documents">Open documents</Link>} />
        <Stat
          label="Latest report"
          value={latest ? monthLabel(latest.period).split(' ')[0] : '—'}
          sub={
            latest ? (
              <a href={`/api/reports/${latest.id}`}>Download PDF</a>
            ) : (
              'Your first report arrives after month end'
            )
          }
        />
      </div>

      <div className="grid grid-2">
        <div className="card">
          <div className="row between">
            <h3>Coming up</h3>
            <Link href="/portal/tasks" style={{ fontSize: 13 }}>
              All tasks
            </Link>
          </div>
          {upcoming.length ? (
            <div className="table-wrap" style={{ border: 0 }}>
              <table className="table">
                <tbody>
                  {upcoming.map((t) => (
                    <tr key={t.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{t.title}</div>
                        {t.status === 'in_progress' ? <Badge tone="blue">In progress</Badge> : null}
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {t.overdue ? (
                          <Badge tone="red">Overdue · {fmtDay(t.due_date)}</Badge>
                        ) : t.due_date ? (
                          <span className="muted">Due {fmtDay(t.due_date)}</span>
                        ) : (
                          <span className="muted">No date</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>Nothing pending right now.</Empty>
          )}
        </div>

        <div className="card">
          <h3>Recently done</h3>
          {recent.length ? (
            <div className="table-wrap" style={{ border: 0 }}>
              <table className="table">
                <tbody>
                  {recent.map((t) => (
                    <tr key={t.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{t.title}</div>
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <Badge tone={TASK_STATUS.done.tone}>Done {fmtDate(t.done_at)}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>Completed work will appear here.</Empty>
          )}
        </div>

        <div className="card">
          <div className="row between">
            <h3>Latest documents</h3>
            <Link href="/portal/documents" style={{ fontSize: 13 }}>
              Upload or view all
            </Link>
          </div>
          {docs.length ? (
            <div className="table-wrap" style={{ border: 0 }}>
              <table className="table">
                <tbody>
                  {docs.map((d) => (
                    <tr key={d.id}>
                      <td>
                        <a href={`/api/documents/${d.id}`}>{d.filename}</a>
                        <div className="muted" style={{ fontSize: 12.5 }}>
                          {d.uploaded_by === 'client' ? 'Uploaded by you' : 'From ClearDesk'} · {fmtSize(d.size)}
                        </div>
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }} className="muted">
                        {fmtDate(d.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>No documents yet.</Empty>
          )}
        </div>

        <div className="card">
          <div className="row between">
            <h3>Reports</h3>
            <Link href="/portal/reports" style={{ fontSize: 13 }}>
              All reports
            </Link>
          </div>
          {reports.length ? (
            <div className="table-wrap" style={{ border: 0 }}>
              <table className="table">
                <tbody>
                  {reports.map((r) => (
                    <tr key={r.id}>
                      <td style={{ fontWeight: 600 }}>{monthLabel(r.period)}</td>
                      <td style={{ textAlign: 'right' }}>
                        <a className="btn btn-sm" href={`/api/reports/${r.id}`}>
                          Download PDF
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>Your monthly reports will appear here.</Empty>
          )}
        </div>
      </div>
    </>
  );
}
