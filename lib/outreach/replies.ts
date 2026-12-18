/**
 * Reading replies from Gmail: match to leads, sort them (Claude or keywords), answer, hand over.
 */
import { claude, claudeJson, hasClaude } from '../ai';
import { CATEGORIES, countryName } from '../constants';
import { q, q1 } from '../db';
import { waLink } from '../format';
import { getLead, logEvent, setStage, suppress, type Lead } from '../leads';
import { fetchNewMail, mailConfigured, type InboundMail } from '../mail';
import { bool, getSettings, setSetting, type Settings } from '../settings';
import { deliver, sendSystemEmail } from './send';
import { siteUrl } from './site';
import {
  CATEGORY_IDS,
  classifyByKeywords,
  formatPhone,
  handoverSummaryTemplate,
  looksUnsafe,
  replyTemplate,
  tidyBody,
  wordCount,
  type Classification,
  type ReplyMode,
} from './templates';
import { writerSystem } from './draft';

/* ------------------------------------------------------------------ */
/* Classification                                                      */
/* ------------------------------------------------------------------ */

export async function classifyReply(s: Settings, mail: Pick<InboundMail, 'text' | 'subject' | 'autoHeader'>): Promise<Classification> {
  const fallback = classifyByKeywords(mail.text, mail.subject, mail.autoHeader);
  if (mail.autoHeader || !hasClaude(s)) return fallback;
  const r = await claudeJson<{ category?: string; summary?: string; wants_call?: boolean }>(s, {
    model: 'fast',
    maxTokens: 200,
    temperature: 0,
    timeoutMs: 20_000,
    system:
      'You sort replies to a cold email offering bookkeeping, accounts and paperwork handling to small businesses.',
    prompt: `Categories:
- interested: positive, wants to know more or talk
- question: asks something about the service (not price)
- price: asks about price, cost, fees or a quote
- not_now: maybe later / bad timing
- not_interested: declines
- unsubscribe: asks to stop emailing / remove them
- wrong_person: says they are not the right person / wrong address
- auto_reply: automatic reply, out of office, ticket confirmation
- other: anything else

Subject: ${mail.subject.slice(0, 200)}
Reply:
"""
${mail.text.slice(0, 3000)}
"""

Return JSON: {"category": "<one id from the list>", "summary": "<one short line, max 20 words>", "wants_call": <true if they ask for a call, meeting or WhatsApp chat>}`,
  });
  if (!r || !r.category || !CATEGORY_IDS.includes(r.category)) return fallback;
  return {
    category: r.category,
    summary: (r.summary || fallback.summary).replace(/\s+/g, ' ').slice(0, 200),
    wants_call: !!r.wants_call,
  };
}

/* ------------------------------------------------------------------ */
/* Writing answers                                                     */
/* ------------------------------------------------------------------ */

type ThreadMsg = { direction: string; body: string | null; created_at: string };

async function loadThread(leadId: number): Promise<ThreadMsg[]> {
  const rows = await q<ThreadMsg>(
    `SELECT direction, body, created_at FROM messages
     WHERE lead_id = $1 AND status IN ('sent','received')
     ORDER BY coalesce(sent_at, created_at) DESC, id DESC LIMIT 8`,
    [leadId],
  );
  return rows.reverse();
}

function threadText(thread: ThreadMsg[], s: Settings): string {
  return thread
    .map((m) => `${m.direction === 'in' ? 'THEM' : s.sender_name.toUpperCase()}:\n${(m.body ?? '').slice(0, 1500)}`)
    .join('\n\n---\n\n');
}

export async function writeReply(s: Settings, lead: Lead, mode: ReplyMode): Promise<{ body: string; ai: boolean }> {
  if (hasClaude(s)) {
    const thread = await loadThread(lead.id);
    const task =
      mode === 'handover'
        ? `They are interested (or asked about price, or want to talk). Thank them warmly, say you will message them personally to understand what they need and share a quote that fits, and offer a WhatsApp chat (${formatPhone(s.whatsapp)}). Do NOT give any price or range.`
        : mode === 'not_now'
          ? 'They said "not now". Write a short, gracious reply: thank them, no pressure, they can reply or WhatsApp any time. Do not ask for a follow-up date.'
          : `Answer their question briefly and honestly, using only what you know about the service. If you are not sure, or it depends on their situation, say so and suggest a quick WhatsApp chat with you (${formatPhone(s.whatsapp)}). Never invent facts, prices, timelines or guarantees.`;
    try {
      const text = await claude(s, {
        model: 'writer',
        system: writerSystem(s),
        maxTokens: 500,
        temperature: 0.5,
        prompt: `Business: ${lead.name}${lead.city ? `, ${lead.city}` : ''}${lead.country ? `, ${countryName(lead.country)}` : ''} (${lead.category ? (CATEGORIES[lead.category]?.label ?? lead.category) : 'small business'}).

Conversation so far (oldest first):
${threadText(thread, s)}

Task: ${task}
Keep it under 110 words. Reply with the email body only (no subject line).`,
      });
      const body = tidyBody(text, s.sender_name);
      if (body && wordCount(body) <= 170 && !looksUnsafe(body)) return { body, ai: true };
    } catch (e) {
      console.error('[outreach] writeReply failed:', (e as Error).message);
    }
  }
  return { body: replyTemplate(mode, lead, s.whatsapp), ai: false };
}

/** Insert an answer (ai_reply) and send it at once, or leave it for approval. */
async function answer(
  s: Settings,
  lead: Lead,
  mode: ReplyMode,
  subject: string,
  to: string,
): Promise<'sent' | 'pending' | 'failed'> {
  const { body, ai } = await writeReply(s, lead, mode);
  const auto = bool(s.ai_auto_reply);
  const subj = /^re:/i.test(subject.trim()) ? subject.trim() : `Re: ${subject.trim() || lead.name}`;
  const row = await q1<{ id: number }>(
    `INSERT INTO messages (lead_id, direction, kind, status, subject, body, to_addr, from_addr)
     VALUES ($1, 'out', 'ai_reply', $2, $3, $4, $5, $6) RETURNING id`,
    [lead.id, auto ? 'approved' : 'pending_approval', subj.slice(0, 200), body, to || lead.email, s.gmail_address],
  );
  await logEvent(lead.id, 'drafted', `reply (${mode}, ${ai ? 'AI' : 'template'}${auto ? '' : ', waiting approval'})`);
  if (!auto) return 'pending';
  const r = await deliver(row!.id, { s, ignoreWindow: true });
  return r.ok ? 'sent' : 'failed';
}

/* ------------------------------------------------------------------ */
/* Hand-over                                                           */
/* ------------------------------------------------------------------ */

async function writeHandoverSummary(s: Settings, lead: Lead, reason: string): Promise<string> {
  const thread = await loadThread(lead.id);
  // Website enquiries have no email thread: their message is stored in the lead's notes.
  const lastIn = [...thread].reverse().find((m) => m.direction === 'in')?.body || lead.notes || '';
  if (hasClaude(s)) {
    try {
      const text = await claude(s, {
        model: 'writer',
        maxTokens: 400,
        temperature: 0.3,
        system: `You brief ${s.sender_name} on a warm sales lead for his bookkeeping & paperwork service. Plain text, no markdown headings, max 120 words.`,
        prompt: `Lead: ${lead.name} (${lead.category ? (CATEGORIES[lead.category]?.label ?? lead.category) : 'business'}) in ${[lead.city, countryName(lead.country)].filter(Boolean).join(', ')}.
Reason for hand-over: ${reason}.

Conversation (oldest first):
${thread.length ? threadText(thread, s) : `(No emails yet. Their enquiry / notes: ${lead.notes ?? 'none'})`}

Write 4 short lines:
Who: who they are.
Needs: what they seem to need.
Tone: how they write / how warm they are.
Next step: the best next step for ${s.sender_name.split(' ')[0]} (e.g. WhatsApp them, ask about volume of paperwork, prepare a quote).`,
      });
      if (text.trim()) return text.trim();
    } catch (e) {
      console.error('[outreach] handover summary failed:', (e as Error).message);
    }
  }
  return handoverSummaryTemplate(lead, lastIn, reason);
}

/** Mark a lead ready for Hamas, write the summary and email him. Never hands over twice. */
export async function handOver(leadId: number, reason: string) {
  const s = await getSettings();
  const lead = await getLead(leadId);
  if (!lead) throw new Error('Lead not found');
  if (lead.stage === 'ready' || lead.stage === 'won') {
    await logEvent(leadId, 'handover_skipped', `already ${lead.stage}: ${reason}`);
    return;
  }
  const summary = await writeHandoverSummary(s, lead, reason);
  await q('UPDATE leads SET handover_summary = $2, next_followup_at = NULL, updated_at = now() WHERE id = $1', [leadId, summary]);
  await setStage(leadId, 'ready', reason);
  await logEvent(leadId, 'handover', reason);

  const to = s.handover_email || s.gmail_address;
  if (!to || !mailConfigured(s)) return;
  const lastIn = await q1<{ body: string | null }>(
    "SELECT body FROM messages WHERE lead_id = $1 AND direction = 'in' ORDER BY created_at DESC LIMIT 1",
    [leadId],
  );
  const lines = [
    `A lead is ready for you: ${lead.name}`,
    '',
    summary,
    '',
    'Contact details',
    `Business: ${lead.name}`,
    lead.contact_name ? `Contact: ${lead.contact_name}` : '',
    lead.email ? `Email: ${lead.email}` : '',
    lead.phone ? `Phone: ${lead.phone}` : '',
    lead.phone ? `WhatsApp: ${waLink(lead.phone, `Hi ${lead.contact_name || lead.name}, this is ${s.sender_name.split(' ')[0]} from ${s.business_name}.`)}` : '',
    lead.website ? `Website: ${lead.website}` : '',
    [lead.city, countryName(lead.country)].filter(Boolean).length ? `Location: ${[lead.city, countryName(lead.country)].filter(Boolean).join(', ')}` : '',
    '',
    lastIn?.body ? `Their last message:\n${lastIn.body.slice(0, 1500)}\n` : '',
    `Open the lead: ${siteUrl(s)}/admin/leads/${lead.id}`,
  ];
  const r = await sendSystemEmail(
    to,
    `Ready for you: ${lead.name}${lead.city ? ` (${lead.city})` : ''}`,
    lines.filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n'),
  );
  if (!r.ok) await logEvent(leadId, 'handover_email_failed', r.error ?? '');
}

/* ------------------------------------------------------------------ */
/* Inbox processing                                                    */
/* ------------------------------------------------------------------ */

async function matchLead(m: InboundMail): Promise<Lead | null> {
  const ids = [m.inReplyTo, ...m.references].filter((x): x is string => !!x);
  if (ids.length) {
    const r = await q1<{ lead_id: number }>(
      'SELECT lead_id FROM messages WHERE message_id = ANY($1::text[]) AND lead_id IS NOT NULL ORDER BY id DESC LIMIT 1',
      [ids],
    );
    if (r) return getLead(r.lead_id);
  }
  if (!m.from) return null;
  return q1<Lead>('SELECT * FROM leads WHERE lower(email) = lower($1) LIMIT 1', [m.from]);
}

/** A bounce from mailer-daemon/postmaster: suppress every lead address it mentions. */
async function handleBounce(m: InboundMail): Promise<number> {
  const addrs = [...new Set((m.rawText.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,24}/gi) ?? []).map((a) => a.toLowerCase()))];
  if (!addrs.length) return 0;
  const leads = await q<{ id: number; email: string }>(
    'SELECT id, email FROM leads WHERE lower(email) = ANY($1::text[])',
    [addrs],
  );
  for (const l of leads) {
    await suppress(l.email, 'bounced');
    await logEvent(l.id, 'bounced', m.subject.slice(0, 200));
  }
  return leads.length;
}

export type ReplyStats = Record<string, number>;

/**
 * Read new Gmail messages and act on them. `deadline` (ms timestamp) stops processing early;
 * the IMAP watermark then only moves past what was handled.
 */
export async function processInbox(s: Settings, deadline = Date.now() + 45_000): Promise<ReplyStats> {
  if (!mailConfigured(s)) throw new Error('Gmail is not connected — add the app password in Settings');
  const stats: ReplyStats = {
    fetched: 0, new_replies: 0, ignored: 0, bounces: 0, auto_replies: 0, answered: 0,
    waiting_approval: 0, handed_over: 0, unsubscribed: 0, lost: 0, send_failed: 0,
  };
  const since = Number(s.imap_last_uid) || 0;
  const { mails, lastUid } = await fetchNewMail(s, since, 25);
  stats.fetched = mails.length;
  const own = s.gmail_address.trim().toLowerCase();
  let watermark = since;
  let finished = true;

  for (const m of mails) {
    if (Date.now() > deadline) {
      finished = false;
      break;
    }
    try {
      await handleOne(s, m, own, stats);
    } catch (e) {
      console.error('[outreach] reply handling failed for uid', m.uid, (e as Error).message);
      stats.errors = (stats.errors ?? 0) + 1;
    }
    watermark = m.uid;
  }
  const newMark = finished ? Math.max(lastUid, watermark) : watermark;
  if (newMark !== since) await setSetting('imap_last_uid', String(newMark));
  return stats;
}

async function handleOne(s: Settings, m: InboundMail, own: string, stats: ReplyStats) {
  if (!m.from || m.from === own) {
    stats.ignored++;
    return;
  }
  if (m.isBounce) {
    // "Delivery delayed" warnings are not final failures.
    if (/delay|warning|will retry/i.test(m.subject)) {
      stats.ignored++;
      return;
    }
    const n = await handleBounce(m);
    if (n) stats.bounces += n;
    else stats.ignored++;
    return;
  }
  const lead = await matchLead(m);
  if (!lead) {
    stats.ignored++;
    return;
  }

  // Save it (the unique index on message_id makes re-reads harmless).
  const msgId = m.messageId ?? `<cd.in.${m.uid}.${m.date.getTime()}@cleardesk.mail>`;
  const saved = await q1<{ id: number }>(
    `INSERT INTO messages (lead_id, direction, kind, status, subject, body, message_id, in_reply_to, from_addr, to_addr, created_at)
     VALUES ($1, 'in', 'inbound', 'received', $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT DO NOTHING RETURNING id`,
    [lead.id, m.subject.slice(0, 300), m.text || '(no text)', msgId, m.inReplyTo, m.from, own, m.date.toISOString()],
  );
  if (!saved) {
    stats.ignored++;
    return;
  }
  stats.new_replies++;

  const priorInbound = await q1<{ n: number }>(
    "SELECT count(*)::int AS n FROM messages WHERE lead_id = $1 AND direction = 'in' AND id <> $2 AND coalesce(category,'') <> 'auto_reply'",
    [lead.id, saved.id],
  );
  const c = await classifyReply(s, m);
  await q('UPDATE messages SET category = $2, ai_summary = $3 WHERE id = $1', [saved.id, c.category, c.summary]);

  if (c.category === 'auto_reply') {
    // Keep the stage and the follow-up schedule as they are.
    stats.auto_replies++;
    await logEvent(lead.id, 'auto_reply', c.summary);
    return;
  }

  await q('UPDATE leads SET reply_category = $2, last_reply_at = now(), updated_at = now() WHERE id = $1', [lead.id, c.category]);
  await logEvent(lead.id, 'reply', `${c.category}: ${c.summary}`);

  // Already with Hamas (or a client): just tell him.
  if (lead.stage === 'ready' || lead.stage === 'won') {
    if (c.category === 'unsubscribe' && lead.email) await suppress(lead.email, 'unsubscribed');
    const to = s.handover_email || s.gmail_address;
    if (to) {
      await sendSystemEmail(
        to,
        `New reply from ${lead.name}`,
        `${lead.name} replied (${c.category}): ${c.summary}\n\n${m.text.slice(0, 2000)}\n\nOpen: ${siteUrl(s)}/admin/leads/${lead.id}`,
      );
    }
    return;
  }

  // A genuine reply: stop all follow-ups (and a first email that hasn't gone out yet).
  await q(
    `UPDATE messages SET status = 'discarded', error = 'They replied first'
     WHERE lead_id = $1 AND kind IN ('first','followup') AND status IN ('pending_approval','approved')`,
    [lead.id],
  );
  await q('UPDATE leads SET next_followup_at = NULL WHERE id = $1', [lead.id]);
  if (lead.stage !== 'do_not_contact') await setStage(lead.id, 'replied');

  if (c.category === 'unsubscribe' || lead.stage === 'do_not_contact') {
    if (lead.email) await suppress(lead.email, 'unsubscribed');
    if (m.from && m.from !== lead.email?.toLowerCase()) await suppress(m.from, 'unsubscribed');
    await logEvent(lead.id, 'unsubscribed', 'asked by reply');
    stats.unsubscribed++;
    return;
  }
  if (c.category === 'not_interested' || c.category === 'wrong_person') {
    const reason = c.category === 'not_interested' ? 'Not interested' : 'Wrong person';
    await q('UPDATE leads SET lost_reason = $2 WHERE id = $1', [lead.id, reason]);
    await setStage(lead.id, 'lost', reason);
    stats.lost++;
    return;
  }

  const hot = c.category === 'interested' || c.category === 'price' || c.wants_call || (priorInbound?.n ?? 0) >= 1;
  const fresh = (await getLead(lead.id))!;
  const count = (r: 'sent' | 'pending' | 'failed') => {
    if (r === 'sent') stats.answered++;
    else if (r === 'pending') stats.waiting_approval++;
    else stats.send_failed++;
  };

  if (hot) {
    count(await answer(s, fresh, 'handover', m.subject, m.from));
    const reason =
      c.category === 'price'
        ? 'Asked about price'
        : c.category === 'interested'
          ? 'Interested'
          : c.wants_call
            ? 'Wants a call / chat'
            : 'Kept the conversation going';
    await handOver(lead.id, reason);
    stats.handed_over++;
    return;
  }

  await setStage(lead.id, 'conversation');
  count(await answer(s, fresh, c.category === 'not_now' ? 'not_now' : 'answer', m.subject, m.from));
}

/** Public: read and act on new replies (throws if Gmail isn't connected). */
export async function checkReplies(): Promise<Record<string, number>> {
  const s = await getSettings();
  return processInbox(s, Date.now() + 45_000);
}
