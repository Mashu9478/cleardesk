/**
 * Sending: approval actions, the daily cap, the recipient's business-hours window,
 * composing the final body (signature + unsubscribe line) and threading headers.
 */
import { q, q1 } from '../db';
import { getLead, isSuppressed, logEvent, setStage, type Lead, type Message } from '../leads';
import { mailConfigured, makeMessageId, sendMail } from '../mail';
import { getSettings, num, type Settings } from '../settings';
import { siteUrl, unsubscribeUrl } from './site';

/** Kinds that count against the daily cap and respect the business-hours window. */
export const CAPPED_KINDS = ['first', 'followup'] as const;
const isCapped = (kind: string) => (CAPPED_KINDS as readonly string[]).includes(kind);

const COUNTRY_TZ: Record<string, string> = {
  US: 'America/New_York',
  GB: 'Europe/London',
  MY: 'Asia/Kuala_Lumpur',
  KW: 'Asia/Kuwait',
};

/** Public holidays (local dates) when nobody reads cold email. Extend as needed. */
const HOLIDAYS: Record<string, string[]> = {
  GB: ['2026-12-25', '2026-12-28', '2027-01-01'],
  US: ['2026-12-25', '2027-01-01'],
  MY: ['2026-12-25', '2027-01-01'],
  KW: ['2027-01-01'],
};

/** Weekend days per country (Kuwait works Sunday–Thursday). */
const WEEKEND: Record<string, string[]> = { KW: ['Fri', 'Sat'] };

/** 08:00–18:00 on the recipient country's working days. Unknown country → always OK. */
export function inSendingWindow(country: string | null | undefined, now = new Date()): boolean {
  const tz = country ? COUNTRY_TZ[country.toUpperCase()] : undefined;
  if (!tz) return true;
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: 'numeric', hour12: false }).formatToParts(now);
  const wd = parts.find((p) => p.type === 'weekday')?.value ?? '';
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
  const cc = country!.toUpperCase();
  const weekend = WEEKEND[cc] ?? ['Sat', 'Sun'];
  if (weekend.includes(wd)) return false;
  const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(now); // YYYY-MM-DD
  if (HOLIDAYS[cc]?.includes(localDate)) return false;
  return hour >= 8 && hour < 18;
}

/** First + follow-up emails sent in the last 24 hours (the cap counter). */
export async function sentLast24h(): Promise<number> {
  const r = await q1<{ n: number }>(
    `SELECT count(*)::int AS n FROM messages
     WHERE direction = 'out' AND status = 'sent' AND kind IN ('first','followup') AND sent_at > now() - interval '24 hours'`,
  );
  return r?.n ?? 0;
}

/** Append signature, postal address and the unsubscribe line. */
export function composeBody(s: Settings, kind: string, body: string, unsubUrl: string | null): string {
  let b = (body || '').replace(/\r\n/g, '\n').trimEnd();
  const sig = (s.email_signature || '').trim();
  const sigFirst = sig.split('\n')[0]?.trim();
  // Don't double-sign if the writer already ended with the signature's first line.
  const alreadySigned = !!sigFirst && b.slice(-300).includes(sigFirst);
  if (sig && !alreadySigned) b += `\n\n${sig}`;
  if (isCapped(kind)) {
    if (s.business_address?.trim()) b += `\n${s.business_address.trim()}`;
    if (unsubUrl) b += `\n\nNot relevant for you? Reply "stop" or unsubscribe here: ${unsubUrl}`;
  }
  return b;
}

/** In-Reply-To / References so the email lands in the same thread. */
async function threadHeaders(leadId: number, kind: string): Promise<{ inReplyTo: string | null; references: string[] }> {
  if (kind === 'first') return { inReplyTo: null, references: [] };
  const rows = await q<{ message_id: string; direction: string }>(
    `SELECT message_id, direction FROM messages
     WHERE lead_id = $1 AND message_id IS NOT NULL AND status IN ('sent','received')
     ORDER BY coalesce(sent_at, created_at), id`,
    [leadId],
  );
  if (!rows.length) return { inReplyTo: null, references: [] };
  const lastIn = [...rows].reverse().find((r) => r.direction === 'in');
  const lastOut = [...rows].reverse().find((r) => r.direction === 'out');
  const inReplyTo = kind === 'followup' ? (lastOut ?? rows[rows.length - 1]).message_id : (lastIn ?? rows[rows.length - 1]).message_id;
  return { inReplyTo, references: rows.slice(-10).map((r) => r.message_id) };
}

export type DeliverResult = { ok: boolean; error?: string; skipped?: 'cap' | 'window' };
type DeliverOpts = { s?: Settings; ignoreWindow?: boolean; allowStatuses?: string[] };

/** Send one outbound message. Never throws. */
export async function deliver(messageId: number, opts: DeliverOpts = {}): Promise<DeliverResult> {
  try {
    const s = opts.s ?? (await getSettings());
    const allow = opts.allowStatuses ?? ['approved'];
    const m = await q1<Message>('SELECT * FROM messages WHERE id = $1', [messageId]);
    if (!m) return { ok: false, error: 'Message not found' };
    if (m.direction !== 'out') return { ok: false, error: 'Only outgoing messages can be sent' };
    if (m.status === 'sent') return { ok: false, error: 'Already sent' };
    if (m.status === 'discarded') return { ok: false, error: 'This message was discarded' };
    if (!allow.includes(m.status)) return { ok: false, error: `Message is "${m.status}", not approved` };
    const lead = await getLead(m.lead_id);
    if (!lead) return { ok: false, error: 'Lead not found' };
    const to = (m.to_addr || lead.email || '').trim();
    if (!to) return { ok: false, error: 'This lead has no email address' };

    if (lead.stage === 'do_not_contact' || (await isSuppressed(to))) {
      await q("UPDATE messages SET status = 'discarded', error = 'On the do-not-contact list' WHERE id = $1", [m.id]);
      return { ok: false, error: 'This address is on the do-not-contact list' };
    }
    if (isCapped(m.kind)) {
      const cap = num(s.daily_send_cap, 25);
      const sent = await sentLast24h();
      if (sent >= cap) return { ok: false, error: `Daily sending limit reached (${sent}/${cap} in the last 24 h)`, skipped: 'cap' };
      if (!opts.ignoreWindow && !inSendingWindow(lead.country)) {
        return { ok: false, error: 'Outside business hours in their country', skipped: 'window' };
      }
    }
    if (!mailConfigured(s)) return { ok: false, error: 'Gmail is not connected — add the app password in Settings' };

    // Claim the message (sent_at doubles as a short lock) so two runs can't send it twice.
    const claimed = await q1(
      `UPDATE messages SET sent_at = now()
       WHERE id = $1 AND status = ANY($2::text[]) AND (sent_at IS NULL OR sent_at < now() - interval '10 minutes')
       RETURNING id`,
      [m.id, allow],
    );
    if (!claimed) return { ok: false, error: 'This message is already being sent' };

    const unsub = unsubscribeUrl(s, lead.unsubscribe_token);
    const text = composeBody(s, m.kind, m.body ?? '', unsub);
    const subject = (m.subject || '').trim() || `Hello from ${s.sender_name}`;
    const { inReplyTo, references } = await threadHeaders(lead.id, m.kind);
    const msgId = makeMessageId(m.id);

    try {
      await sendMail(s, {
        to,
        subject,
        text,
        messageId: msgId,
        inReplyTo,
        references,
        unsubscribeUrl: isCapped(m.kind) ? unsub : null,
      });
    } catch (e) {
      const err = (e as Error).message || String(e);
      await q("UPDATE messages SET status = 'failed', error = $2, sent_at = NULL WHERE id = $1", [m.id, err.slice(0, 500)]);
      await logEvent(lead.id, 'send_failed', `${m.kind}: ${err.slice(0, 200)}`);
      return { ok: false, error: err };
    }

    await q(
      `UPDATE messages SET status = 'sent', sent_at = now(), message_id = $2, in_reply_to = $3, body = $4,
         subject = $5, to_addr = $6, from_addr = $7, error = NULL
       WHERE id = $1`,
      [m.id, msgId, inReplyTo, text, subject, to, s.gmail_address.trim()],
    );
    await afterSend(s, lead, m.kind);
    await logEvent(lead.id, 'email_sent', `${m.kind}: ${subject}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message || String(e) };
  }
}

/** Lead bookkeeping after a successful send. */
async function afterSend(s: Settings, lead: Lead, kind: string) {
  const max = num(s.max_followups, 2);
  const gap = Math.max(1, num(s.followup_gap_days, 4));
  if (kind === 'first' || kind === 'followup') {
    if (kind === 'first' && (lead.stage === 'found' || lead.stage === 'drafted')) await setStage(lead.id, 'contacted');
    await q(
      `UPDATE leads SET last_contacted_at = now(), updated_at = now(),
         next_followup_at = CASE WHEN stage = 'contacted' AND followups_sent < $2::int
                                 THEN now() + make_interval(days => $3::int) ELSE NULL END
       WHERE id = $1`,
      [lead.id, max, gap],
    );
  } else {
    if (kind === 'manual' && (lead.stage === 'found' || lead.stage === 'drafted')) await setStage(lead.id, 'contacted');
    await q('UPDATE leads SET last_contacted_at = now(), updated_at = now() WHERE id = $1', [lead.id]);
  }
}

/* ------------------------------------------------------------------ */
/* Public actions                                                      */
/* ------------------------------------------------------------------ */

export async function approveMessage(messageId: number, edits?: { subject?: string; body?: string }) {
  const m = await q1<Message>('SELECT * FROM messages WHERE id = $1', [messageId]);
  if (!m) throw new Error('Message not found');
  if (m.direction !== 'out' || !['pending_approval', 'failed', 'approved'].includes(m.status)) {
    throw new Error(`This message can't be approved (it is "${m.status}")`);
  }
  const subject = edits?.subject?.trim() || m.subject;
  const body = edits?.body?.replace(/\r\n/g, '\n').trim() || m.body;
  await q("UPDATE messages SET status = 'approved', subject = $2, body = $3, error = NULL WHERE id = $1", [
    messageId,
    subject,
    body,
  ]);
  await logEvent(m.lead_id, 'approved', `${m.kind}: ${subject ?? ''}`);
}

export async function discardMessage(messageId: number) {
  const m = await q1<Message>('SELECT * FROM messages WHERE id = $1', [messageId]);
  if (!m) throw new Error('Message not found');
  if (m.status === 'sent' || m.direction !== 'out') throw new Error('Sent or received messages cannot be discarded');
  await q("UPDATE messages SET status = 'discarded' WHERE id = $1", [messageId]);
  if (m.kind === 'first') {
    const lead = await getLead(m.lead_id);
    if (lead?.stage === 'drafted') await setStage(lead.id, 'found', 'first email discarded');
  }
  await logEvent(m.lead_id, 'discarded', `${m.kind}: ${m.subject ?? ''}`);
}

/** Admin "send now": ignores the business-hours window, but not the cap or the do-not-contact list. */
export async function sendMessageNow(messageId: number): Promise<{ ok: boolean; error?: string }> {
  const r = await deliver(messageId, { ignoreWindow: true, allowStatuses: ['approved', 'pending_approval', 'failed'] });
  return { ok: r.ok, ...(r.error ? { error: r.error } : {}) };
}

export async function sendManualEmail(leadId: number, subject: string, body: string): Promise<{ ok: boolean; error?: string }> {
  const s = await getSettings();
  const lead = await getLead(leadId);
  if (!lead) return { ok: false, error: 'Lead not found' };
  if (!lead.email) return { ok: false, error: 'This lead has no email address' };
  if (!body?.trim()) return { ok: false, error: 'The message is empty' };
  if (await isSuppressed(lead.email)) return { ok: false, error: 'This address is on the do-not-contact list' };
  const row = await q1<{ id: number }>(
    `INSERT INTO messages (lead_id, direction, kind, status, subject, body, to_addr, from_addr)
     VALUES ($1, 'out', 'manual', 'approved', $2, $3, $4, $5) RETURNING id`,
    [leadId, subject?.trim() || `Re: ${lead.name}`, body.trim(), lead.email, s.gmail_address],
  );
  return deliver(row!.id, { s, ignoreWindow: true });
}

/** Plain transactional email (client invites etc.). Not stored as a lead message, not capped. */
export async function sendSystemEmail(to: string, subject: string, body: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const s = await getSettings();
    if (!mailConfigured(s)) return { ok: false, error: 'Gmail is not connected — add the app password in Settings' };
    await sendMail(s, { to, subject, text: body });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message || String(e) };
  }
}

export async function sendTestEmail(): Promise<{ ok: boolean; error?: string }> {
  const s = await getSettings();
  const to = s.handover_email || s.gmail_address;
  if (!to) return { ok: false, error: 'No hand-over email address set' };
  return sendSystemEmail(
    to,
    `${s.business_name} test email`,
    `This is a test from ${s.business_name}.\n\nIf you can read this, sending through Gmail works.\n\n` +
      `Sent ${new Date().toUTCString()} from ${siteUrl(s)}`,
  );
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Send approved messages: replies first, then follow-ups, then first emails; cap, window and time budget apply. */
export async function sendApprovedBatch(s: Settings, deadline: number, maxSends = 8) {
  const out = { sent: 0, failed: 0, waiting_for_business_hours: 0, waiting_for_cap: 0 };
  const rows = await q<{ id: number; kind: string; country: string | null }>(
    `SELECT m.id, m.kind, l.country FROM messages m JOIN leads l ON l.id = m.lead_id
     WHERE m.direction = 'out' AND m.status = 'approved'
       AND (m.sent_at IS NULL OR m.sent_at < now() - interval '10 minutes')
     ORDER BY CASE m.kind WHEN 'ai_reply' THEN 0 WHEN 'manual' THEN 0 WHEN 'followup' THEN 1 ELSE 2 END, m.created_at
     LIMIT 80`,
  );
  let capHit = false;
  // Fair share: split the daily cap between the countries that have capped emails waiting, so the
  // country whose business day starts first (the UK) can't use up the whole day's allowance.
  const cap = num(s.daily_send_cap, 25);
  const waitingCountries = new Set(rows.filter((r) => isCapped(r.kind)).map((r) => r.country || '?'));
  const share = Math.max(1, Math.ceil(cap / Math.max(1, waitingCountries.size)));
  const sentBy = new Map(
    (
      await q<{ country: string | null; n: number }>(
        `SELECT l.country, count(*)::int AS n FROM messages m JOIN leads l ON l.id = m.lead_id
         WHERE m.direction = 'out' AND m.status = 'sent' AND m.kind IN ('first','followup')
           AND m.sent_at > now() - interval '24 hours' GROUP BY l.country`,
      )
    ).map((x) => [x.country || '?', x.n]),
  );
  for (const r of rows) {
    if (out.sent >= maxSends || Date.now() > deadline) break;
    if (capHit && isCapped(r.kind)) {
      out.waiting_for_cap++;
      continue;
    }
    const cc = r.country || '?';
    if (isCapped(r.kind) && (sentBy.get(cc) ?? 0) >= share) {
      out.waiting_for_cap++;
      continue;
    }
    const res = await deliver(r.id, { s });
    if (res.ok) {
      out.sent++;
      if (isCapped(r.kind)) sentBy.set(cc, (sentBy.get(cc) ?? 0) + 1);
      await sleep(1500);
    } else if (res.skipped === 'window') out.waiting_for_business_hours++;
    else if (res.skipped === 'cap') {
      capHit = true;
      out.waiting_for_cap++;
    } else out.failed++;
  }
  return out;
}
