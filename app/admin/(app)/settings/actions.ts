'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { CATEGORIES, COUNTRIES } from '@/lib/constants';
import { SECRET_KEYS, setSettings, type SettingKey, type Settings } from '@/lib/settings';
import { sendTestEmail } from '@/lib/outreach';
import type { ActionState } from '@/components/admin/types';
import { errMsg } from '@/components/admin/helpers';

const TEXT_KEYS: SettingKey[] = [
  'business_name',
  'tagline',
  'sender_name',
  'whatsapp',
  'handover_email',
  'business_address',
  'site_url',
  'gmail_address',
  'claude_model_writer',
  'claude_model_fast',
  'ai_rules',
  'email_signature',
];

const BOOL_KEYS: SettingKey[] = [
  'require_approval_first',
  'require_approval_followup',
  'ai_auto_reply',
  'auto_search_enabled',
  'auto_draft_enabled',
];

/** [key, label, min, max] */
const NUM_KEYS: [SettingKey, string, number, number][] = [
  ['daily_send_cap', 'Emails per day', 0, 500],
  ['max_followups', 'Number of follow-ups', 0, 5],
  ['followup_gap_days', 'Days between follow-ups', 1, 60],
  ['min_score_to_draft', 'Lowest score to write to', 0, 100],
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function saveSettings(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const intent = String(fd.get('intent') ?? 'save');
  const out: Partial<Settings> = {};

  for (const k of TEXT_KEYS) {
    if (!fd.has(k)) continue;
    const raw = String(fd.get(k) ?? '');
    // Multi-line fields keep their line breaks; trim only the ends.
    out[k] = raw.replace(/\r\n/g, '\n').trim();
  }
  for (const k of BOOL_KEYS) out[k] = fd.get(k) ? 'true' : 'false';

  for (const [k, label, min, max] of NUM_KEYS) {
    const raw = String(fd.get(k) ?? '').trim();
    const n = Number(raw);
    if (raw === '' || !Number.isInteger(n) || n < min || n > max) {
      return { error: `${label} must be a whole number from ${min} to ${max}.` };
    }
    out[k] = String(n);
  }

  const countries = fd.getAll('target_countries').map(String).filter((c) => COUNTRIES[c]);
  const categories = fd.getAll('target_categories').map(String).filter((c) => CATEGORIES[c]);
  if (!countries.length) return { error: 'Tick at least one target country.' };
  if (!categories.length) return { error: 'Tick at least one client type.' };
  out.target_countries = countries.join(',');
  out.target_categories = categories.join(',');

  if (out.gmail_address && !EMAIL_RE.test(out.gmail_address)) return { error: 'The Gmail address does not look right.' };
  if (out.handover_email && !EMAIL_RE.test(out.handover_email)) {
    return { error: 'The hand-over email address does not look right.' };
  }
  if (out.gmail_address) out.gmail_address = out.gmail_address.toLowerCase();
  if (out.site_url) {
    if (!/^https?:\/\//i.test(out.site_url)) out.site_url = `https://${out.site_url}`;
    out.site_url = out.site_url.replace(/\/+$/, '');
  }
  if (!out.business_name) return { error: 'The business name cannot be empty.' };
  if (!out.sender_name) return { error: 'The sender name cannot be empty.' };

  // Secrets: empty box = keep what is saved; "Remove" ticked = clear it.
  for (const k of SECRET_KEYS) {
    if (fd.get(`remove_${k}`)) {
      out[k] = '';
      continue;
    }
    let v = String(fd.get(k) ?? '').trim();
    if (k === 'gmail_app_password') v = v.replace(/\s+/g, ''); // Google shows it as 4 groups of 4
    if (v) out[k] = v;
  }
  if (out.gmail_app_password && out.gmail_app_password.length !== 16) {
    return { error: 'A Gmail app password has exactly 16 letters. Please copy it again.' };
  }

  try {
    await setSettings(out);
  } catch (e) {
    return { error: `Could not save: ${errMsg(e)}` };
  }
  revalidatePath('/admin', 'layout');

  if (intent === 'test') {
    try {
      const r = await sendTestEmail();
      if (!r.ok) return { error: `Settings saved, but the test email failed: ${r.error || 'unknown error'}` };
      return { ok: 'Settings saved and a test email was sent to your own address. Check your inbox (and Spam).' };
    } catch (e) {
      return { error: `Settings saved, but the test email failed: ${errMsg(e)}` };
    }
  }
  return { ok: 'Saved.' };
}
