import '@/app/portal/portal.css';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getSession, requireAdmin } from '@/lib/auth';
import { q } from '@/lib/db';
import { Badge, Empty, Notice, PageHead, Stat } from '@/components/ui';
import {
  CLIENT_STATUS,
  REPEAT_LABEL,
  TASK_STATUS,
  currentMonth,
  fmtDay,
  fmtSize,
  getClient,
  inviteUrl,
  isPeriod,
  ledgerTotals,
  listDocs,
  listLedger,
  listReports,
  listTasks,
  monthLabel,
  recentMonths,
  stampMs,
  type Client,
  type Task,
} from '@/lib/clients';
import { countryName } from '@/lib/constants';
import { fmtDate, fmtDateTime, money, timeAgo, waLink } from '@/lib/format';
import {
  changeTaskStatus,
  addTask,
  createInvite,
  deleteDocument,
  deleteLedger,
  deleteReport,
  deleteTask,
  resetPassword,
  setClientStatus,
  updateTask,
} from '../actions';
import { AdminUploadForm, ClientForm, ConfirmButton, CopyField, EmailInviteButton, LedgerForm, ReportForm } from '../forms';

export const dynamic = 'force-dynamic';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'documents', label: 'Documents' },
  { id: 'accounts', label: 'Accounts' },
  { id: 'reports', label: 'Reports' },
  { id: 'access', label: 'Access' },
];

type SP = { tab?: string; edit?: string; month?: string; new?: string };

const countryLabel = (c: string | null) => (c === 'PK' ? 'Pakistan' : countryName(c));

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  if (!(await getSession('admin'))) return { title: 'Client' };
  const c = await getClient(Number((await params).id) || 0).catch(() => null);
  return { title: c ? c.business_name || c.name : 'Client' };
}

export default async function ClientPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SP>;
}) {
  await requireAdmin();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const client = await getClient(id);
  if (!client) notFound();
  const sp = await searchParams;
  const tab = TABS.some((t) => t.id === sp.tab) ? sp.tab! : 'overview';
  const st = CLIENT_STATUS[client.status] ?? { label: client.status, tone: 'grey' };

  return (
    <>
      <div className="client-head">
        <PageHead
          title={client.business_name || client.name}
          sub={
            <span className="meta">
              <span>{client.name}</span>
              <a href={`mailto:${client.email}`}>{client.email}</a>
              {client.phone ? (
                <a href={waLink(client.phone)} target="_blank" rel="noopener noreferrer">
                  {client.phone}
                </a>
              ) : null}
              <span>{countryLabel(client.country)}</span>
              <span>{client.currency}</span>
            </span>
          }
          actions={
            <>
              <Badge tone={st.tone}>{st.label}</Badge>
              {!client.has_password ? <Badge tone="amber">No login yet</Badge> : <Badge tone="green">Login active</Badge>}
              <Link className="btn btn-sm" href="/admin/clients">
                All clients
              </Link>
            </>
          }
        />
      </div>

      <div className="tabs">
        {TABS.map((t) => (
          <Link key={t.id} href={`/admin/clients/${id}?tab=${t.id}`} className={t.id === tab ? 'active' : ''}>
            {t.label}
          </Link>
        ))}
      </div>

      {tab === 'overview' ? <OverviewTab client={client} edit={sp.edit === '1'} /> : null}
      {tab === 'tasks' ? <TasksTab client={client} editId={Number(sp.edit) || 0} /> : null}
      {tab === 'documents' ? <DocumentsTab client={client} /> : null}
      {tab === 'accounts' ? <AccountsTab client={client} month={sp.month && isPeriod(sp.month) ? sp.month : currentMonth()} /> : null}
      {tab === 'reports' ? <ReportsTab client={client} /> : null}
      {tab === 'access' ? <AccessTab client={client} isNew={sp.new === '1'} /> : null}
    </>
  );
}

/* ---------------------------------------------------------------- overview */

async function OverviewTab({ client, edit }: { client: Client; edit: boolean }) {
  const month = currentMonth();
  const [stats, activity, totals] = await Promise.all([
    q<{ pending: number; overdue: number; done_month: number; docs: number; reports: number }>(
      `SELECT
         (SELECT count(*)::int FROM tasks WHERE client_id = $1 AND status <> 'done') AS pending,
         (SELECT count(*)::int FROM tasks WHERE client_id = $1 AND status <> 'done' AND due_date < CURRENT_DATE) AS overdue,
         (SELECT count(*)::int FROM tasks WHERE client_id = $1 AND status = 'done' AND done_at >= date_trunc('month', now())) AS done_month,
         (SELECT count(*)::int FROM documents WHERE client_id = $1) AS docs,
         (SELECT count(*)::int FROM reports WHERE client_id = $1) AS reports`,
      [client.id],
    ),
    q<{ kind: string; label: string; at: Date | string }>(
      `SELECT * FROM (
         SELECT 'Task done' AS kind, title AS label, done_at AS at FROM tasks WHERE client_id = $1 AND done_at IS NOT NULL
         UNION ALL
         SELECT 'Task added', title, created_at FROM tasks WHERE client_id = $1
         UNION ALL
         SELECT CASE uploaded_by WHEN 'client' THEN 'Client uploaded' ELSE 'You uploaded' END, filename, created_at
           FROM documents WHERE client_id = $1
         UNION ALL
         SELECT 'Report issued', period, created_at FROM reports WHERE client_id = $1
       ) a ORDER BY at DESC LIMIT 12`,
      [client.id],
    ),
    ledgerTotals(client.id, month),
  ]);
  const s = stats[0];

  return (
    <div className="stack">
      <div className="grid grid-4">
        <Stat
          label="Pending tasks"
          value={s?.pending ?? 0}
          sub={s?.overdue ? <span style={{ color: 'var(--red)' }}>{s.overdue} overdue</span> : 'None overdue'}
        />
        <Stat label="Done this month" value={s?.done_month ?? 0} />
        <Stat label="Documents" value={s?.docs ?? 0} sub={`${s?.reports ?? 0} reports issued`} />
        <Stat
          label={`Net, ${monthLabel(month)}`}
          value={money(totals.net, client.currency)}
          sub={`${money(totals.income, client.currency)} in · ${money(totals.expense, client.currency)} out`}
        />
      </div>

      <div className="split">
        <div className="card">
          <div className="row between">
            <h3>Details</h3>
            {edit ? (
              <Link className="btn btn-sm" href={`/admin/clients/${client.id}`}>
                Cancel
              </Link>
            ) : (
              <Link className="btn btn-sm" href={`/admin/clients/${client.id}?tab=overview&edit=1`}>
                Edit details
              </Link>
            )}
          </div>
          {edit ? (
            <ClientForm
              mode="edit"
              initial={{
                id: client.id,
                name: client.name,
                business_name: client.business_name,
                email: client.email,
                phone: client.phone,
                country: client.country,
                currency: client.currency,
                services: client.services,
                notes: client.notes,
              }}
            />
          ) : (
            <dl className="kv">
              <dt>Contact</dt>
              <dd>{client.name}</dd>
              <dt>Business</dt>
              <dd>{client.business_name || '—'}</dd>
              <dt>Email</dt>
              <dd>{client.email}</dd>
              <dt>Phone</dt>
              <dd>{client.phone || '—'}</dd>
              <dt>Country</dt>
              <dd>{countryLabel(client.country)}</dd>
              <dt>Currency</dt>
              <dd>{client.currency}</dd>
              <dt>Services agreed</dt>
              <dd>{client.services || '—'}</dd>
              <dt>Private notes</dt>
              <dd>{client.notes || '—'}</dd>
              <dt>Client since</dt>
              <dd>{fmtDate(client.created_at)}</dd>
              {client.lead_id ? (
                <>
                  <dt>Came from</dt>
                  <dd>
                    <Link href={`/admin/leads/${client.lead_id}`}>Lead #{client.lead_id}</Link>
                  </dd>
                </>
              ) : null}
            </dl>
          )}
        </div>
        <div className="card">
          <h3>Recent activity</h3>
          {activity.length ? (
            <div className="stack" style={{ fontSize: 14 }}>
              {activity.map((a, i) => (
                <div key={i}>
                  <div>
                    <strong>{a.kind}:</strong> {a.kind === 'Report issued' ? monthLabel(a.label) : a.label}
                  </div>
                  <div className="muted" style={{ fontSize: 12.5 }}>
                    {fmtDateTime(a.at)} · {timeAgo(a.at)}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <Empty>Nothing yet.</Empty>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- tasks */

function TaskFields({ t }: { t?: Task }) {
  return (
    <>
      <div className="form-row">
        <div className="field" style={{ gridColumn: 'span 2' }}>
          <label htmlFor={`t-title-${t?.id ?? 'new'}`}>Task</label>
          <input
            id={`t-title-${t?.id ?? 'new'}`}
            name="title"
            type="text"
            required
            maxLength={300}
            defaultValue={t?.title}
            placeholder="e.g. Renew trade licence"
          />
        </div>
        <div className="field">
          <label htmlFor={`t-due-${t?.id ?? 'new'}`}>Due date</label>
          <input id={`t-due-${t?.id ?? 'new'}`} name="due_date" type="date" defaultValue={t?.due_date ?? ''} />
        </div>
        <div className="field">
          <label htmlFor={`t-rep-${t?.id ?? 'new'}`}>Repeat</label>
          <select id={`t-rep-${t?.id ?? 'new'}`} name="repeat" defaultValue={t?.repeat ?? 'none'}>
            <option value="none">One-off</option>
            <option value="weekly">Every week</option>
            <option value="monthly">Every month</option>
          </select>
        </div>
      </div>
      <div className="field" style={{ marginTop: 12 }}>
        <label htmlFor={`t-det-${t?.id ?? 'new'}`}>Details (the client can see these)</label>
        <textarea
          id={`t-det-${t?.id ?? 'new'}`}
          name="details"
          defaultValue={t?.details ?? ''}
          style={{ minHeight: 70 }}
        />
      </div>
    </>
  );
}

function StatusButton({ t, to, label, primary }: { t: Task; to: string; label: string; primary?: boolean }) {
  return (
    <form action={changeTaskStatus} className="inline-form">
      <input type="hidden" name="client_id" value={t.client_id} />
      <input type="hidden" name="id" value={t.id} />
      <input type="hidden" name="status" value={to} />
      <button className={`btn btn-sm${primary ? ' btn-primary' : ''}`}>{label}</button>
    </form>
  );
}

async function TasksTab({ client, editId }: { client: Client; editId: number }) {
  const tasks = await listTasks(client.id);
  const editing = editId ? tasks.find((t) => t.id === editId) : undefined;
  const open = tasks.filter((t) => t.status !== 'done');
  const done = tasks.filter((t) => t.status === 'done').sort((a, b) => stampMs(b.done_at) - stampMs(a.done_at));

  const table = (list: Task[], isDone: boolean) => (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Task</th>
            <th>{isDone ? 'Done' : 'Due'}</th>
            <th>Repeat</th>
            <th>Status</th>
            <th className="right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {list.map((t) => (
            <tr key={t.id} className={t.overdue ? 'overdue' : ''}>
              <td>
                <div className="cell-title">{t.title}</div>
                {t.details ? <div className="cell-sub">{t.details}</div> : null}
              </td>
              <td className="nowrap">
                {isDone ? (
                  fmtDate(t.done_at)
                ) : t.overdue ? (
                  <Badge tone="red">Overdue · {fmtDay(t.due_date)}</Badge>
                ) : (
                  fmtDay(t.due_date)
                )}
              </td>
              <td className="nowrap muted">{REPEAT_LABEL[t.repeat] ?? t.repeat}</td>
              <td>
                <Badge tone={TASK_STATUS[t.status]?.tone}>{TASK_STATUS[t.status]?.label ?? t.status}</Badge>
              </td>
              <td className="right">
                <div className="row" style={{ justifyContent: 'flex-end', gap: 6 }}>
                  {t.status === 'pending' ? <StatusButton t={t} to="in_progress" label="Start" /> : null}
                  {t.status !== 'done' ? <StatusButton t={t} to="done" label="Mark done" primary /> : null}
                  {t.status === 'in_progress' ? <StatusButton t={t} to="pending" label="Back to pending" /> : null}
                  {t.status === 'done' ? <StatusButton t={t} to="pending" label="Reopen" /> : null}
                  <Link className="btn btn-sm" href={`/admin/clients/${client.id}?tab=tasks&edit=${t.id}`}>
                    Edit
                  </Link>
                  <form action={deleteTask} className="inline-form">
                    <input type="hidden" name="client_id" value={client.id} />
                    <input type="hidden" name="id" value={t.id} />
                    <ConfirmButton message={`Delete the task "${t.title}"?`}>Delete</ConfirmButton>
                  </form>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="stack">
      {editing ? (
        <div className="card" style={{ borderColor: 'var(--teal)' }}>
          <h3>Edit task</h3>
          <form action={updateTask}>
            <input type="hidden" name="client_id" value={client.id} />
            <input type="hidden" name="id" value={editing.id} />
            <TaskFields t={editing} />
            <div className="row">
              <button className="btn btn-primary">Save task</button>
              <Link className="btn" href={`/admin/clients/${client.id}?tab=tasks`}>
                Cancel
              </Link>
            </div>
          </form>
        </div>
      ) : (
        <div className="card">
          <h3>Add a task</h3>
          <form action={addTask}>
            <input type="hidden" name="client_id" value={client.id} />
            <TaskFields />
            <button className="btn btn-primary">Add task</button>
            <span className="hint" style={{ marginLeft: 10 }}>
              Repeating tasks create the next one automatically when marked done.
            </span>
          </form>
        </div>
      )}

      <section>
        <h2>Open ({open.length})</h2>
        {open.length ? table(open, false) : <p className="muted">No open tasks.</p>}
      </section>
      <section>
        <h2>Done ({done.length})</h2>
        {done.length ? table(done, true) : <p className="muted">Nothing completed yet.</p>}
      </section>
    </div>
  );
}

/* --------------------------------------------------------------- documents */

async function DocumentsTab({ client }: { client: Client }) {
  const docs = await listDocs(client.id);
  return (
    <div className="split">
      <div>
        {docs.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>File</th>
                  <th>From</th>
                  <th>Size</th>
                  <th>Added</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {docs.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <a href={`/api/documents/${d.id}`} className="cell-title" style={{ wordBreak: 'break-word' }}>
                        {d.filename}
                      </a>
                      {d.note ? <div className="cell-sub">{d.note}</div> : null}
                    </td>
                    <td>
                      <Badge tone={d.uploaded_by === 'client' ? 'violet' : 'blue'}>
                        {d.uploaded_by === 'client' ? 'Client' : 'You'}
                      </Badge>
                    </td>
                    <td className="nowrap">{fmtSize(d.size)}</td>
                    <td className="nowrap">{fmtDateTime(d.created_at)}</td>
                    <td className="right">
                      <form action={deleteDocument} className="inline-form">
                        <input type="hidden" name="client_id" value={client.id} />
                        <input type="hidden" name="id" value={d.id} />
                        <ConfirmButton message={`Delete "${d.filename}"? The client will no longer see it.`}>
                          Delete
                        </ConfirmButton>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="card">
            <Empty>No documents yet.</Empty>
          </div>
        )}
      </div>
      <div className="card">
        <h3>Upload for the client</h3>
        <AdminUploadForm clientId={client.id} />
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- accounts */

async function AccountsTab({ client, month }: { client: Client; month: string }) {
  const [entries, totals, cats] = await Promise.all([
    listLedger(client.id, month),
    ledgerTotals(client.id, month),
    q<{ category: string }>(
      `SELECT category FROM ledger WHERE client_id = $1 AND category IS NOT NULL AND category <> ''
       GROUP BY category ORDER BY count(*) DESC LIMIT 40`,
      [client.id],
    ),
  ]);
  const months = recentMonths(13);
  const [y, m] = month.split('-').map(Number);
  const prev = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
  const next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
  const isCurrent = month === currentMonth();
  const today = new Date().toISOString().slice(0, 10);
  const defaultDate = isCurrent ? today : `${month}-01`;
  const cur = client.currency;
  const base = `/admin/clients/${client.id}?tab=accounts`;

  return (
    <div className="stack">
      <div className="row between">
        <div className="row">
          <Link className="btn btn-sm" href={`${base}&month=${prev}`}>
            ← {monthLabel(prev)}
          </Link>
          <form method="get" className="row" style={{ gap: 6 }}>
            <input type="hidden" name="tab" value="accounts" />
            <select name="month" defaultValue={month} style={{ width: 'auto' }}>
              {(months.includes(month) ? months : [month, ...months]).map((mm) => (
                <option key={mm} value={mm}>
                  {monthLabel(mm)}
                </option>
              ))}
            </select>
            <button className="btn btn-sm">Show</button>
          </form>
          {!isCurrent ? (
            <Link className="btn btn-sm" href={`${base}&month=${next}`}>
              {monthLabel(next)} →
            </Link>
          ) : null}
        </div>
        <span className="muted">Amounts in {cur}</span>
      </div>

      <div className="grid grid-3">
        <Stat label={`Income, ${monthLabel(month)}`} value={money(totals.income, cur)} />
        <Stat label="Expenses" value={money(totals.expense, cur)} />
        <Stat
          label="Net"
          value={<span style={{ color: totals.net < 0 ? 'var(--red)' : undefined }}>{money(totals.net, cur)}</span>}
          sub={`${totals.count} entries`}
        />
      </div>

      <div className="card">
        <h3>Add an entry</h3>
        <LedgerForm clientId={client.id} defaultDate={defaultDate} categories={cats.map((c) => c.category)} />
      </div>

      {entries.length ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Category</th>
                <th>Description</th>
                <th className="right">Amount</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id}>
                  <td className="nowrap">{fmtDay(e.entry_date)}</td>
                  <td>
                    <Badge tone={e.kind === 'income' ? 'green' : 'amber'}>{e.kind === 'income' ? 'Income' : 'Expense'}</Badge>
                  </td>
                  <td>{e.category || '—'}</td>
                  <td>{e.description || '—'}</td>
                  <td className="right nowrap" style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {e.kind === 'expense' ? '−' : ''}
                    {money(e.amount, cur)}
                  </td>
                  <td className="right">
                    <form action={deleteLedger} className="inline-form">
                      <input type="hidden" name="client_id" value={client.id} />
                      <input type="hidden" name="id" value={e.id} />
                      <ConfirmButton message="Delete this entry?">Delete</ConfirmButton>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card">
          <Empty>No entries for {monthLabel(month)}.</Empty>
        </div>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------- reports */

async function ReportsTab({ client }: { client: Client }) {
  const reports = await listReports(client.id);
  const have = new Set(reports.map((r) => r.period));
  const months = recentMonths(13).map((m) => ({ value: m, label: monthLabel(m), exists: have.has(m) }));
  return (
    <div className="split">
      <div>
        {reports.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Month</th>
                  <th>Notes</th>
                  <th>Generated</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {reports.map((r) => (
                  <tr key={r.id}>
                    <td className="cell-title nowrap">{monthLabel(r.period)}</td>
                    <td className="cell-sub">{r.notes || '—'}</td>
                    <td className="nowrap">{fmtDateTime(r.created_at)}</td>
                    <td className="right">
                      <div className="row" style={{ justifyContent: 'flex-end', gap: 6 }}>
                        <a className="btn btn-sm" href={`/api/reports/${r.id}?view=1`} target="_blank" rel="noopener">
                          View
                        </a>
                        <a className="btn btn-sm" href={`/api/reports/${r.id}`}>
                          Download ({fmtSize(r.size)})
                        </a>
                        <form action={deleteReport} className="inline-form">
                          <input type="hidden" name="client_id" value={client.id} />
                          <input type="hidden" name="id" value={r.id} />
                          <ConfirmButton message={`Delete the ${monthLabel(r.period)} report?`}>Delete</ConfirmButton>
                        </form>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="card">
            <Empty>No reports yet. Generate the first one with the form.</Empty>
          </div>
        )}
      </div>
      <div className="card">
        <h3>Generate a monthly report</h3>
        <p className="muted" style={{ fontSize: 13.5 }}>
          Builds a PDF from this month&apos;s accounts and tasks. Generating the same month again replaces it.
        </p>
        <ReportForm clientId={client.id} months={months} />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ access */

async function AccessTab({ client, isNew }: { client: Client; isNew: boolean }) {
  const link = client.invite_valid && client.invite_token ? await inviteUrl(client.invite_token) : null;
  const whatsappText = link
    ? `Hi ${client.name.split(/\s+/)[0]}, your ClearDesk client area is ready. Open this link to set your password (valid for 7 days): ${link}`
    : '';
  return (
    <div className="stack">
      {isNew ? (
        <Notice>
          Client created. Next step: create an invite link and send it, so they can set a password and see their area.
        </Notice>
      ) : null}

      <div className="split">
        <div className="card">
          <h3>Client login</h3>
          <p>
            {client.has_password ? (
              <>
                <Badge tone="green">Password set</Badge> The client can sign in at <code>/portal/login</code> with{' '}
                <strong>{client.email}</strong>.
              </>
            ) : (
              <>
                <Badge tone="amber">No password yet</Badge> The client needs an invite link to set one.
              </>
            )}
          </p>

          {link ? (
            <>
              <label>Invite link (expires {fmtDateTime(client.invite_expires)})</label>
              <CopyField value={link} />
              <div className="row" style={{ marginTop: 12 }}>
                <EmailInviteButton clientId={client.id} />
                {client.phone ? (
                  <a
                    className="btn"
                    href={waLink(client.phone, whatsappText)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Send on WhatsApp
                  </a>
                ) : null}
                <form action={createInvite} className="inline-form">
                  <input type="hidden" name="client_id" value={client.id} />
                  <button className="btn">Make a new link</button>
                </form>
              </div>
            </>
          ) : (
            <div className="row">
              <form action={createInvite} className="inline-form">
                <input type="hidden" name="client_id" value={client.id} />
                <button className="btn btn-primary">Create invite link</button>
              </form>
              <EmailInviteButton clientId={client.id} />
            </div>
          )}
          <p className="hint" style={{ marginTop: 12 }}>
            Invite links work once and expire after 7 days. “Email the invite” creates a link if needed and sends it from
            your Gmail.
          </p>

          {client.has_password ? (
            <>
              <hr />
              <h3>Reset password</h3>
              <p className="muted" style={{ fontSize: 14 }}>
                Use this if the client forgot their password: it removes the current one and creates a new invite
                link for them to choose a new password.
              </p>
              <form action={resetPassword}>
                <input type="hidden" name="client_id" value={client.id} />
                <ConfirmButton
                  className="btn btn-danger"
                  message="Remove this client's password and create a new invite link?"
                >
                  Reset password
                </ConfirmButton>
              </form>
            </>
          ) : null}
        </div>

        <div className="card">
          <h3>Status</h3>
          <form action={setClientStatus}>
            <input type="hidden" name="client_id" value={client.id} />
            <div className="field">
              <select name="status" defaultValue={client.status}>
                <option value="active">Active</option>
                <option value="paused">Paused (can still sign in)</option>
                <option value="archived">Archived (cannot sign in)</option>
              </select>
            </div>
            <button className="btn">Save status</button>
          </form>
          <p className="hint" style={{ marginTop: 12 }}>
            Archived clients are hidden from the main list and lose access to their client area. Their records are kept.
          </p>
        </div>
      </div>
    </div>
  );
}
