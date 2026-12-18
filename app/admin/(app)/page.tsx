import Link from 'next/link';
import type { ReactNode } from 'react';
import { requireAdmin } from '@/lib/auth';
import { q, q1 } from '@/lib/db';
import { REPLY_CATEGORIES, SOURCES, categoryLabel, countryName } from '@/lib/constants';
import { fmtDateTime, pct, timeAgo } from '@/lib/format';
import { getSettings, num } from '@/lib/settings';
import { Empty, Notice, PageHead, ReplyBadge, Stat } from '@/components/ui';
import { AdminExtraStyles } from '@/components/admin/styles';
import { excerpt, plural } from '@/components/admin/helpers';

export const dynamic = 'force-dynamic';

/** Per-lead flags used by the totals, the funnel and the performance tables. */
const LEAD_FLAGS = `
  SELECT l.*,
    EXISTS (SELECT 1 FROM messages m WHERE m.lead_id = l.id AND m.kind = 'first' AND m.status = 'sent') AS f_contacted,
    EXISTS (SELECT 1 FROM messages m WHERE m.lead_id = l.id AND m.direction = 'in') AS f_replied,
    COALESCE(l.reply_category IN ('interested','price') OR l.stage IN ('ready','won'), false) AS f_interested
  FROM leads l`;

type Totals = {
  found: number;
  found_week: number;
  contacted: number;
  replied: number;
  replied_contacted: number;
  interested: number;
  handed: number;
  ready: number;
  won: number;
  followups_due: number;
};
type MsgTotals = { sent_first: number; sent_total: number; sent_24h: number; approvals: number };
type PerfRow = {
  dim: 'country' | 'category' | 'source';
  key: string | null;
  found: number;
  contacted: number;
  replied: number;
  replied_contacted: number;
  interested: number;
};
type ReadyRow = { id: number; name: string; country: string | null; handover_summary: string | null; handed_over_at: string | null };
type ReplyRow = {
  id: number;
  lead_id: number;
  lead_name: string;
  category: string | null;
  ai_summary: string | null;
  body: string | null;
  subject: string | null;
  created_at: string;
};

export default async function Overview() {
  await requireAdmin();

  const [totals, msgs, breakdown, perf, ready, replies, lastRun, settings] = await Promise.all([
    q1<Totals>(`
      WITH f AS (${LEAD_FLAGS})
      SELECT
        count(*)::int AS found,
        count(*) FILTER (WHERE created_at > now() - interval '7 days')::int AS found_week,
        count(*) FILTER (WHERE f_contacted)::int AS contacted,
        count(*) FILTER (WHERE f_replied)::int AS replied,
        count(*) FILTER (WHERE f_contacted AND f_replied)::int AS replied_contacted,
        count(*) FILTER (WHERE f_interested)::int AS interested,
        count(*) FILTER (WHERE handed_over_at IS NOT NULL)::int AS handed,
        count(*) FILTER (WHERE stage = 'ready')::int AS ready,
        count(*) FILTER (WHERE stage = 'won')::int AS won,
        count(*) FILTER (WHERE stage = 'contacted' AND next_followup_at <= now())::int AS followups_due
      FROM f`),
    q1<MsgTotals>(`
      SELECT
        count(*) FILTER (WHERE kind = 'first' AND status = 'sent')::int AS sent_first,
        count(*) FILTER (WHERE direction = 'out' AND status = 'sent')::int AS sent_total,
        count(*) FILTER (WHERE kind IN ('first','followup') AND status = 'sent'
                         AND sent_at > now() - interval '24 hours')::int AS sent_24h,
        count(*) FILTER (WHERE status = 'pending_approval')::int AS approvals
      FROM messages`),
    q<{ reply_category: string; n: number }>(`
      SELECT reply_category, count(*)::int AS n FROM leads
      WHERE reply_category IS NOT NULL GROUP BY reply_category ORDER BY n DESC`),
    q<PerfRow>(`
      WITH f AS (${LEAD_FLAGS})
      SELECT
        CASE WHEN GROUPING(country) = 0 THEN 'country' WHEN GROUPING(category) = 0 THEN 'category' ELSE 'source' END AS dim,
        CASE WHEN GROUPING(country) = 0 THEN country WHEN GROUPING(category) = 0 THEN category ELSE source END AS key,
        count(*)::int AS found,
        count(*) FILTER (WHERE f_contacted)::int AS contacted,
        count(*) FILTER (WHERE f_replied)::int AS replied,
        count(*) FILTER (WHERE f_contacted AND f_replied)::int AS replied_contacted,
        count(*) FILTER (WHERE f_interested)::int AS interested
      FROM f
      GROUP BY GROUPING SETS ((country), (category), (source))
      ORDER BY found DESC`),
    q<ReadyRow>(`
      SELECT id, name, country, handover_summary, handed_over_at FROM leads
      WHERE stage = 'ready' ORDER BY handed_over_at DESC NULLS LAST, updated_at DESC LIMIT 5`),
    q<ReplyRow>(`
      SELECT m.id, m.lead_id, l.name AS lead_name, m.category, m.ai_summary, m.body, m.subject, m.created_at
      FROM messages m JOIN leads l ON l.id = m.lead_id
      WHERE m.direction = 'in' ORDER BY m.created_at DESC, m.id DESC LIMIT 8`),
    q1<{ job: string; finished_at: string | null; started_at: string; error: string | null }>(`
      SELECT job, finished_at, started_at, error FROM job_runs
      ORDER BY finished_at DESC NULLS LAST, started_at DESC LIMIT 1`),
    getSettings(),
  ]);

  const t: Totals = totals ?? {
    found: 0, found_week: 0, contacted: 0, replied: 0, replied_contacted: 0,
    interested: 0, handed: 0, ready: 0, won: 0, followups_due: 0,
  };
  const m: MsgTotals = msgs ?? { sent_first: 0, sent_total: 0, sent_24h: 0, approvals: 0 };
  const cap = num(settings.daily_send_cap, 25);

  const setup = [
    {
      done: !!settings.gmail_app_password,
      title: 'Save your Gmail app password',
      text: 'Lets the app send emails and read replies from your Gmail.',
      href: '/admin/settings',
      cta: 'Settings',
    },
    {
      done: !!settings.anthropic_api_key,
      title: 'Save your Claude API key',
      text: 'Lets the AI write emails, sort replies and answer simple questions.',
      href: '/admin/settings',
      cta: 'Settings',
    },
    {
      done: !!settings.business_address.trim(),
      title: 'Add your postal address',
      text: 'US law (CAN-SPAM) needs a postal address in every cold email.',
      href: '/admin/settings',
      cta: 'Settings',
    },
    {
      done: t.found > 0,
      title: 'Find your first leads',
      text: 'Search a country, city and client type to fill your list.',
      href: '/admin/search',
      cta: 'Find leads',
    },
  ];
  const setupLeft = setup.filter((s) => !s.done).length;

  const funnel = [
    { label: 'Found', n: t.found },
    { label: 'Contacted', n: t.contacted },
    { label: 'Replied', n: t.replied },
    { label: 'Interested', n: t.interested },
    { label: 'Handed to you', n: t.handed },
    { label: 'Won', n: t.won },
  ];

  const perfBy = (dim: PerfRow['dim']) => perf.filter((r) => r.dim === dim);
  const runAge = lastRun?.finished_at ? (Date.now() - new Date(lastRun.finished_at).getTime()) / 3600_000 : null;

  return (
    <>
      <AdminExtraStyles />
      <PageHead
        title="Overview"
        sub="How your outreach is doing, at a glance."
        actions={
          <>
            <Link href="/admin/search" className="btn">
              Find leads
            </Link>
            <Link href="/admin/approvals" className="btn btn-primary">
              Approvals{m.approvals ? ` (${m.approvals})` : ''}
            </Link>
          </>
        }
      />

      <div className="stack">
        {setupLeft > 0 ? (
          <div className="card" style={{ borderLeft: '4px solid var(--teal)' }}>
            <div className="row between" style={{ marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>Get set up</h3>
              <span className="muted" style={{ fontSize: 13 }}>
                {setup.length - setupLeft} of {setup.length} done
              </span>
            </div>
            <ul className="checklist">
              {setup.map((s) => (
                <li key={s.title}>
                  <span className={`tick ${s.done ? 'done' : ''}`}>{s.done ? '✓' : ''}</span>
                  <div>
                    <div style={{ fontWeight: 600, color: s.done ? 'var(--muted)' : 'var(--navy)' }}>
                      {s.done ? <s style={{ textDecorationColor: 'var(--muted)' }}>{s.title}</s> : s.title}
                    </div>
                    <div className="hint" style={{ marginTop: 0 }}>
                      {s.text}
                    </div>
                  </div>
                  {s.done ? null : (
                    <Link href={s.href} className="btn btn-sm">
                      {s.cta} →
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {t.ready > 0 ? (
          <Notice>
            <strong>{plural(t.ready, 'business is', 'businesses are')} ready for you.</strong>{' '}
            <Link href="/admin/handover">Open “Ready for you” →</Link>
          </Notice>
        ) : null}

        <div className="grid grid-3">
          <Stat label="Leads found" value={t.found} sub={`+${t.found_week} this week`} />
          <Stat label="First emails sent" value={m.sent_first} sub={`${m.sent_total} emails sent in total`} />
          <Stat
            label="Replies"
            value={t.replied}
            sub={`Reply rate ${pct(t.replied_contacted, t.contacted)} of contacted`}
          />
          <Stat label="Interested" value={t.interested} sub="Interested, asked for price, or further" />
          <Stat
            label="Ready for you"
            value={
              t.ready ? (
                <Link href="/admin/handover" style={{ color: 'inherit' }}>
                  {t.ready}
                </Link>
              ) : (
                0
              )
            }
            sub="Waiting for you to take over"
          />
          <Stat label="Clients won" value={t.won} sub={`${pct(t.won, t.handed)} of handed-over leads`} />
        </div>

        <div className="grid grid-2" style={{ alignItems: 'start' }}>
          <div className="card">
            <h3>Funnel</h3>
            {t.found === 0 ? (
              <Empty>No leads yet.</Empty>
            ) : (
              <div className="funnel">
                {funnel.map((f) => (
                  <div className="bar" key={f.label}>
                    <span>{f.label}</span>
                    <div className="track">
                      <div className="fill" style={{ width: `${t.found ? (f.n / t.found) * 100 : 0}%` }} />
                    </div>
                    <span className="num">
                      <strong>{f.n}</strong>{' '}
                      <span className="muted" style={{ fontSize: 12 }}>
                        {pct(f.n, t.found)}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            )}
            <p className="hint" style={{ marginTop: 12, marginBottom: 0 }}>
              Contacted = first email sent. Replied = wrote back at least once. Percentages are of all leads found.
            </p>
          </div>

          <div className="card">
            <h3>Today</h3>
            <ul className="list-plain">
              <li>
                <div className="row between">
                  <span>Emails sent in the last 24 hours</span>
                  <strong>
                    {m.sent_24h} / {cap}
                  </strong>
                </div>
                <div className="mini-track">
                  <div
                    style={{
                      width: `${cap ? Math.min(100, (m.sent_24h / cap) * 100) : 0}%`,
                      background: cap && m.sent_24h >= cap ? 'var(--amber)' : undefined,
                    }}
                  />
                </div>
                <div className="hint">First emails and follow-ups, against your daily limit.</div>
              </li>
              <li className="row between">
                <span>Emails waiting for your approval</span>
                {m.approvals ? (
                  <Link href="/admin/approvals" style={{ fontWeight: 700 }}>
                    {m.approvals} →
                  </Link>
                ) : (
                  <strong>0</strong>
                )}
              </li>
              <li className="row between">
                <span>Follow-ups due now</span>
                <strong>{t.followups_due}</strong>
              </li>
              <li>
                <div className="row between">
                  <span>Last automatic run</span>
                  <strong>{lastRun?.finished_at ? timeAgo(lastRun.finished_at) : 'Never'}</strong>
                </div>
                {lastRun?.finished_at ? (
                  <div className="hint">
                    {lastRun.job} · {fmtDateTime(lastRun.finished_at)}
                  </div>
                ) : null}
                {lastRun?.error ? (
                  <div className="notice error" style={{ marginTop: 6, fontSize: 13 }}>
                    Last run had a problem: {excerpt(lastRun.error, 200)}
                  </div>
                ) : runAge !== null && runAge > 26 ? (
                  <div className="notice warn" style={{ marginTop: 6, fontSize: 13 }}>
                    No automatic run for {Math.floor(runAge)} hours. Check the scheduled job.
                  </div>
                ) : null}
                <div className="hint">
                  <Link href="/admin/activity">Activity log →</Link>
                </div>
              </li>
            </ul>
          </div>
        </div>

        <div className="grid grid-2" style={{ alignItems: 'start' }}>
          <div className="card">
            <div className="row between" style={{ marginBottom: 10 }}>
              <h3 style={{ margin: 0 }}>Ready for you</h3>
              <Link href="/admin/handover" style={{ fontSize: 13 }}>
                See all →
              </Link>
            </div>
            {ready.length === 0 ? (
              <Empty>Nobody is waiting for you right now.</Empty>
            ) : (
              <ul className="list-plain">
                {ready.map((r) => (
                  <li key={r.id}>
                    <div className="row between">
                      <Link href={`/admin/leads/${r.id}`} style={{ fontWeight: 600 }}>
                        {r.name}
                      </Link>
                      <span className="muted" style={{ fontSize: 12 }}>
                        {countryName(r.country)} · {timeAgo(r.handed_over_at)}
                      </span>
                    </div>
                    {r.handover_summary ? (
                      <div className="muted" style={{ fontSize: 13 }}>
                        {excerpt(r.handover_summary, 150)}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="card">
            <div className="row between" style={{ marginBottom: 10 }}>
              <h3 style={{ margin: 0 }}>Latest replies</h3>
              <Link href="/admin/inbox" style={{ fontSize: 13 }}>
                See all →
              </Link>
            </div>
            {replies.length === 0 ? (
              <Empty>No replies yet.</Empty>
            ) : (
              <ul className="list-plain">
                {replies.map((r) => (
                  <li key={r.id}>
                    <div className="row between">
                      <span className="row" style={{ gap: 8 }}>
                        <Link href={`/admin/leads/${r.lead_id}`} style={{ fontWeight: 600 }}>
                          {r.lead_name}
                        </Link>
                        <ReplyBadge category={r.category} />
                      </span>
                      <span className="muted" style={{ fontSize: 12 }}>
                        {timeAgo(r.created_at)}
                      </span>
                    </div>
                    <div className="muted" style={{ fontSize: 13 }}>
                      {excerpt(r.ai_summary || r.body || r.subject, 140)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="grid grid-2" style={{ alignItems: 'start' }}>
          <div className="card">
            <h3>What people replied</h3>
            {breakdown.length === 0 ? (
              <Empty>No replies sorted yet.</Empty>
            ) : (
              <ReplyBreakdown rows={breakdown} />
            )}
          </div>
          <PerfCard title="By source" rows={perfBy('source')} name={(k) => (k ? SOURCES[k] ?? k : 'Unknown')} />
        </div>

        <PerfCard title="By country" rows={perfBy('country')} name={(k) => countryName(k)} />
        <PerfCard title="By client type" rows={perfBy('category')} name={(k) => categoryLabel(k)} />
      </div>
    </>
  );
}

function ReplyBreakdown({ rows }: { rows: { reply_category: string; n: number }[] }) {
  const total = rows.reduce((a, r) => a + r.n, 0);
  const max = Math.max(...rows.map((r) => r.n), 1);
  const order = new Map<string, number>(REPLY_CATEGORIES.map((c, i) => [c.id, i]));
  const sorted = [...rows].sort((a, b) => (order.get(a.reply_category) ?? 99) - (order.get(b.reply_category) ?? 99));
  return (
    <div className="funnel">
      {sorted.map((r) => (
        <div className="bar" key={r.reply_category}>
          <span>
            <ReplyBadge category={r.reply_category} />
          </span>
          <div className="track">
            <div className="fill" style={{ width: `${(r.n / max) * 100}%`, opacity: 0.85 }} />
          </div>
          <span className="num">
            <strong>{r.n}</strong>{' '}
            <span className="muted" style={{ fontSize: 12 }}>
              {pct(r.n, total)}
            </span>
          </span>
        </div>
      ))}
    </div>
  );
}

function PerfCard({ title, rows, name }: { title: string; rows: PerfRow[]; name: (k: string | null) => ReactNode }) {
  return (
    <div className="card">
      <h3>Performance {title.toLowerCase()}</h3>
      {rows.length === 0 ? (
        <Empty>No data yet.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{title.replace(/^By /, '')}</th>
                <th style={{ textAlign: 'right' }}>Found</th>
                <th style={{ textAlign: 'right' }}>Contacted</th>
                <th style={{ textAlign: 'right' }}>Replied</th>
                <th style={{ textAlign: 'right' }}>Reply rate</th>
                <th style={{ textAlign: 'right' }}>Interested</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key ?? '—'}>
                  <td>{name(r.key)}</td>
                  <td style={{ textAlign: 'right' }}>{r.found}</td>
                  <td style={{ textAlign: 'right' }}>{r.contacted}</td>
                  <td style={{ textAlign: 'right' }}>{r.replied}</td>
                  <td style={{ textAlign: 'right' }}>{pct(r.replied_contacted, r.contacted)}</td>
                  <td style={{ textAlign: 'right', fontWeight: r.interested ? 700 : 400 }}>{r.interested}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
