'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { q, q1 } from '@/lib/db';
import { getLead, logEvent, setStage } from '@/lib/leads';
import { getSettings } from '@/lib/settings';
import { sendSystemEmail } from '@/lib/outreach';
import { buildMonthlyReport } from '@/lib/reports';
import { inviteUrl, isPeriod, issueInvite, monthLabel, saveUpload, setTaskStatus } from '@/lib/clients';

export type FormState = { ok?: string; error?: string };

const str = (f: FormData, k: string, max = 2000) => String(f.get(k) ?? '').trim().slice(0, max);
const int = (f: FormData, k: string) => {
  const n = Number(f.get(k));
  return Number.isInteger(n) && n > 0 ? n : 0;
};
const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
const COUNTRY_OK = ['US', 'GB', 'MY', 'KW', 'PK'];

function refresh(clientId?: number) {
  revalidatePath('/admin/clients');
  if (clientId) revalidatePath(`/admin/clients/${clientId}`);
  revalidatePath('/portal', 'layout');
}

async function clientExists(id: number) {
  return !!id && !!(await q1('SELECT 1 FROM clients WHERE id = $1', [id]));
}

/* ------------------------------------------------------------ client details */

function readClientForm(form: FormData) {
  const country = str(form, 'country', 4).toUpperCase();
  const currency = str(form, 'currency', 3).toUpperCase();
  return {
    name: str(form, 'name', 150),
    business_name: str(form, 'business_name', 200) || null,
    email: str(form, 'email', 200).toLowerCase(),
    phone: str(form, 'phone', 40) || null,
    country: COUNTRY_OK.includes(country) ? country : null,
    currency: /^[A-Z]{3}$/.test(currency) ? currency : 'USD',
    services: str(form, 'services', 4000) || null,
    notes: str(form, 'notes', 8000) || null,
  };
}

function validate(c: ReturnType<typeof readClientForm>): string | null {
  if (c.name.length < 2) return 'Enter the client’s name.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c.email)) return 'Enter a valid email (the client signs in with it).';
  return null;
}

const isUnique = (e: unknown) => (e as { code?: string })?.code === '23505' || /duplicate key/i.test(String(e));

export async function createClient(_: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const c = readClientForm(form);
  const err = validate(c);
  if (err) return { error: err };
  const leadId = int(form, 'lead_id');
  const lead = leadId ? await getLead(leadId) : null;

  let id: number;
  try {
    const row = await q1<{ id: number }>(
      `INSERT INTO clients (lead_id, name, business_name, email, phone, country, currency, services, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [lead?.id ?? null, c.name, c.business_name, c.email, c.phone, c.country, c.currency, c.services, c.notes],
    );
    id = row!.id;
  } catch (e) {
    if (isUnique(e)) return { error: 'A client with this email already exists.' };
    throw e;
  }

  if (lead) {
    await q('UPDATE leads SET client_id = $2, updated_at = now() WHERE id = $1', [lead.id, id]);
    if (lead.stage !== 'won') await setStage(lead.id, 'won', 'became a client');
    await logEvent(lead.id, 'client_created', `Client #${id}`);
    revalidatePath(`/admin/leads/${lead.id}`);
    revalidatePath('/admin/leads');
  }
  refresh(id);
  redirect(`/admin/clients/${id}?tab=access&new=1`);
}

export async function updateClient(_: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const id = int(form, 'id');
  if (!(await clientExists(id))) return { error: 'Client not found.' };
  const c = readClientForm(form);
  const err = validate(c);
  if (err) return { error: err };
  try {
    await q(
      `UPDATE clients SET name = $2, business_name = $3, email = $4, phone = $5, country = $6, currency = $7,
         services = $8, notes = $9 WHERE id = $1`,
      [id, c.name, c.business_name, c.email, c.phone, c.country, c.currency, c.services, c.notes],
    );
  } catch (e) {
    if (isUnique(e)) return { error: 'Another client already uses this email.' };
    throw e;
  }
  refresh(id);
  redirect(`/admin/clients/${id}`);
}

export async function setClientStatus(form: FormData) {
  await requireAdmin();
  const id = int(form, 'client_id');
  const status = str(form, 'status', 20);
  if (!['active', 'paused', 'archived'].includes(status)) return;
  await q('UPDATE clients SET status = $2 WHERE id = $1', [id, status]);
  refresh(id);
}

/* ------------------------------------------------------------------- tasks */

function readTask(form: FormData) {
  const due = str(form, 'due_date', 10);
  const repeat = str(form, 'repeat', 10);
  return {
    title: str(form, 'title', 300),
    details: str(form, 'details', 4000) || null,
    due_date: isDay(due) ? due : null,
    repeat: ['weekly', 'monthly'].includes(repeat) ? repeat : 'none',
  };
}

export async function addTask(form: FormData) {
  await requireAdmin();
  const cid = int(form, 'client_id');
  const t = readTask(form);
  if (!t.title || !(await clientExists(cid))) return;
  await q('INSERT INTO tasks (client_id, title, details, due_date, repeat) VALUES ($1, $2, $3, $4::date, $5)', [
    cid,
    t.title,
    t.details,
    t.due_date,
    t.repeat,
  ]);
  refresh(cid);
}

export async function updateTask(form: FormData) {
  await requireAdmin();
  const cid = int(form, 'client_id');
  const id = int(form, 'id');
  const t = readTask(form);
  if (t.title) {
    await q(
      'UPDATE tasks SET title = $3, details = $4, due_date = $5::date, repeat = $6 WHERE id = $1 AND client_id = $2',
      [id, cid, t.title, t.details, t.due_date, t.repeat],
    );
  }
  refresh(cid);
  redirect(`/admin/clients/${cid}?tab=tasks`);
}

export async function changeTaskStatus(form: FormData) {
  await requireAdmin();
  const cid = int(form, 'client_id');
  const id = int(form, 'id');
  const status = str(form, 'status', 20);
  if (!['pending', 'in_progress', 'done'].includes(status)) return;
  await setTaskStatus(id, cid, status as 'pending' | 'in_progress' | 'done');
  refresh(cid);
}

export async function deleteTask(form: FormData) {
  await requireAdmin();
  const cid = int(form, 'client_id');
  await q('DELETE FROM tasks WHERE id = $1 AND client_id = $2', [int(form, 'id'), cid]);
  refresh(cid);
}

/* --------------------------------------------------------------- documents */

export async function adminUpload(_: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const cid = int(form, 'client_id');
  if (!(await clientExists(cid))) return { error: 'Client not found.' };
  const r = await saveUpload(cid, form.get('file'), 'admin', str(form, 'note', 1000));
  if (!r.ok) return { error: r.error };
  refresh(cid);
  return { ok: 'Uploaded. The client can see it in their documents now.' };
}

export async function deleteDocument(form: FormData) {
  await requireAdmin();
  const cid = int(form, 'client_id');
  await q('DELETE FROM documents WHERE id = $1 AND client_id = $2', [int(form, 'id'), cid]);
  refresh(cid);
}

/* ------------------------------------------------------------------ ledger */

export async function addLedger(_: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const cid = int(form, 'client_id');
  if (!(await clientExists(cid))) return { error: 'Client not found.' };
  const date = str(form, 'entry_date', 10);
  const kind = str(form, 'kind', 10);
  const amount = Number(str(form, 'amount', 30).replace(/[,\s]/g, ''));
  if (!isDay(date)) return { error: 'Choose a date.' };
  if (!['income', 'expense'].includes(kind)) return { error: 'Choose income or expense.' };
  if (!Number.isFinite(amount) || amount <= 0 || amount >= 1e12) return { error: 'Enter an amount above zero.' };
  await q(
    'INSERT INTO ledger (client_id, entry_date, kind, category, description, amount) VALUES ($1, $2::date, $3, $4, $5, $6)',
    [cid, date, kind, str(form, 'category', 100) || null, str(form, 'description', 500) || null, amount.toFixed(2)],
  );
  refresh(cid);
  return { ok: `Added ${kind} entry for ${date}.` };
}

export async function deleteLedger(form: FormData) {
  await requireAdmin();
  const cid = int(form, 'client_id');
  await q('DELETE FROM ledger WHERE id = $1 AND client_id = $2', [int(form, 'id'), cid]);
  refresh(cid);
}

/* ----------------------------------------------------------------- reports */

export async function generateReport(_: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const cid = int(form, 'client_id');
  const period = str(form, 'period', 7);
  const notes = str(form, 'notes', 4000) || null;
  if (!isPeriod(period)) return { error: 'Choose a month.' };
  if (!(await clientExists(cid))) return { error: 'Client not found.' };
  try {
    const pdf = await buildMonthlyReport(cid, period, notes);
    await q(
      `INSERT INTO reports (client_id, period, notes, pdf_b64) VALUES ($1, $2, $3, $4)
       ON CONFLICT (client_id, period) DO UPDATE SET notes = EXCLUDED.notes, pdf_b64 = EXCLUDED.pdf_b64, created_at = now()`,
      [cid, period, notes, Buffer.from(pdf).toString('base64')],
    );
  } catch (e) {
    console.error('generateReport failed', e);
    return { error: `Could not build the report: ${e instanceof Error ? e.message : 'unknown error'}` };
  }
  refresh(cid);
  return { ok: `Report for ${monthLabel(period)} is ready. The client can download it now.` };
}

export async function deleteReport(form: FormData) {
  await requireAdmin();
  const cid = int(form, 'client_id');
  await q('DELETE FROM reports WHERE id = $1 AND client_id = $2', [int(form, 'id'), cid]);
  refresh(cid);
}

/* ------------------------------------------------------------------ access */

export async function createInvite(form: FormData) {
  await requireAdmin();
  const cid = int(form, 'client_id');
  if (!(await clientExists(cid))) return;
  await issueInvite(cid);
  refresh(cid);
}

export async function resetPassword(form: FormData) {
  await requireAdmin();
  const cid = int(form, 'client_id');
  if (!(await clientExists(cid))) return;
  await q('UPDATE clients SET password_hash = NULL WHERE id = $1', [cid]);
  await issueInvite(cid);
  refresh(cid);
}

export async function emailInvite(_: FormState, form: FormData): Promise<FormState> {
  await requireAdmin();
  const cid = int(form, 'client_id');
  const c = await q1<{ name: string; email: string; business_name: string | null; token: string | null }>(
    `SELECT name, email, business_name,
            CASE WHEN invite_expires > now() THEN invite_token END AS token
     FROM clients WHERE id = $1`,
    [cid],
  );
  if (!c) return { error: 'Client not found.' };
  const t = c.token || (await issueInvite(cid));
  const url = await inviteUrl(t);
  let signature = 'Hamas Akram\nClearDesk';
  let brand = 'ClearDesk';
  try {
    const s = await getSettings();
    signature = s.email_signature || signature;
    brand = s.business_name || brand;
  } catch {
    /* defaults */
  }
  const first = c.name.split(/\s+/)[0];
  const body = [
    `Hi ${first},`,
    '',
    `Your ${brand} client area is ready${c.business_name ? ` for ${c.business_name}` : ''}. It is where you can see every task we are handling for you (done and pending), upload and download documents, and get your monthly reports.`,
    '',
    'To get started, open this link and choose a password:',
    url,
    '',
    `The link works for 7 days. After that you can sign in any time with your email (${c.email}) and your password.`,
    '',
    'If you have any questions, just reply to this email.',
    '',
    signature,
  ].join('\n');

  try {
    const r = await sendSystemEmail(c.email, `Your ${brand} client area is ready`, body);
    if (!r?.ok) return { error: `Email not sent: ${r?.error || 'unknown error'}. You can copy the link and send it on WhatsApp instead.` };
  } catch (e) {
    return {
      error: `Email not sent (${e instanceof Error ? e.message : 'Gmail is not set up yet'}). Copy the link and send it on WhatsApp instead.`,
    };
  }
  refresh(cid);
  return { ok: `Invite emailed to ${c.email}.` };
}
