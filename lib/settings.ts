import { decrypt, encrypt } from './crypto';
import { q } from './db';

/** Every setting, with its default. Secrets are stored encrypted. */
export const DEFAULTS = {
  // Identity
  business_name: 'ClearDesk',
  tagline: 'Your paperwork, handled.',
  sender_name: 'Hamas Akram',
  gmail_address: 'hamasakram234@gmail.com',
  handover_email: 'hamasakram234@gmail.com',
  whatsapp: '+923054494946',
  business_address: '',
  site_url: '',

  // Secrets (entered by Hamas on the Settings page)
  gmail_app_password: '',
  anthropic_api_key: '',
  google_places_key: '',

  // Outreach behaviour
  daily_send_cap: '25',
  require_approval_first: 'true',
  require_approval_followup: 'true',
  ai_auto_reply: 'true',
  max_followups: '2',
  followup_gap_days: '4',
  auto_search_enabled: 'true',
  auto_draft_enabled: 'true',
  min_score_to_draft: '40',
  target_countries: 'US,GB,MY,KW',
  target_categories:
    'small_business,ecommerce,freelancers,clinics,education,restaurants,printing,agencies',

  // AI
  claude_model_writer: 'claude-sonnet-5-5',
  claude_model_fast: 'claude-haiku-5-5',
  ai_rules:
    'Never quote or discuss prices; say Hamas will share a quote personally. Never agree terms, deadlines or contracts. ' +
    'Be warm, short and plain-spoken. Offer a quick WhatsApp chat or call with Hamas. Do not name existing clients; ' +
    'describe them only as "an education platform in Malaysia" and "a printing and packaging business in Pakistan".',
  email_signature: 'Hamas Akram\nClearDesk — bookkeeping, accounts & paperwork management\nWhatsApp: +92 305 4494946',

  // Internal state
  imap_last_uid: '0',
  auto_search_cursor: '0',
} as const;

export type SettingKey = keyof typeof DEFAULTS;
export type Settings = { [K in SettingKey]: string };

export const SECRET_KEYS: SettingKey[] = ['gmail_app_password', 'anthropic_api_key', 'google_places_key'];

export async function getSettings(): Promise<Settings> {
  const rows = await q<{ key: string; value: string | null }>('SELECT key, value FROM settings');
  const out = { ...DEFAULTS } as Settings;
  for (const r of rows) {
    if (!(r.key in DEFAULTS) || r.value == null) continue;
    let v = r.value;
    if (SECRET_KEYS.includes(r.key as SettingKey)) {
      try {
        v = decrypt(v);
      } catch {
        v = '';
      }
    }
    (out as any)[r.key] = v;
  }
  return out;
}

export async function setSetting(key: SettingKey, value: string) {
  const v = SECRET_KEYS.includes(key) && value ? encrypt(value) : value;
  await q(
    `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [key, v],
  );
}

export async function setSettings(values: Partial<Settings>) {
  for (const [k, v] of Object.entries(values)) {
    if (v !== undefined) await setSetting(k as SettingKey, v);
  }
}

export const bool = (v: string) => v === 'true' || v === '1' || v === 'on';
export const num = (v: string, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
