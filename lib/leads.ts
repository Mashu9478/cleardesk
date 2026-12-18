import { q, q1 } from './db';
import { token } from './crypto';

export type Lead = {
  id: number;
  created_at: string;
  updated_at: string;
  name: string;
  contact_name: string | null;
  category: string | null;
  country: string | null;
  city: string | null;
  address: string | null;
  website: string | null;
  email: string | null;
  phone: string | null;
  source: string;
  source_ref: string | null;
  search_id: number | null;
  score: number;
  score_reasons: string[];
  stage: string;
  reply_category: string | null;
  notes: string | null;
  lost_reason: string | null;
  unsubscribe_token: string | null;
  followups_sent: number;
  next_followup_at: string | null;
  last_contacted_at: string | null;
  last_reply_at: string | null;
  handed_over_at: string | null;
  won_at: string | null;
  lost_at: string | null;
  handover_summary: string | null;
  client_id: number | null;
};

export type Message = {
  id: number;
  lead_id: number;
  direction: 'out' | 'in';
  kind: 'first' | 'followup' | 'ai_reply' | 'manual' | 'inbound';
  status: 'pending_approval' | 'approved' | 'sent' | 'failed' | 'received' | 'discarded';
  subject: string | null;
  body: string | null;
  message_id: string | null;
  in_reply_to: string | null;
  from_addr: string | null;
  to_addr: string | null;
  category: string | null;
  ai_summary: string | null;
  error: string | null;
  created_at: string;
  sent_at: string | null;
};

export async function getLead(id: number) {
  return q1<Lead>('SELECT * FROM leads WHERE id = $1', [id]);
}

export async function logEvent(leadId: number, type: string, detail = '') {
  await q('INSERT INTO events (lead_id, type, detail) VALUES ($1, $2, $3)', [leadId, type, detail]);
}

/** Move a lead to a stage, stamp the matching date column and record it in the history. */
export async function setStage(leadId: number, stage: string, detail = '') {
  const stamp: Record<string, string> = {
    contacted: ', last_contacted_at = COALESCE(last_contacted_at, now())',
    ready: ', handed_over_at = now()',
    won: ', won_at = now()',
    lost: ', lost_at = now()',
  };
  await q(`UPDATE leads SET stage = $2, updated_at = now() ${stamp[stage] ?? ''} WHERE id = $1`, [leadId, stage]);
  await logEvent(leadId, 'stage', `${stage}${detail ? ': ' + detail : ''}`);
}

export async function isSuppressed(email: string | null | undefined) {
  if (!email) return true;
  const r = await q1('SELECT 1 FROM suppression WHERE email = lower($1)', [email]);
  return !!r;
}

export async function suppress(email: string, reason: string) {
  await q('INSERT INTO suppression (email, reason) VALUES (lower($1), $2) ON CONFLICT DO NOTHING', [email, reason]);
  await q(
    "UPDATE leads SET stage = 'do_not_contact', next_followup_at = NULL, updated_at = now() WHERE lower(email) = lower($1)",
    [email],
  );
  await q(
    "UPDATE messages SET status = 'discarded' WHERE status IN ('pending_approval','approved') AND lower(to_addr) = lower($1)",
    [email],
  );
}

export type NewLead = {
  name: string;
  contact_name?: string | null;
  category?: string | null;
  country?: string | null;
  city?: string | null;
  address?: string | null;
  website?: string | null;
  email?: string | null;
  phone?: string | null;
  source: string;
  source_ref?: string | null;
  search_id?: number | null;
  score?: number;
  score_reasons?: string[];
  notes?: string | null;
};

/** Insert a lead; returns its id, or null if it already exists (same email or same source record). */
export async function insertLead(l: NewLead): Promise<number | null> {
  const email = l.email?.trim().toLowerCase() || null;
  const row = await q1<{ id: number }>(
    `INSERT INTO leads (name, contact_name, category, country, city, address, website, email, phone,
       source, source_ref, search_id, score, score_reasons, notes, unsubscribe_token)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15,$16)
     ON CONFLICT DO NOTHING RETURNING id`,
    [
      l.name.slice(0, 200),
      l.contact_name ?? null,
      l.category ?? null,
      l.country ?? null,
      l.city ?? null,
      l.address ?? null,
      l.website ?? null,
      email,
      l.phone ?? null,
      l.source,
      l.source_ref ?? null,
      l.search_id ?? null,
      l.score ?? 0,
      JSON.stringify(l.score_reasons ?? []),
      l.notes ?? null,
      token(18),
    ],
  );
  if (row) await logEvent(row.id, 'created', l.source);
  return row?.id ?? null;
}
