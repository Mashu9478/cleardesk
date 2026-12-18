import { headers } from 'next/headers';
import { q, q1 } from './db';
import { token } from './crypto';
import { getSettings } from './settings';

/* ------------------------------------------------------------------ types */

export type Client = {
  id: number;
  lead_id: number | null;
  name: string;
  business_name: string | null;
  email: string;
  phone: string | null;
  country: string | null;
  currency: string;
  services: string | null;
  status: string;
  notes: string | null;
  has_password: boolean;
  invite_token: string | null;
  invite_expires: Date | string | null;
  invite_valid: boolean;
  created_at: Date | string;
};

/** timestamptz columns come back from the Neon driver as Date objects. */
export type Stamp = Date | string;

/** Every client column except the password hash. */
export const CLIENT_COLS = `id, lead_id, name, business_name, email, phone, country, currency, services, status, notes,
  (password_hash IS NOT NULL) AS has_password, invite_token, invite_expires,
  (invite_token IS NOT NULL AND invite_expires > now()) AS invite_valid, created_at`;

export type Task = {
  id: number;
  client_id: number;
  title: string;
  details: string | null;
  due_date: string | null; // YYYY-MM-DD
  status: 'pending' | 'in_progress' | 'done';
  repeat: 'none' | 'weekly' | 'monthly';
  done_at: Stamp | null;
  created_at: Stamp;
  overdue: boolean;
};

export const TASK_COLS = `id, client_id, title, details, to_char(due_date, 'YYYY-MM-DD') AS due_date, status, repeat,
  done_at, created_at, (status <> 'done' AND due_date IS NOT NULL AND due_date < CURRENT_DATE) AS overdue`;

export type DocMeta = {
  id: number;
  client_id: number;
  filename: string;
  mime: string | null;
  size: number | null;
  uploaded_by: 'client' | 'admin';
  note: string | null;
  created_at: Stamp;
};

export const DOC_COLS = 'id, client_id, filename, mime, size, uploaded_by, note, created_at';

export type LedgerEntry = {
  id: number;
  client_id: number;
  entry_date: string; // YYYY-MM-DD
  kind: 'income' | 'expense';
  category: string | null;
  description: string | null;
  amount: string;
  created_at: Stamp;
};

export const LEDGER_COLS = `id, client_id, to_char(entry_date, 'YYYY-MM-DD') AS entry_date, kind, category, description,
  amount::text AS amount, created_at`;

export type ReportMeta = {
  id: number;
  client_id: number;
  period: string;
  notes: string | null;
  created_at: Stamp;
  size: number;
};

export const TASK_STATUS: Record<string, { label: string; tone: string }> = {
  pending: { label: 'Pending', tone: 'amber' },
  in_progress: { label: 'In progress', tone: 'blue' },
  done: { label: 'Done', tone: 'green' },
};
export const REPEAT_LABEL: Record<string, string> = { none: 'One-off', weekly: 'Every week', monthly: 'Every month' };
export const CLIENT_STATUS: Record<string, { label: string; tone: string }> = {
  active: { label: 'Active', tone: 'green' },
  paused: { label: 'Paused', tone: 'amber' },
  archived: { label: 'Archived', tone: 'grey' },
};

export const stampMs = (d: Stamp | null | undefined) => (d ? new Date(d).getTime() : 0);

export const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;

/* -------------------------------------------------------------- formatting */

/** Format a YYYY-MM-DD date string without any timezone shift. */
export function fmtDay(d: string | null | undefined) {
  if (!d) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d);
  if (!m) return d;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function fmtSize(bytes: number | null | undefined) {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export const isPeriod = (p: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(p);

/** Current month as YYYY-MM (Pakistan time, where Hamas works). */
export function currentMonth() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit' })
    .formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  return `${y}-${m}`;
}

export function monthLabel(period: string) {
  if (!isPeriod(period)) return period;
  const [y, m] = period.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** First day of the month and first day of the next month, both YYYY-MM-DD. */
export function monthRange(period: string) {
  const [y, m] = period.split('-').map(Number);
  const start = `${period}-01`;
  const n = new Date(Date.UTC(y, m, 1));
  const next = `${n.getUTCFullYear()}-${String(n.getUTCMonth() + 1).padStart(2, '0')}-01`;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { start, next, end: `${period}-${String(last).padStart(2, '0')}` };
}

/** Previous `count` months (newest first), for month pickers. */
export function recentMonths(count = 12, from = currentMonth()) {
  const [y, m] = from.split('-').map(Number);
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}

/* ------------------------------------------------------------------ queries */

export async function getClient(id: number) {
  return q1<Client>(`SELECT ${CLIENT_COLS} FROM clients WHERE id = $1`, [id]);
}

export async function listTasks(clientId: number) {
  return q<Task>(
    `SELECT ${TASK_COLS} FROM tasks WHERE client_id = $1
     ORDER BY (status = 'done'), due_date ASC NULLS LAST, done_at DESC NULLS LAST, id DESC`,
    [clientId],
  );
}

export async function listDocs(clientId: number, limit = 500) {
  return q<DocMeta>(`SELECT ${DOC_COLS} FROM documents WHERE client_id = $1 ORDER BY created_at DESC LIMIT $2`, [
    clientId,
    limit,
  ]);
}

export async function listReports(clientId: number) {
  return q<ReportMeta>(
    `SELECT id, client_id, period, notes, created_at, (length(pdf_b64) * 3 / 4)::int AS size
     FROM reports WHERE client_id = $1 ORDER BY period DESC`,
    [clientId],
  );
}

export async function listLedger(clientId: number, period: string) {
  const r = monthRange(period);
  return q<LedgerEntry>(
    `SELECT ${LEDGER_COLS} FROM ledger
     WHERE client_id = $1 AND entry_date >= $2::date AND entry_date < $3::date
     ORDER BY entry_date, id`,
    [clientId, r.start, r.next],
  );
}

export async function ledgerTotals(clientId: number, period: string) {
  const r = monthRange(period);
  const row = await q1<{ income: string; expense: string; n: number }>(
    `SELECT COALESCE(sum(amount) FILTER (WHERE kind = 'income'), 0)::text AS income,
            COALESCE(sum(amount) FILTER (WHERE kind = 'expense'), 0)::text AS expense,
            count(*)::int AS n
     FROM ledger WHERE client_id = $1 AND entry_date >= $2::date AND entry_date < $3::date`,
    [clientId, r.start, r.next],
  );
  const income = Number(row?.income ?? 0);
  const expense = Number(row?.expense ?? 0);
  return { income, expense, net: income - expense, count: row?.n ?? 0 };
}

/**
 * Change a task's status. Marking a repeating task done creates the next one
 * (due date + 1 week / + 1 month). Scoped to the client for safety.
 */
export async function setTaskStatus(taskId: number, clientId: number, status: Task['status']) {
  if (status === 'done') {
    const done = await q1<{ id: number }>(
      `UPDATE tasks SET status = 'done', done_at = now()
       WHERE id = $1 AND client_id = $2 AND status <> 'done' RETURNING id`,
      [taskId, clientId],
    );
    if (done) {
      await q(
        `INSERT INTO tasks (client_id, title, details, due_date, status, repeat)
         SELECT client_id, title, details,
                (COALESCE(due_date, CURRENT_DATE) + CASE repeat WHEN 'weekly' THEN interval '1 week' ELSE interval '1 month' END)::date,
                'pending', repeat
         FROM tasks WHERE id = $1 AND repeat IN ('weekly', 'monthly')`,
        [taskId],
      );
    }
    return;
  }
  await q(`UPDATE tasks SET status = $3, done_at = NULL WHERE id = $1 AND client_id = $2`, [taskId, clientId, status]);
}

/** Validate and store an uploaded file as base64 in documents. */
export async function saveUpload(
  clientId: number,
  file: FormDataEntryValue | null,
  by: 'client' | 'admin',
  note: string,
): Promise<{ ok: true; id: number } | { ok: false; error: string }> {
  if (!file || typeof file === 'string' || file.size === 0) return { ok: false, error: 'Choose a file to upload.' };
  if (file.size > MAX_UPLOAD_BYTES) return { ok: false, error: 'That file is larger than 3 MB. Please send a smaller copy.' };
  const name = (file.name || 'document').split(/[\\/]/).pop()!.replace(/[\u0000-\u001f]/g, '').slice(0, 200) || 'document';
  const buf = Buffer.from(await file.arrayBuffer());
  const row = await q1<{ id: number }>(
    `INSERT INTO documents (client_id, filename, mime, size, data_b64, uploaded_by, note)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [clientId, name, file.type || 'application/octet-stream', buf.length, buf.toString('base64'), by, note.slice(0, 1000) || null],
  );
  return { ok: true, id: row!.id };
}

/* ------------------------------------------------------------------ invites */

/** Public base URL: settings.site_url, else Vercel production URL, else the request host. */
export async function siteOrigin() {
  try {
    const s = await getSettings();
    if (s.site_url) return s.site_url.replace(/\/+$/, '');
  } catch {
    /* fall through */
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  const h = await headers();
  const host = h.get('x-forwarded-host') || h.get('host') || 'localhost:3000';
  const proto = h.get('x-forwarded-proto') || (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}

/** Create a fresh 7-day invite token for a client and return it. */
export async function issueInvite(clientId: number) {
  const t = token(24);
  await q(`UPDATE clients SET invite_token = $2, invite_expires = now() + interval '7 days' WHERE id = $1`, [clientId, t]);
  return t;
}

export async function inviteUrl(t: string) {
  return `${await siteOrigin()}/portal/invite/${t}`;
}

/** Content-Disposition header with an ASCII fallback and a UTF-8 filename. */
export function contentDisposition(filename: string, inline = false) {
  const ascii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_') || 'download';
  return `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}
