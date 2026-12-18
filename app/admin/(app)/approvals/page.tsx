import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { countryName } from '@/lib/constants';
import { q } from '@/lib/db';
import { fmtDateTime } from '@/lib/format';
import { mailConfigured } from '@/lib/mail';
import { sentLast24h } from '@/lib/outreach/send';
import { getSettings, num } from '@/lib/settings';
import { Badge, Empty, Notice, PageHead, ReplyBadge, Stat } from '@/components/ui';
import SubmitButton from '../search/SubmitButton';
import { approveAction, approveAllAction, approveSendAction, discardAction } from './actions';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Row = {
  id: number;
  lead_id: number;
  kind: string;
  subject: string | null;
  body: string | null;
  created_at: string;
  to_addr: string | null;
  name: string;
  city: string | null;
  country: string | null;
  score: number;
  their_text: string | null;
  their_category: string | null;
};

const KIND_LABEL: Record<string, { label: string; tone: string }> = {
  first: { label: 'First email', tone: 'blue' },
  followup: { label: 'Follow-up', tone: 'violet' },
  ai_reply: { label: 'Reply to them', tone: 'green' },
  manual: { label: 'Manual', tone: 'grey' },
};

export default async function ApprovalsPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAdmin();
  const { ok, err } = await searchParams;
  const [s, sent, rows] = await Promise.all([
    getSettings(),
    sentLast24h(),
    q<Row>(`
      SELECT m.id, m.lead_id, m.kind, m.subject, m.body, m.created_at, m.to_addr,
             l.name, l.city, l.country, l.score,
             inb.body AS their_text, inb.category AS their_category
      FROM messages m
      JOIN leads l ON l.id = m.lead_id
      LEFT JOIN LATERAL (
        SELECT body, category FROM messages i
        WHERE i.lead_id = m.lead_id AND i.direction = 'in' AND m.kind = 'ai_reply'
        ORDER BY i.created_at DESC LIMIT 1
      ) inb ON true
      WHERE m.status = 'pending_approval'
      ORDER BY CASE m.kind WHEN 'ai_reply' THEN 0 WHEN 'followup' THEN 1 ELSE 2 END, m.created_at
      LIMIT 100`),
  ]);
  const cap = num(s.daily_send_cap, 25);

  return (
    <div className="stack">
      <PageHead
        title="Approvals"
        sub="Emails written by ClearDesk wait here until you approve them. Edit anything before approving."
        actions={
          rows.length ? (
            <form action={approveAllAction}>
              <input type="hidden" name="ids" value={rows.map((r) => r.id).join(',')} />
              <SubmitButton
                pendingText="Approving…"
                confirm={`Approve all ${rows.length} emails as written (without your edits on this page)?`}
              >
                Approve all shown ({rows.length})
              </SubmitButton>
            </form>
          ) : null
        }
      />
      {ok ? <Notice>{ok}</Notice> : null}
      {err ? <Notice kind="error">{err}</Notice> : null}
      {!mailConfigured(s) ? (
        <Notice kind="warn">
          Gmail is not connected yet, so nothing can be sent. Add your Gmail app password in{' '}
          <Link href="/admin/settings">Settings</Link>.
        </Notice>
      ) : null}

      <div className="grid grid-3">
        <Stat label="Waiting for approval" value={rows.length} />
        <Stat label="Sent in the last 24 h" value={`${sent} / ${cap}`} sub="First emails and follow-ups (daily limit)" />
        <Stat
          label="When they go out"
          value="8:00–18:00"
          sub="Mon–Fri in the recipient's country; replies go out at once"
        />
      </div>

      <p className="muted">
        Your signature{s.business_address ? ', address' : ''} and an unsubscribe line are added automatically when an
        email is sent — you don&rsquo;t need to type them.
      </p>

      {rows.length === 0 ? (
        <div className="card">
          <Empty>Nothing waiting. New drafts appear here after each cycle or when you write one from a lead page.</Empty>
        </div>
      ) : (
        rows.map((r) => {
          const kind = KIND_LABEL[r.kind] ?? { label: r.kind, tone: 'grey' };
          return (
            <form key={r.id} className="card" action={approveAction}>
              <input type="hidden" name="id" value={r.id} />
              <div className="row between" style={{ marginBottom: 10 }}>
                <div className="row">
                  <Badge tone={kind.tone}>{kind.label}</Badge>
                  <strong>
                    <Link href={`/admin/leads/${r.lead_id}`}>{r.name}</Link>
                  </strong>
                  <span className="muted">
                    {[r.city, countryName(r.country)].filter(Boolean).join(', ')} · score {r.score} · to {r.to_addr}
                  </span>
                </div>
                <span className="muted">{fmtDateTime(r.created_at)}</span>
              </div>
              {r.their_text ? (
                <div className="mail in" style={{ marginBottom: 12 }}>
                  <div className="meta">
                    Their message <ReplyBadge category={r.their_category} />
                  </div>
                  <div className="body">{r.their_text.slice(0, 1200)}</div>
                </div>
              ) : null}
              <div className="field">
                <label htmlFor={`s${r.id}`}>Subject</label>
                <input id={`s${r.id}`} name="subject" type="text" defaultValue={r.subject ?? ''} />
              </div>
              <div className="field">
                <label htmlFor={`b${r.id}`}>Message</label>
                <textarea id={`b${r.id}`} name="body" rows={11} defaultValue={r.body ?? ''} />
              </div>
              <div className="row">
                <SubmitButton pendingText="Working…">Approve</SubmitButton>
                <SubmitButton className="btn" formAction={approveSendAction} pendingText="Approve & send now">
                  Approve &amp; send now
                </SubmitButton>
                <SubmitButton className="btn btn-danger" formAction={discardAction} pendingText="Discard">
                  Discard
                </SubmitButton>
              </div>
            </form>
          );
        })
      )}
    </div>
  );
}
