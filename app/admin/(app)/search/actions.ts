'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { CATEGORIES, COUNTRIES } from '@/lib/constants';
import { insertLead } from '@/lib/leads';
import { runSearch } from '@/lib/outreach';
import { scoreLead } from '@/lib/search/score';
import { cleanEmail } from '@/lib/search/emails';

const back = (kind: 'ok' | 'err', msg: string): never => redirect(`/admin/search?${kind}=${encodeURIComponent(msg)}`);
const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

/** "US", "us", "United States", "UK" → "US"/"GB"; unknown → upper-cased input or null. */
function countryCode(v: string): string | null {
  const t = v.trim();
  if (!t) return null;
  const up = t.toUpperCase();
  if (COUNTRIES[up]) return up;
  if (up === 'UK') return 'GB';
  const byName = Object.entries(COUNTRIES).find(([, c]) => c.name.toLowerCase() === t.toLowerCase());
  return byName ? byName[0] : t.length === 2 ? up : null;
}

function categoryKey(v: string): string | null {
  const t = v.trim().toLowerCase();
  if (!t) return null;
  if (CATEGORIES[t]) return t;
  const hit = Object.entries(CATEGORIES).find(([, c]) => c.label.toLowerCase().includes(t));
  return hit ? hit[0] : null;
}

export async function findLeadsAction(f: FormData) {
  await requireAdmin();
  const typed = str(f, 'city_text');
  let country = str(f, 'country');
  let city = typed;
  if (!typed) {
    const [cc, ...rest] = str(f, 'city_pick').split('|');
    country = cc;
    city = rest.join('|');
  }
  const category = str(f, 'category');
  const source = str(f, 'source') === 'google' ? 'google' : 'osm';
  if (!country || !city) back('err', 'Choose a city from the list, or type one and pick its country.');
  const r = await runSearch({ country, city, category, source });
  revalidatePath('/admin/search');
  revalidatePath('/admin/leads');
  if (r.error) back('err', `Search failed: ${r.error}`);
  back('ok', `Search done in ${city}: ${r.found} businesses found, ${r.added} new leads added.`);
}

export async function addLeadAction(f: FormData) {
  await requireAdmin();
  const name = str(f, 'name');
  if (!name) back('err', 'The business name is required.');
  const rawEmail = str(f, 'email');
  const email = rawEmail ? cleanEmail(rawEmail) ?? (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(rawEmail) ? rawEmail.toLowerCase() : null) : null;
  if (rawEmail && !email) back('err', `"${rawEmail}" doesn't look like an email address.`);
  const website = str(f, 'website') || null;
  const phone = str(f, 'phone') || null;
  const category = categoryKey(str(f, 'category'));
  const { score, reasons } = scoreLead({ email, website, phone, category });
  const id = await insertLead({
    name,
    email,
    website,
    phone,
    country: countryCode(str(f, 'country')),
    city: str(f, 'city') || null,
    category,
    notes: str(f, 'notes') || null,
    source: 'manual',
    score,
    score_reasons: reasons,
  });
  revalidatePath('/admin/leads');
  if (!id) back('err', 'A lead with this email already exists.');
  redirect(`/admin/leads/${id}`);
}

/** Minimal CSV parser: commas, double-quoted fields with "" escapes, CRLF/LF. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',' || ch === ';' || ch === '\t') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c));
}

export async function importCsvAction(f: FormData) {
  await requireAdmin();
  const rows = parseCsv(str(f, 'csv'));
  if (rows.length < 2) back('err', 'Paste a header row and at least one data row.');
  const header = rows[0].map((h) => h.toLowerCase().replace(/[^a-z]/g, ''));
  const col = (r: string[], k: string) => {
    const i = header.indexOf(k);
    return i >= 0 ? (r[i] ?? '').trim() : '';
  };
  if (!header.includes('name')) back('err', 'The header row must include a "name" column.');
  let added = 0;
  let skipped = 0;
  for (const r of rows.slice(1, 1001)) {
    const name = col(r, 'name');
    if (!name) {
      skipped++;
      continue;
    }
    const rawEmail = col(r, 'email');
    const email = rawEmail ? cleanEmail(rawEmail) : null;
    const website = col(r, 'website') || null;
    const phone = col(r, 'phone') || null;
    const category = categoryKey(col(r, 'category'));
    const { score, reasons } = scoreLead({ email, website, phone, category });
    try {
      const id = await insertLead({
        name,
        email,
        website,
        phone,
        country: countryCode(col(r, 'country')),
        city: col(r, 'city') || null,
        category,
        source: 'csv',
        score,
        score_reasons: reasons,
      });
      if (id) added++;
      else skipped++;
    } catch {
      skipped++;
    }
  }
  revalidatePath('/admin/leads');
  revalidatePath('/admin/search');
  back('ok', `CSV import: ${added} leads added, ${skipped} skipped (duplicates, missing name or bad rows).`);
}
