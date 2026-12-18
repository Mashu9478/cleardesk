import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { q, q1 } from '@/lib/db';
import { CATEGORIES, COUNTRIES, SOURCES, STAGES, categoryLabel, countryName } from '@/lib/constants';
import { fmtDate, fmtDateTime, timeAgo, waLink } from '@/lib/format';
import { getLead, type Message } from '@/lib/leads';
import { getSettings } from '@/lib/settings';
import { Empty, Notice, PageHead, ReplyBadge, StageBadge } from '@/components/ui';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { MessageCard } from '@/components/admin/MessageCard';
import { AdminExtraStyles } from '@/components/admin/styles';
import { eventLabel, hostOf, hrefOf, waGreeting } from '@/components/admin/helpers';
import {
  changeStage,
  doNotContact,
  handOverNow,
  messageAction,
  replyMyself,
  updateLead,
  writeFirstEmail,
} from '../actions';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Ev = { id: number; type: string; detail: string | null; created_at: string };

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id: raw } = await params;
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) notFound();

  const [lead, messages, events, settings] = await Promise.all([
    getLead(id),
    q<Message>('SELECT * FROM messages WHERE lead_id = $1 ORDER BY created_at ASC, id ASC', [id]),
    q<Ev>('SELECT id, type, detail, created_at FROM events WHERE lead_id = $1 ORDER BY created_at DESC, id DESC LIMIT 60', [
      id,
    ]),
    getSettings(),
  ]);
  if (!lead) notFound();
  const suppressed = lead.email
    ? !!(await q1('SELECT 1 FROM suppression WHERE email = lower($1)', [lead.email]))
    : false;

  const reasons: string[] = (Array.isArray(lead.score_reasons) ? (lead.score_reasons as unknown[]) : []).map((r) =>
    typeof r === 'string' ? r : JSON.stringify(r),
  );
  const hasFirst = messages.some((m) => m.kind === 'first' && m.status !== 'discarded');
  const closed = lead.stage === 'do_not_contact' || suppressed;
  const canEmail = !!lead.email && !closed;
  const lastSubject = [...messages].reverse().find((m) => m.subject && m.status !== 'discarded')?.subject ?? '';
  const replySubject = lastSubject ? `Re: ${lastSubject.replace(/^(re:\s*)+/i, '')}` : '';
  const waitingCount = messages.filter((m) => m.status === 'pending_approval').length;
  const greeting = waGreeting(lead, settings.sender_name, settings.business_name);

  return (
    <>
      <AdminExtraStyles />
      <div style={{ marginBottom: 6, fontSize: 13 }}>
        <Link href="/admin/leads">← All leads</Link>
      </div>
      <PageHead
        title={lead.name}
        sub={
          <span className="row" style={{ gap: 8 }}>
            <StageBadge stage={lead.stage} />
            {lead.reply_category ? <ReplyBadge category={lead.reply_category} /> : null}
            <span>
              {categoryLabel(lead.category)} · {[lead.city, countryName(lead.country)].filter(Boolean).join(', ')}
            </span>
          </span>
        }
        actions={
          <>
            {lead.website ? (
              <a className="btn btn-sm" href={hrefOf(lead.website)} target="_blank" rel="noopener noreferrer">
                {hostOf(lead.website)} ↗
              </a>
            ) : null}
            {lead.email ? (
              <a className="btn btn-sm" href={`mailto:${lead.email}`}>
                Email
              </a>
            ) : null}
            {lead.phone ? (
              <a className="btn btn-sm" href={waLink(lead.phone, greeting)} target="_blank" rel="noopener noreferrer">
                WhatsApp
              </a>
            ) : null}
          </>
        }
      />

      {suppressed ? (
        <div style={{ marginBottom: 14 }}>
          <Notice kind="warn">This email address is on the do-not-contact list. The app will never email it.</Notice>
        </div>
      ) : null}

      <div className="cols-main">
        {/* ---------------- Left: conversation ---------------- */}
        <div className="stack">
          <div className="card">
            <div className="row between" style={{ marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>Conversation</h3>
              <span className="muted" style={{ fontSize: 13 }}>
                {messages.length ? `${messages.length} emails` : ''}
                {waitingCount ? ` · ${waitingCount} waiting for approval` : ''}
              </span>
            </div>
            {messages.length === 0 ? (
              <Empty>No emails yet.</Empty>
            ) : (
              <div className="thread">
                {messages.map((m) => (
                  <MessageCard key={m.id} m={m} action={messageAction.bind(null, m.id)} />
                ))}
              </div>
            )}

            <div className="row" style={{ gap: 8, marginTop: 14 }}>
              {!hasFirst && canEmail ? (
                <ActionForm action={writeFirstEmail.bind(null, lead.id)}>
                  <SubmitButton pendingText="Writing…">Write first email</SubmitButton>
                </ActionForm>
              ) : null}
              {!['ready', 'won', 'do_not_contact'].includes(lead.stage) ? (
                <ActionForm action={handOverNow.bind(null, lead.id)}>
                  <SubmitButton
                    className="btn"
                    pendingText="Handing over…"
                    confirm="Take over this lead yourself? The AI will stop answering it."
                  >
                    Hand over to me now
                  </SubmitButton>
                </ActionForm>
              ) : null}
            </div>
            {!lead.email ? (
              <p className="hint" style={{ marginTop: 10 }}>
                This lead has no email address. Add one under Details, or contact them by phone or WhatsApp.
              </p>
            ) : null}
          </div>

          {canEmail ? (
            <div className="card">
              <h3>Reply myself</h3>
              <p className="hint" style={{ marginTop: -4 }}>
                Sent straight away from your Gmail, in the same email thread. Your signature is added automatically.
              </p>
              <ActionForm action={replyMyself.bind(null, lead.id)}>
                <div className="field">
                  <label htmlFor="r-subject">Subject</label>
                  <input id="r-subject" name="subject" type="text" defaultValue={replySubject} required />
                </div>
                <div className="field">
                  <label htmlFor="r-body">Message</label>
                  <textarea
                    id="r-body"
                    name="body"
                    required
                    placeholder={`Hi ${lead.contact_name || lead.name},`}
                    style={{ minHeight: 160 }}
                  />
                </div>
                <SubmitButton pendingText="Sending…" confirm={`Send this email to ${lead.email} now?`}>
                  Send my email
                </SubmitButton>
              </ActionForm>
            </div>
          ) : null}
        </div>

        {/* ---------------- Right: details ---------------- */}
        <div className="stack">
          {lead.handover_summary || lead.handed_over_at ? (
            <div className="card" style={{ borderLeft: '4px solid var(--green)' }}>
              <h3>Hand-over summary</h3>
              {lead.handover_summary ? (
                <div style={{ whiteSpace: 'pre-wrap', fontSize: 14 }}>{lead.handover_summary}</div>
              ) : (
                <p className="muted">No summary was written.</p>
              )}
              {lead.handed_over_at ? (
                <div className="hint">Handed to you {fmtDateTime(lead.handed_over_at)}</div>
              ) : null}
            </div>
          ) : null}

          {lead.client_id ? (
            <Link href={`/admin/clients/${lead.client_id}`} className="btn btn-dark" style={{ justifyContent: 'center' }}>
              Open client record →
            </Link>
          ) : ['ready', 'won'].includes(lead.stage) ? (
            <Link
              href={`/admin/clients/new?lead=${lead.id}`}
              className="btn btn-primary"
              style={{ justifyContent: 'center' }}
            >
              Convert to client →
            </Link>
          ) : null}

          <div className="card">
            <div className="row between" style={{ marginBottom: 8 }}>
              <h3 style={{ margin: 0 }}>Lead score</h3>
              <span style={{ fontSize: 24, fontWeight: 700, color: 'var(--navy)' }}>{lead.score}</span>
            </div>
            {reasons.length ? (
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5 }}>
                {reasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            ) : (
              <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>
                No scoring notes.
              </p>
            )}
            <dl className="kv" style={{ marginTop: 12 }}>
              <dt>Source</dt>
              <dd>{SOURCES[lead.source] ?? lead.source}</dd>
              <dt>Added</dt>
              <dd>{fmtDate(lead.created_at)}</dd>
              <dt>Last emailed</dt>
              <dd>{lead.last_contacted_at ? timeAgo(lead.last_contacted_at) : '—'}</dd>
              <dt>Last reply</dt>
              <dd>{lead.last_reply_at ? timeAgo(lead.last_reply_at) : '—'}</dd>
              <dt>Follow-ups</dt>
              <dd>
                {lead.followups_sent} sent
                {lead.next_followup_at ? ` · next ${fmtDateTime(lead.next_followup_at)}` : ''}
              </dd>
              {lead.address ? (
                <>
                  <dt>Address</dt>
                  <dd>{lead.address}</dd>
                </>
              ) : null}
              {lead.lost_reason ? (
                <>
                  <dt>Lost because</dt>
                  <dd>{lead.lost_reason}</dd>
                </>
              ) : null}
            </dl>
          </div>

          <div className="card">
            <h3>Stage</h3>
            <ActionForm action={changeStage.bind(null, lead.id)}>
              <div className="field">
                <label htmlFor="stage">Move to</label>
                <select id="stage" name="stage" defaultValue={lead.stage} key={lead.stage}>
                  {STAGES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="reason">Reason (optional)</label>
                <input id="reason" name="reason" type="text" placeholder="e.g. Chose another accountant" />
                <div className="hint">For &quot;Lost&quot;, the reason is saved on the lead.</div>
              </div>
              <SubmitButton className="btn btn-dark btn-sm" pendingText="Saving…">
                Change stage
              </SubmitButton>
            </ActionForm>
          </div>

          <div className="card">
            <h3>Details</h3>
            <ActionForm action={updateLead.bind(null, lead.id)}>
              <div className="field">
                <label htmlFor="d-name">Business name</label>
                <input id="d-name" name="name" type="text" defaultValue={lead.name} required />
              </div>
              <div className="field">
                <label htmlFor="d-contact">Contact person</label>
                <input id="d-contact" name="contact_name" type="text" defaultValue={lead.contact_name ?? ''} />
              </div>
              <div className="field">
                <label htmlFor="d-email">Email</label>
                <input id="d-email" name="email" type="email" defaultValue={lead.email ?? ''} />
              </div>
              <div className="field">
                <label htmlFor="d-phone">Phone</label>
                <input id="d-phone" name="phone" type="tel" defaultValue={lead.phone ?? ''} />
              </div>
              <div className="field">
                <label htmlFor="d-web">Website</label>
                <input id="d-web" name="website" type="text" defaultValue={lead.website ?? ''} />
              </div>
              <div className="grid grid-2" style={{ gap: 10 }}>
                <div className="field">
                  <label htmlFor="d-city">City</label>
                  <input id="d-city" name="city" type="text" defaultValue={lead.city ?? ''} />
                </div>
                <div className="field">
                  <label htmlFor="d-country">Country</label>
                  <select id="d-country" name="country" defaultValue={lead.country ?? ''}>
                    <option value="">—</option>
                    {Object.entries(COUNTRIES).map(([code, c]) => (
                      <option key={code} value={code}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="field">
                <label htmlFor="d-cat">Client type</label>
                <select id="d-cat" name="category" defaultValue={lead.category ?? ''}>
                  <option value="">—</option>
                  {Object.entries(CATEGORIES).map(([cid, c]) => (
                    <option key={cid} value={cid}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="d-notes">Notes</label>
                <textarea id="d-notes" name="notes" defaultValue={lead.notes ?? ''} style={{ minHeight: 80 }} />
              </div>
              <SubmitButton pendingText="Saving…">Save details</SubmitButton>
            </ActionForm>
          </div>

          {lead.stage !== 'do_not_contact' ? (
            <div className="card">
              <h3>Do not contact</h3>
              <p className="hint" style={{ marginTop: -4 }}>
                Stops all emails to this business for good and cancels anything waiting to be sent.
              </p>
              <ActionForm action={doNotContact.bind(null, lead.id)}>
                <SubmitButton
                  className="btn btn-sm btn-danger"
                  confirm="Never contact this business again?"
                  pendingText="Saving…"
                >
                  Mark do not contact
                </SubmitButton>
              </ActionForm>
            </div>
          ) : null}

          <div className="card">
            <h3>Activity</h3>
            {events.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                Nothing yet.
              </p>
            ) : (
              <ul className="timeline">
                {events.map((e) => (
                  <li key={e.id}>
                    <div className="row" style={{ gap: 6 }}>
                      <strong style={{ fontSize: 13.5 }}>{eventLabel(e.type)}</strong>
                      <span className="muted" style={{ fontSize: 12 }}>
                        {fmtDateTime(e.created_at)}
                      </span>
                    </div>
                    {e.detail ? <div className="muted">{e.detail}</div> : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
