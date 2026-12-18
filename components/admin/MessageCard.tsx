import type { Message } from '@/lib/leads';
import { fmtDateTime } from '@/lib/format';
import { Badge, ReplyBadge } from '@/components/ui';
import { ActionForm, SubmitButton } from './ActionForm';
import type { FormAction } from './types';

const KIND: Record<string, string> = {
  first: 'First email',
  followup: 'Follow-up',
  ai_reply: 'AI reply',
  manual: 'Your email',
  inbound: 'Their reply',
};

const STATUS: Record<string, { label: string; tone: string }> = {
  pending_approval: { label: 'Waiting for approval', tone: 'amber' },
  approved: { label: 'Approved · not sent yet', tone: 'blue' },
  sent: { label: 'Sent', tone: 'green' },
  failed: { label: 'Failed', tone: 'red' },
  received: { label: 'Received', tone: 'violet' },
  discarded: { label: 'Discarded', tone: 'grey' },
};

/** One email in a lead's conversation. Pending emails are editable; approved ones can be sent now. */
export function MessageCard({ m, action }: { m: Message; action: FormAction }) {
  const st = STATUS[m.status] ?? { label: m.status, tone: 'grey' };
  const inbound = m.direction === 'in';
  return (
    <div className={`mail ${inbound ? 'in' : 'out'}`} style={m.status === 'discarded' ? { opacity: 0.55 } : undefined}>
      <div className="meta">
        <strong style={{ color: 'var(--navy)' }}>{inbound ? 'They wrote' : 'We wrote'}</strong>
        <Badge tone={inbound ? 'violet' : 'blue'}>{KIND[m.kind] ?? m.kind}</Badge>
        {!inbound || m.status !== 'received' ? <Badge tone={st.tone}>{st.label}</Badge> : null}
        {inbound && m.category ? <ReplyBadge category={m.category} /> : null}
        <span style={{ marginLeft: 'auto' }}>{fmtDateTime(m.sent_at || m.created_at)}</span>
      </div>
      {(inbound ? m.from_addr : m.to_addr) ? (
        <div className="meta" style={{ marginTop: -2 }}>
          {inbound ? `From ${m.from_addr}` : `To ${m.to_addr}`}
        </div>
      ) : null}

      {m.ai_summary ? (
        <div className="notice" style={{ fontSize: 13, padding: '6px 10px', marginBottom: 8 }}>
          <strong>AI summary:</strong> {m.ai_summary}
        </div>
      ) : null}

      {m.status === 'pending_approval' ? (
        <ActionForm action={action} resetOnSuccess={false}>
          <div className="field">
            <label htmlFor={`s${m.id}`}>Subject</label>
            <input id={`s${m.id}`} name="subject" type="text" defaultValue={m.subject ?? ''} required />
          </div>
          <div className="field">
            <label htmlFor={`b${m.id}`}>Message</label>
            <textarea id={`b${m.id}`} name="body" defaultValue={m.body ?? ''} style={{ minHeight: 220 }} required />
            <div className="hint">You can edit the text before approving.</div>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <SubmitButton intent="approve" className="btn btn-sm" pendingText="Approving…">
              Approve
            </SubmitButton>
            <SubmitButton intent="approve_send" className="btn btn-primary btn-sm" pendingText="Sending…">
              Approve &amp; send now
            </SubmitButton>
            <SubmitButton intent="discard" className="btn btn-sm btn-danger" confirm="Discard this email?">
              Discard
            </SubmitButton>
          </div>
        </ActionForm>
      ) : (
        <>
          {m.subject ? <div style={{ fontWeight: 600, marginBottom: 4 }}>{m.subject}</div> : null}
          <div className="body">{m.body || <span className="muted">(empty)</span>}</div>
          {m.status === 'approved' ? (
            <ActionForm action={action} style={{ marginTop: 10 }}>
              <div className="row" style={{ gap: 8 }}>
                <SubmitButton intent="send" className="btn btn-primary btn-sm" pendingText="Sending…">
                  Send now
                </SubmitButton>
                <SubmitButton intent="discard" className="btn btn-sm btn-danger" confirm="Cancel this email?">
                  Discard
                </SubmitButton>
              </div>
            </ActionForm>
          ) : null}
        </>
      )}

      {m.error ? (
        <div className="notice error" style={{ marginTop: 8, fontSize: 13 }}>
          {m.error}
        </div>
      ) : null}
    </div>
  );
}
