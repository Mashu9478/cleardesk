/**
 * Writing outreach emails: the first email and follow-ups. Claude when a key is set,
 * otherwise (or when Claude writes something unsafe) the built-in templates.
 */
import { claudeJson, hasClaude } from '../ai';
import { CATEGORIES, countryName } from '../constants';
import { q, q1 } from '../db';
import { getLead, isSuppressed, logEvent, setStage, type Lead } from '../leads';
import { bool, getSettings, num, type Settings } from '../settings';
import {
  PROOF_LINE,
  firstEmailTemplate,
  followupTemplate,
  formatPhone,
  looksUnsafe,
  tidyBody,
  wordCount,
} from './templates';

/** Shared rules for every email Claude writes for Hamas. */
export function writerSystem(s: Settings): string {
  return [
    `You write short, plain-text emails for ${s.sender_name}, who runs ${s.business_name}: a done-for-you service that takes ` +
      `bookkeeping, accounts, paperwork, document filing and deadline tracking off small-business owners' plates. ` +
      `Clients get a monthly PDF report and a private client area that shows every task.`,
    `Write in the first person as ${s.sender_name.split(' ')[0]}. Warm, plain-spoken, specific, no hype, no buzzwords, no exclamation marks, no emojis, no markdown, no links.`,
    `Proof you may use: "${PROOF_LINE}" Never name these clients or invent others.`,
    `Never mention or hint at a price, rate or fee. Never agree terms, deadlines or contracts. Never claim to be a certified, chartered or licensed accountant, and never promise tax filing, legal compliance or results.`,
    `The WhatsApp number to offer is ${formatPhone(s.whatsapp)}.`,
    `End the body with a short sign-off line such as "Best regards," and NO name after it — the signature is added automatically.`,
    s.ai_rules ? `Additional rules from ${s.sender_name}: ${s.ai_rules}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function leadFacts(l: Lead): string {
  return [
    `Business name: ${l.name}`,
    l.contact_name ? `Contact person: ${l.contact_name}` : '',
    `Type: ${l.category ? (CATEGORIES[l.category]?.label ?? l.category) : 'small business'}`,
    l.city ? `City: ${l.city}` : '',
    l.country ? `Country: ${countryName(l.country)}` : '',
    l.website ? `Website: ${l.website}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/** Subject + body for a first email. `ai` says whether Claude wrote it. */
export async function writeFirstEmail(s: Settings, l: Lead): Promise<{ subject: string; body: string; ai: boolean }> {
  if (hasClaude(s)) {
    const r = await claudeJson<{ subject?: string; body?: string }>(s, {
      model: 'writer',
      system: writerSystem(s),
      maxTokens: 700,
      temperature: 0.7,
      prompt: `Write the FIRST cold email to this business.

${leadFacts(l)}

Requirements:
- 80 to 130 words in the body, plain text, short paragraphs.
- Greet them (use the contact's first name if given, otherwise "Hi ${l.name} team,").
- Make it personal: mention their business name, what kind of business it is and their city, naturally.
- Explain the value in one or two sentences: you take bookkeeping, accounts, paperwork, document filing and deadline tracking off the owner's plate, with a monthly PDF report and a private client area showing every task.
- Include the proof line about the education platform in Malaysia and the printing & packaging business in Pakistan.
- Soft call to action: a quick WhatsApp chat (${formatPhone(s.whatsapp)}) or simply replying.
- Subject: short and natural, at most 6 words, no clickbait, e.g. "Paperwork at ${l.name}".

Return JSON: {"subject": "...", "body": "..."}`,
    });
    const subject = r?.subject?.replace(/[\r\n]+/g, ' ').trim();
    const body = r?.body ? tidyBody(r.body, s.sender_name) : '';
    if (subject && body && subject.length <= 90) {
      const words = wordCount(body);
      if (words >= 50 && words <= 180 && !looksUnsafe(subject + '\n' + body)) return { subject, body, ai: true };
    }
  }
  return { ...firstEmailTemplate(l, s.whatsapp), ai: false };
}

/** Follow-up body (n = 1 normal nudge, n >= 2 polite last note). */
export async function writeFollowup(s: Settings, l: Lead, n: number, firstBody: string): Promise<{ body: string; ai: boolean }> {
  if (hasClaude(s)) {
    const last = n >= num(s.max_followups, 2);
    const r = await claudeJson<{ body?: string }>(s, {
      model: 'writer',
      system: writerSystem(s),
      maxTokens: 400,
      temperature: 0.7,
      prompt: `Write follow-up number ${n} to a cold email that got no reply.

${leadFacts(l)}

The first email was:
"""
${firstBody.slice(0, 1500)}
"""

Requirements:
- At most 70 words, plain text. Greet them the same way as the first email.
- Do not repeat the first email; add one short new angle (time saved, peace of mind before deadlines, seeing every task in the client area).
${last ? '- This is the LAST note: say politely you will not email again and that they can reply or WhatsApp any time.\n' : ''}- Soft call to action: reply or a quick WhatsApp chat (${formatPhone(s.whatsapp)}).

Return JSON: {"body": "..."}`,
    });
    const body = r?.body ? tidyBody(r.body, s.sender_name) : '';
    if (body && wordCount(body) >= 20 && wordCount(body) <= 110 && !looksUnsafe(body)) return { body, ai: true };
  }
  return { body: followupTemplate(l, n, s.whatsapp), ai: false };
}

/**
 * Draft the first email for a lead. Refuses when the lead has no email, is on the
 * do-not-contact list or already has a (non-discarded) first email.
 */
export async function draftFirstEmail(leadId: number): Promise<number> {
  const s = await getSettings();
  const lead = await getLead(leadId);
  if (!lead) throw new Error('Lead not found');
  if (!lead.email) throw new Error('This lead has no email address');
  if (lead.stage === 'do_not_contact' || (await isSuppressed(lead.email))) {
    throw new Error('This lead is on the do-not-contact list');
  }
  const existing = await q1(
    "SELECT id FROM messages WHERE lead_id = $1 AND kind = 'first' AND status <> 'discarded' LIMIT 1",
    [leadId],
  );
  if (existing) throw new Error('This lead already has a first email');

  const { subject, body, ai } = await writeFirstEmail(s, lead);
  const status = bool(s.require_approval_first) ? 'pending_approval' : 'approved';
  const row = await q1<{ id: number }>(
    `INSERT INTO messages (lead_id, direction, kind, status, subject, body, to_addr, from_addr)
     VALUES ($1, 'out', 'first', $2, $3, $4, $5, $6) RETURNING id`,
    [leadId, status, subject, body, lead.email, s.gmail_address],
  );
  if (lead.stage === 'found') await setStage(leadId, 'drafted');
  await logEvent(leadId, 'drafted', `first email (${ai ? 'AI' : 'template'}, ${status === 'approved' ? 'auto-approved' : 'waiting approval'})`);
  return row!.id;
}

/** Leads eligible for automatic first-email drafting. */
export async function leadsToDraft(s: Settings, limit: number): Promise<number[]> {
  const rows = await q<{ id: number }>(
    `SELECT l.id FROM leads l
     WHERE l.stage = 'found' AND l.email IS NOT NULL AND l.email <> '' AND l.score >= $1::int
       AND NOT EXISTS (SELECT 1 FROM suppression x WHERE x.email = lower(l.email))
       AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.lead_id = l.id AND m.kind = 'first')
     ORDER BY l.score DESC, l.created_at
     LIMIT $2::int`,
    [num(s.min_score_to_draft, 40), limit],
  );
  return rows.map((r) => r.id);
}

/**
 * Write follow-ups for contacted leads that are due and never replied (auto-replies don't count).
 * Returns how many were written. Stops at `deadline`.
 */
export async function draftDueFollowups(s: Settings, deadline: number, limit = 10): Promise<{ written: number; failed: number }> {
  const max = num(s.max_followups, 2);
  const out = { written: 0, failed: 0 };
  if (max <= 0) return out;
  const leads = await q<Lead>(
    `SELECT l.* FROM leads l
     WHERE l.stage = 'contacted' AND l.next_followup_at IS NOT NULL AND l.next_followup_at <= now()
       AND l.followups_sent < $1::int AND l.email IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.lead_id = l.id AND m.direction = 'in'
                       AND coalesce(m.category, '') <> 'auto_reply')
       AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.lead_id = l.id AND m.kind = 'followup'
                       AND m.status IN ('pending_approval','approved'))
     ORDER BY l.next_followup_at
     LIMIT $2::int`,
    [max, limit],
  );
  for (const lead of leads) {
    if (Date.now() > deadline) break;
    try {
      if (await isSuppressed(lead.email)) continue;
      const first = await q1<{ subject: string | null; body: string | null }>(
        "SELECT subject, body FROM messages WHERE lead_id = $1 AND kind = 'first' AND status = 'sent' ORDER BY sent_at LIMIT 1",
        [lead.id],
      );
      if (!first) {
        // Contacted without a first email from us (e.g. manual) — nothing to follow up on.
        await q('UPDATE leads SET next_followup_at = NULL WHERE id = $1', [lead.id]);
        continue;
      }
      const n = lead.followups_sent + 1;
      const { body, ai } = await writeFollowup(s, lead, n, first.body ?? '');
      const baseSubject = (first.subject ?? '').replace(/^(re:\s*)+/i, '');
      const status = bool(s.require_approval_followup) ? 'pending_approval' : 'approved';
      await q(
        `INSERT INTO messages (lead_id, direction, kind, status, subject, body, to_addr, from_addr)
         VALUES ($1, 'out', 'followup', $2, $3, $4, $5, $6)`,
        [lead.id, status, `Re: ${baseSubject}`, body, lead.email, s.gmail_address],
      );
      // next_followup_at is set again when this one is actually sent.
      await q('UPDATE leads SET followups_sent = followups_sent + 1, next_followup_at = NULL, updated_at = now() WHERE id = $1', [
        lead.id,
      ]);
      await logEvent(lead.id, 'drafted', `follow-up ${n} (${ai ? 'AI' : 'template'})`);
      out.written++;
    } catch (e) {
      console.error('[outreach] follow-up failed for lead', lead.id, (e as Error).message);
      out.failed++;
    }
  }
  return out;
}

/**
 * Rewrite queued (approved or waiting, not yet sent) first emails with Claude, in place.
 * Used once after the Claude key is added, so template drafts become personal ones.
 * Only messages still unsent are touched; anything Claude can't improve is left as it is.
 */
export async function redraftQueuedFirstEmails(
  deadline: number,
  limit = 12,
): Promise<{ rewritten: number; kept: number; remaining: number }> {
  const s = await getSettings();
  if (!s.anthropic_api_key) throw new Error('Claude API key is not set');
  const rows = await q<{ id: number; lead_id: number }>(
    `SELECT m.id, m.lead_id FROM messages m
     WHERE m.kind = 'first' AND m.status IN ('approved','pending_approval') AND m.sent_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM events e WHERE e.lead_id = m.lead_id AND e.type = 'redrafted')
     ORDER BY m.id LIMIT $1`,
    [limit],
  );
  let rewritten = 0;
  let kept = 0;
  // Three at a time keeps well inside the function time limit and Claude rate limits.
  for (let i = 0; i < rows.length && Date.now() < deadline - 12_000; i += 3) {
    await Promise.all(
      rows.slice(i, i + 3).map(async (r) => {
        const lead = await getLead(r.lead_id);
        if (!lead) return;
        const out = await writeFirstEmail(s, lead);
        if (out.ai) {
          await q(
            `UPDATE messages SET subject = $2, body = $3 WHERE id = $1 AND status IN ('approved','pending_approval') AND sent_at IS NULL`,
            [r.id, out.subject, out.body],
          );
          rewritten++;
        } else {
          kept++;
        }
        await logEvent(r.lead_id, 'redrafted', out.ai ? 'first email rewritten by Claude' : 'kept template');
      }),
    );
  }
  const left = await q<{ n: number }>(
    `SELECT count(*)::int AS n FROM messages m
     WHERE m.kind = 'first' AND m.status IN ('approved','pending_approval') AND m.sent_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM events e WHERE e.lead_id = m.lead_id AND e.type = 'redrafted')`,
  );
  return { rewritten, kept, remaining: left[0]?.n ?? 0 };
}
