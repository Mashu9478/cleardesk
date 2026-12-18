'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { q, q1, tx } from '@/lib/db';
import { CATEGORIES, COUNTRIES, STAGES, stageLabel } from '@/lib/constants';
import { getLead, logEvent, setStage, suppress, type Message } from '@/lib/leads';
import {
  approveMessage,
  discardMessage,
  draftFirstEmail,
  handOver,
  sendManualEmail,
  sendMessageNow,
} from '@/lib/outreach';
import type { ActionState } from '@/components/admin/types';
import { errMsg, plural } from '@/components/admin/helpers';

const refresh = () => revalidatePath('/admin', 'layout');
const str = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
const CLOSED = ['won', 'lost', 'do_not_contact'];

/* ------------------------------------------------------------------ */
/* Bulk actions on the Leads list                                      */
/* ------------------------------------------------------------------ */

export async function bulkLeads(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const ids = [...new Set(fd.getAll('ids').map(Number))].filter((n) => Number.isInteger(n) && n > 0);
  const intent = str(fd, 'intent');
  if (!ids.length) return { error: 'Tick at least one lead first.' };

  if (intent === 'dnc') {
    try {
      await tx([
        {
          text: `INSERT INTO suppression (email, reason)
                 SELECT DISTINCT lower(email), 'Marked do-not-contact by Hamas' FROM leads
                 WHERE id = ANY($1::int[]) AND email IS NOT NULL AND email <> ''
                 ON CONFLICT DO NOTHING`,
          params: [ids],
        },
        {
          text: `UPDATE leads SET stage = 'do_not_contact', next_followup_at = NULL, updated_at = now()
                 WHERE id = ANY($1::int[])`,
          params: [ids],
        },
        {
          text: `UPDATE messages SET status = 'discarded'
                 WHERE lead_id = ANY($1::int[]) AND status IN ('pending_approval','approved')`,
          params: [ids],
        },
        {
          text: `INSERT INTO events (lead_id, type, detail)
                 SELECT unnest($1::int[]), 'stage', 'do_not_contact: Marked by Hamas (bulk)'`,
          params: [ids],
        },
      ]);
    } catch (e) {
      return { error: `Could not update the leads: ${errMsg(e)}` };
    }
    refresh();
    return { ok: `${plural(ids.length, 'lead')} marked "Do not contact". They will never be emailed.` };
  }

  if (intent === 'draft') {
    const rows = await q<{ id: number; name: string; email: string | null; stage: string; has_first: boolean }>(
      `SELECT l.id, l.name, l.email, l.stage,
              EXISTS (SELECT 1 FROM messages m WHERE m.lead_id = l.id AND m.kind = 'first'
                      AND m.status <> 'discarded') AS has_first
       FROM leads l WHERE l.id = ANY($1::int[])`,
      [ids],
    );
    const todo = rows.filter((r) => r.email && !r.has_first && !CLOSED.includes(r.stage));
    const noEmail = rows.filter((r) => !r.email).length;
    const already = rows.filter((r) => r.email && r.has_first).length;
    const closed = rows.filter((r) => r.email && !r.has_first && CLOSED.includes(r.stage)).length;

    let ok = 0;
    const fails: string[] = [];
    let next = 0;
    const worker = async () => {
      while (next < todo.length) {
        const lead = todo[next++];
        try {
          await draftFirstEmail(lead.id);
          ok++;
        } catch (e) {
          fails.push(`${lead.name}: ${errMsg(e)}`);
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    refresh();

    const parts = [`Wrote ${plural(ok, 'first email')}.`];
    const skipped: string[] = [];
    if (noEmail) skipped.push(`${noEmail} with no email address`);
    if (already) skipped.push(`${already} already had a first email`);
    if (closed) skipped.push(`${closed} won, lost or do-not-contact`);
    if (skipped.length) parts.push(`Skipped ${skipped.join(', ')}.`);
    if (fails.length) {
      parts.push(`${fails.length} failed — ${fails.slice(0, 3).join(' | ')}${fails.length > 3 ? ' …' : ''}`);
    }
    if (ok) parts.push('Check them on the Approvals page.');
    const text = parts.join(' ');
    return ok || !fails.length ? { ok: text } : { error: text };
  }

  return { error: 'Choose an action.' };
}

/* ------------------------------------------------------------------ */
/* One lead                                                            */
/* ------------------------------------------------------------------ */

export async function updateLead(leadId: number, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const name = str(fd, 'name');
  if (!name) return { error: 'The business name cannot be empty.' };
  const email = str(fd, 'email').toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'That email address does not look right.' };
  const country = str(fd, 'country');
  const category = str(fd, 'category');
  if (country && !COUNTRIES[country]) return { error: 'Unknown country.' };
  if (category && !CATEGORIES[category]) return { error: 'Unknown client type.' };

  try {
    await q(
      `UPDATE leads SET name = $2, contact_name = $3, email = $4, phone = $5, website = $6, city = $7,
              country = $8, category = $9, notes = $10, updated_at = now()
       WHERE id = $1`,
      [
        leadId,
        name.slice(0, 200),
        str(fd, 'contact_name') || null,
        email || null,
        str(fd, 'phone') || null,
        str(fd, 'website') || null,
        str(fd, 'city') || null,
        country || null,
        category || null,
        str(fd, 'notes') || null,
      ],
    );
  } catch (e) {
    const m = errMsg(e);
    if (m.includes('leads_email_uq') || (e as { code?: string })?.code === '23505') {
      return { error: 'Another lead already uses that email address.' };
    }
    return { error: `Could not save: ${m}` };
  }
  await logEvent(leadId, 'edited', 'Details updated by Hamas');
  refresh();
  return { ok: 'Saved.' };
}

/** Move a lead to any stage. Used by the stage changer and the Won / Lost buttons. */
export async function changeStage(leadId: number, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const stage = str(fd, 'stage');
  const reason = str(fd, 'reason').slice(0, 500);
  if (!STAGES.some((s) => s.id === stage)) return { error: 'Pick a stage.' };
  const lead = await getLead(leadId);
  if (!lead) return { error: 'Lead not found.' };
  if (lead.stage === stage && !reason) return { error: `This lead is already "${stageLabel(stage)}".` };

  try {
    if (stage === 'do_not_contact') {
      await stopContact(leadId, lead.email, reason || 'Marked by Hamas');
    } else {
      await setStage(leadId, stage, reason);
      if (stage === 'lost') {
        await q('UPDATE leads SET lost_reason = $2, next_followup_at = NULL WHERE id = $1', [leadId, reason || null]);
      } else if (stage === 'won') {
        await q('UPDATE leads SET next_followup_at = NULL WHERE id = $1', [leadId]);
      }
    }
  } catch (e) {
    return { error: `Could not change the stage: ${errMsg(e)}` };
  }
  refresh();
  return { ok: `Moved to "${stageLabel(stage)}".` };
}

async function stopContact(leadId: number, email: string | null, reason: string) {
  if (email) await suppress(email, reason);
  await setStage(leadId, 'do_not_contact', reason);
  await q('UPDATE leads SET next_followup_at = NULL WHERE id = $1', [leadId]);
  await q("UPDATE messages SET status = 'discarded' WHERE lead_id = $1 AND status IN ('pending_approval','approved')", [
    leadId,
  ]);
}

export async function doNotContact(leadId: number, _: ActionState, _fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const lead = await getLead(leadId);
  if (!lead) return { error: 'Lead not found.' };
  try {
    await stopContact(leadId, lead.email, 'Marked by Hamas');
  } catch (e) {
    return { error: errMsg(e) };
  }
  refresh();
  return {
    ok: lead.email
      ? `${lead.email} is on the do-not-contact list. Waiting emails were cancelled.`
      : 'Marked "Do not contact".',
  };
}

export async function writeFirstEmail(leadId: number, _: ActionState, _fd: FormData): Promise<ActionState> {
  await requireAdmin();
  try {
    const id = await draftFirstEmail(leadId);
    const m = await q1<{ status: string }>('SELECT status FROM messages WHERE id = $1', [id]);
    refresh();
    return {
      ok:
        m?.status === 'pending_approval'
          ? 'First email written. Check it below and approve it.'
          : 'First email written and approved. It goes out in the next send run, or press "Send now".',
    };
  } catch (e) {
    return { error: `Could not write the email: ${errMsg(e)}` };
  }
}

/** Approve / approve & send / discard / send one message. */
export async function messageAction(messageId: number, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const intent = str(fd, 'intent');
  const msg = await q1<Pick<Message, 'id' | 'status' | 'lead_id'>>(
    'SELECT id, status, lead_id FROM messages WHERE id = $1',
    [messageId],
  );
  if (!msg) return { error: 'That email no longer exists.' };

  const edits: { subject?: string; body?: string } = {};
  if (fd.has('subject')) edits.subject = str(fd, 'subject');
  if (fd.has('body')) edits.body = String(fd.get('body') ?? '').trim();

  try {
    if (intent === 'discard') {
      await discardMessage(messageId);
      refresh();
      return { ok: 'Discarded.' };
    }
    if (intent === 'approve' || intent === 'approve_send') {
      if (msg.status !== 'pending_approval') return { error: 'This email is no longer waiting for approval.' };
      if (edits.subject === '' || edits.body === '') return { error: 'Subject and message cannot be empty.' };
      await approveMessage(messageId, edits);
      if (intent === 'approve') {
        refresh();
        return { ok: 'Approved. It goes out in the next send run.' };
      }
    } else if (intent === 'send') {
      if (msg.status !== 'approved') return { error: 'Only approved emails can be sent.' };
    } else {
      return { error: 'Unknown action.' };
    }
    const res = await sendMessageNow(messageId);
    refresh();
    if (!res.ok) return { error: `Not sent: ${res.error || 'unknown error'}` };
    return { ok: 'Sent.' };
  } catch (e) {
    refresh();
    return { error: errMsg(e) };
  }
}

export async function replyMyself(leadId: number, _: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const subject = str(fd, 'subject');
  const body = String(fd.get('body') ?? '').trim();
  if (!subject || !body) return { error: 'Write a subject and a message.' };
  try {
    const res = await sendManualEmail(leadId, subject, body);
    refresh();
    if (!res.ok) return { error: `Not sent: ${res.error || 'unknown error'}` };
    return { ok: 'Your email was sent.' };
  } catch (e) {
    return { error: errMsg(e) };
  }
}

export async function handOverNow(leadId: number, _: ActionState, _fd: FormData): Promise<ActionState> {
  await requireAdmin();
  try {
    await handOver(leadId, 'Manual');
  } catch (e) {
    return { error: `Could not hand over: ${errMsg(e)}` };
  }
  refresh();
  return { ok: 'Handed over to you. It now shows on "Ready for you".' };
}
