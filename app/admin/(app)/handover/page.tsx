import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { q } from '@/lib/db';
import { categoryLabel, countryName } from '@/lib/constants';
import { fmtDate, fmtDateTime, timeAgo, waLink } from '@/lib/format';
import { getSettings } from '@/lib/settings';
import { Empty, PageHead, ReplyBadge, StageBadge } from '@/components/ui';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { AdminExtraStyles } from '@/components/admin/styles';
import { excerpt, waGreeting } from '@/components/admin/helpers';
import { changeStage } from '../leads/actions';

export const dynamic = 'force-dynamic';

type ReadyLead = {
  id: number;
  name: string;
  contact_name: string | null;
  city: string | null;
  country: string | null;
  category: string | null;
  email: string | null;
  phone: string | null;
  reply_category: string | null;
  handover_summary: string | null;
  handed_over_at: string | null;
  client_id: number | null;
  last_in_body: string | null;
  last_in_summary: string | null;
  last_in_at: string | null;
};

type ClosedLead = {
  id: number;
  name: string;
  country: string | null;
  stage: string;
  lost_reason: string | null;
  client_id: number | null;
  closed_at: string | null;
};

export default async function HandoverPage() {
  await requireAdmin();
  const [ready, closed, settings] = await Promise.all([
    q<ReadyLead>(
      `SELECT l.id, l.name, l.contact_name, l.city, l.country, l.category, l.email, l.phone, l.reply_category,
              l.handover_summary, l.handed_over_at, l.client_id,
              m.body AS last_in_body, m.ai_summary AS last_in_summary, m.created_at AS last_in_at
       FROM leads l
       LEFT JOIN LATERAL (
         SELECT body, ai_summary, created_at FROM messages
         WHERE lead_id = l.id AND direction = 'in'
         ORDER BY created_at DESC, id DESC LIMIT 1
       ) m ON true
       WHERE l.stage = 'ready'
       ORDER BY l.handed_over_at DESC NULLS LAST, l.updated_at DESC`,
    ),
    q<ClosedLead>(
      `SELECT id, name, country, stage, lost_reason, client_id,
              CASE WHEN stage = 'won' THEN won_at ELSE lost_at END AS closed_at
       FROM leads WHERE stage IN ('won', 'lost')
       ORDER BY COALESCE(CASE WHEN stage = 'won' THEN won_at ELSE lost_at END, updated_at) DESC
       LIMIT 30`,
    ),
    getSettings(),
  ]);

  return (
    <>
      <AdminExtraStyles />
      <PageHead
        title="Ready for you"
        sub="These businesses are interested. The AI has stopped answering them — they are yours to close."
      />

      {ready.length === 0 ? (
        <div className="card">
          <Empty>
            Nobody is waiting for you right now. Warm replies land here automatically.
            <br />
            <Link href="/admin/inbox">See all replies</Link>
          </Empty>
        </div>
      ) : (
        <div className="grid grid-2">
          {ready.map((l) => (
            <div key={l.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="row between" style={{ alignItems: 'flex-start' }}>
                <div>
                  <h3 style={{ margin: 0 }}>
                    <Link href={`/admin/leads/${l.id}`}>{l.name}</Link>
                  </h3>
                  <div className="muted" style={{ fontSize: 13 }}>
                    {[l.city, countryName(l.country)].filter(Boolean).join(', ')} · {categoryLabel(l.category)}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  {l.reply_category ? <ReplyBadge category={l.reply_category} /> : null}
                  <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                    {l.handed_over_at ? `Handed over ${timeAgo(l.handed_over_at)}` : ''}
                  </div>
                </div>
              </div>

              {l.handover_summary ? (
                <div className="notice" style={{ whiteSpace: 'pre-wrap', fontSize: 13.5 }}>
                  {l.handover_summary}
                </div>
              ) : null}

              {l.last_in_body || l.last_in_summary ? (
                <div style={{ fontSize: 13.5 }}>
                  <div className="muted" style={{ fontSize: 12 }}>
                    Their last message · {fmtDateTime(l.last_in_at)}
                  </div>
                  <div style={{ borderLeft: '3px solid var(--violet)', paddingLeft: 10, marginTop: 4 }}>
                    “{excerpt(l.last_in_body || l.last_in_summary, 260)}”
                  </div>
                </div>
              ) : null}

              <div style={{ fontSize: 13.5 }}>
                {l.contact_name ? <div>{l.contact_name}</div> : null}
                {l.email ? <a href={`mailto:${l.email}`}>{l.email}</a> : null}
                {l.phone ? <div>{l.phone}</div> : null}
              </div>

              <div className="row" style={{ gap: 8, marginTop: 'auto' }}>
                <Link href={`/admin/leads/${l.id}`} className="btn btn-sm btn-dark">
                  Open conversation
                </Link>
                {l.phone ? (
                  <a
                    className="btn btn-sm"
                    href={waLink(l.phone, waGreeting(l, settings.sender_name, settings.business_name))}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ borderColor: '#25d366', color: '#128c4a' }}
                  >
                    WhatsApp
                  </a>
                ) : null}
                {l.client_id ? (
                  <Link href={`/admin/clients/${l.client_id}`} className="btn btn-sm">
                    Client record
                  </Link>
                ) : (
                  <Link href={`/admin/clients/new?lead=${l.id}`} className="btn btn-sm btn-primary">
                    Convert to client
                  </Link>
                )}
              </div>

              <div className="row" style={{ gap: 8, alignItems: 'flex-start', borderTop: '1px solid var(--line)', paddingTop: 10 }}>
                <ActionForm action={changeStage.bind(null, l.id)}>
                  <input type="hidden" name="stage" value="won" />
                  <SubmitButton className="btn btn-sm" pendingText="Saving…" style={{ color: 'var(--green)' }}>
                    ✓ Mark won
                  </SubmitButton>
                </ActionForm>
                <ActionForm action={changeStage.bind(null, l.id)} style={{ flex: 1 }}>
                  <input type="hidden" name="stage" value="lost" />
                  <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                    <input
                      type="text"
                      name="reason"
                      placeholder="Why lost? (optional)"
                      aria-label="Reason lost"
                      style={{ padding: '5px 9px', fontSize: 13 }}
                    />
                    <SubmitButton className="btn btn-sm btn-danger" pendingText="Saving…">
                      Mark lost
                    </SubmitButton>
                  </div>
                </ActionForm>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="card" style={{ marginTop: 20 }}>
        <details className="fold" open={ready.length === 0 && closed.length > 0}>
          <summary>Recently won and lost ({closed.length})</summary>
          {closed.length === 0 ? (
            <p className="muted" style={{ margin: '10px 0 0' }}>
              Nothing closed yet.
            </p>
          ) : (
            <ul className="list-plain" style={{ marginTop: 12 }}>
              {closed.map((c) => (
                <li key={c.id} className="row between">
                  <span className="row" style={{ gap: 8 }}>
                    <StageBadge stage={c.stage} />
                    <Link href={`/admin/leads/${c.id}`}>{c.name}</Link>
                    <span className="muted" style={{ fontSize: 13 }}>
                      {countryName(c.country)}
                    </span>
                  </span>
                  <span className="row" style={{ gap: 10, fontSize: 13 }}>
                    {c.stage === 'lost' && c.lost_reason ? <span className="muted">{c.lost_reason}</span> : null}
                    {c.stage === 'won' ? (
                      c.client_id ? (
                        <Link href={`/admin/clients/${c.client_id}`}>Client record</Link>
                      ) : (
                        <Link href={`/admin/clients/new?lead=${c.id}`}>Convert to client</Link>
                      )
                    ) : null}
                    <span className="muted">{fmtDate(c.closed_at)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </details>
      </div>
    </>
  );
}
