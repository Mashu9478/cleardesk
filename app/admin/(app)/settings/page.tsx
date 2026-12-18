import type { ReactNode } from 'react';
import { requireAdmin } from '@/lib/auth';
import { CATEGORIES, COUNTRIES } from '@/lib/constants';
import { bool, getSettings, type SettingKey, type Settings } from '@/lib/settings';
import { PageHead } from '@/components/ui';
import { ActionForm, SubmitButton } from '@/components/admin/ActionForm';
import { AdminExtraStyles } from '@/components/admin/styles';
import { saveSettings } from './actions';

export const dynamic = 'force-dynamic';

function Text({
  s,
  k,
  label,
  hint,
  type = 'text',
  placeholder,
}: {
  s: Settings;
  k: SettingKey;
  label: string;
  hint?: ReactNode;
  type?: string;
  placeholder?: string;
}) {
  return (
    <div className="field">
      <label htmlFor={k}>{label}</label>
      <input id={k} name={k} type={type} defaultValue={s[k]} placeholder={placeholder} />
      {hint ? <div className="hint">{hint}</div> : null}
    </div>
  );
}

function Area({ s, k, label, hint, rows = 4 }: { s: Settings; k: SettingKey; label: string; hint?: ReactNode; rows?: number }) {
  return (
    <div className="field">
      <label htmlFor={k}>{label}</label>
      <textarea id={k} name={k} defaultValue={s[k]} rows={rows} style={{ minHeight: rows * 24 }} />
      {hint ? <div className="hint">{hint}</div> : null}
    </div>
  );
}

function Num({ s, k, label, hint, min, max }: { s: Settings; k: SettingKey; label: string; hint?: ReactNode; min: number; max: number }) {
  return (
    <div className="field">
      <label htmlFor={k}>{label}</label>
      <input id={k} name={k} type="number" min={min} max={max} step={1} defaultValue={s[k]} required />
      {hint ? <div className="hint">{hint}</div> : null}
    </div>
  );
}

function Toggle({ s, k, label, hint }: { s: Settings; k: SettingKey; label: string; hint?: ReactNode }) {
  return (
    <div className="field">
      <label className="check">
        <input type="checkbox" name={k} value="true" defaultChecked={bool(s[k])} />
        <span>
          {label}
          {hint ? <span className="hint" style={{ display: 'block', marginTop: 1 }}>{hint}</span> : null}
        </span>
      </label>
    </div>
  );
}

/** Password box that never shows the saved value. Empty = keep; "Remove" = clear. */
function Secret({ k, label, isSet, placeholder }: { k: SettingKey; label: string; isSet: boolean; placeholder: string }) {
  return (
    <div className="field">
      <label htmlFor={k}>{label}</label>
      <input
        id={k}
        name={k}
        type="password"
        autoComplete="off"
        spellCheck={false}
        placeholder={isSet ? '••••••••••••  (saved)' : placeholder}
      />
      {isSet ? (
        <div className="row" style={{ gap: 14, marginTop: 4 }}>
          <span className="hint" style={{ margin: 0, color: 'var(--green)', fontWeight: 600 }}>
            Saved ✓ — leave empty to keep
          </span>
          <label className="check" style={{ margin: 0, fontSize: 12.5, fontWeight: 400 }}>
            <input type="checkbox" name={`remove_${k}`} value="1" />
            Remove
          </label>
        </div>
      ) : (
        <div className="hint">Not saved yet.</div>
      )}
    </div>
  );
}

function Section({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <section className="card">
      <h3>{title}</h3>
      {intro ? (
        <p className="hint" style={{ marginTop: -4, marginBottom: 14 }}>
          {intro}
        </p>
      ) : null}
      {children}
    </section>
  );
}

export default async function SettingsPage() {
  await requireAdmin();
  const s = await getSettings();
  // Only booleans about secrets ever reach the page — never the values.
  const has = {
    gmail: !!s.gmail_app_password,
    anthropic: !!s.anthropic_api_key,
    places: !!s.google_places_key,
  };
  const countries = new Set(s.target_countries.split(',').map((x) => x.trim()));
  const categories = new Set(s.target_categories.split(',').map((x) => x.trim()));

  return (
    <>
      <AdminExtraStyles />
      <PageHead title="Settings" sub="Your business details, Gmail, AI and how the outreach behaves." />

      <ActionForm action={saveSettings} className="stack" resultStyle={{ position: 'sticky', bottom: 70 }}>
        {/* Default button: pressing Enter in a field saves (instead of sending a test email). */}
        <button
          type="submit"
          name="intent"
          value="save"
          tabIndex={-1}
          aria-hidden="true"
          style={{ position: 'absolute', left: -9999, width: 1, height: 1, overflow: 'hidden', opacity: 0 }}
        />
        <div className="grid grid-2" style={{ alignItems: 'start' }}>
          <div className="stack">
            <Section title="Business identity" intro="Shown in emails, on the public site and in the client area.">
              <Text s={s} k="business_name" label="Business name" />
              <Text s={s} k="tagline" label="Tagline" />
              <Text s={s} k="sender_name" label="Sender name" hint="The name people see on your emails." />
              <Text s={s} k="whatsapp" label="WhatsApp number" type="tel" placeholder="+92 300 1234567" />
              <Text
                s={s}
                k="handover_email"
                label="Hand-over email"
                type="email"
                hint="Where the app tells you about warm leads."
              />
              <Area
                s={s}
                k="business_address"
                label="Business postal address"
                rows={3}
                hint="A postal address in every cold email is required in the US (CAN-SPAM)."
              />
              <Text
                s={s}
                k="site_url"
                label="Website address"
                placeholder="https://…"
                hint="Leave empty to use the Vercel address."
              />
            </Section>

            <Section title="Gmail" intro="The app sends emails and reads replies through your Gmail.">
              <Text s={s} k="gmail_address" label="Gmail address" type="email" />
              <Secret
                k="gmail_app_password"
                label="Gmail app password"
                isSet={has.gmail}
                placeholder="16 letters, e.g. abcd efgh ijkl mnop"
              />
              <div className="notice" style={{ marginBottom: 14 }}>
                <strong>How to get an app password</strong>
                <ol className="steps">
                  <li>
                    Turn on <strong>2-Step Verification</strong> for your Google account (Google Account → Security).
                  </li>
                  <li>
                    Open{' '}
                    <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener noreferrer">
                      myaccount.google.com/apppasswords
                    </a>{' '}
                    and create an app password named &quot;ClearDesk&quot;.
                  </li>
                  <li>Copy the 16 letters Google shows and paste them above, then press Save.</li>
                </ol>
                Your normal Gmail password is never needed.
              </div>
              <SubmitButton intent="test" className="btn btn-sm" pendingText="Sending test…">
                Send test email to me
              </SubmitButton>
              <div className="hint">Saves your changes first, then sends a test email to your own address.</div>
            </Section>

            <Section title="Google Places (optional)" intro="Finds more businesses with emails and phone numbers. Without it the app uses free OpenStreetMap data.">
              <Secret k="google_places_key" label="Google Places API key" isSet={has.places} placeholder="AIza…" />
            </Section>
          </div>

          <div className="stack">
            <Section title="AI (Claude)" intro="Claude writes your emails, sorts replies and answers simple questions.">
              <Secret k="anthropic_api_key" label="Claude API key" isSet={has.anthropic} placeholder="sk-ant-…" />
              <p className="hint" style={{ marginTop: -6, marginBottom: 14 }}>
                Create one at{' '}
                <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noopener noreferrer">
                  console.anthropic.com/settings/keys
                </a>
                .
              </p>
              <div className="grid grid-2" style={{ gap: 10 }}>
                <Text s={s} k="claude_model_writer" label="Model for writing" />
                <Text s={s} k="claude_model_fast" label="Model for sorting replies" />
              </div>
              <Area
                s={s}
                k="ai_rules"
                label="Rules for the AI"
                rows={6}
                hint="Plain instructions the AI must always follow, e.g. never quote prices."
              />
              <Area s={s} k="email_signature" label="Email signature" rows={4} />
            </Section>

            <Section title="Outreach behaviour">
              <div className="grid grid-2" style={{ gap: 10 }}>
                <Num
                  s={s}
                  k="daily_send_cap"
                  label="Emails per day (max)"
                  min={0}
                  max={500}
                  hint="Start at 20–25 a day from a personal Gmail; Google may block sudden high volume."
                />
                <Num
                  s={s}
                  k="min_score_to_draft"
                  label="Lowest score to write to"
                  min={0}
                  max={100}
                  hint="Leads below this score are not emailed automatically."
                />
                <Num s={s} k="max_followups" label="Follow-ups per lead" min={0} max={5} />
                <Num s={s} k="followup_gap_days" label="Days between follow-ups" min={1} max={60} />
              </div>

              <Toggle
                s={s}
                k="require_approval_first"
                label="I approve every first email before it is sent"
                hint="Recommended while you are starting."
              />
              <Toggle s={s} k="require_approval_followup" label="I approve every follow-up before it is sent" />
              <Toggle
                s={s}
                k="ai_auto_reply"
                label="AI answers simple replies by itself"
                hint="Warm leads are always handed to you."
              />
              <Toggle s={s} k="auto_search_enabled" label="Find new leads automatically" />
              <Toggle s={s} k="auto_draft_enabled" label="Write first emails automatically for new leads" />

              <div className="field" style={{ marginTop: 6 }}>
                <label>Target countries</label>
                <div className="check-grid">
                  {Object.entries(COUNTRIES).map(([code, c]) => (
                    <label key={code} className="check" style={{ margin: 0 }}>
                      <input type="checkbox" name="target_countries" value={code} defaultChecked={countries.has(code)} />
                      {c.name}
                    </label>
                  ))}
                </div>
              </div>
              <div className="field">
                <label>Client types to look for</label>
                <div className="check-grid">
                  {Object.entries(CATEGORIES).map(([id, c]) => (
                    <label key={id} className="check" style={{ margin: 0 }}>
                      <input type="checkbox" name="target_categories" value={id} defaultChecked={categories.has(id)} />
                      {c.label}
                    </label>
                  ))}
                </div>
              </div>
            </Section>
          </div>
        </div>

        <div
          className="card tight row between"
          style={{ position: 'sticky', bottom: 12, zIndex: 5, boxShadow: '0 6px 24px rgba(15,42,68,0.12)' }}
        >
          <span className="muted" style={{ fontSize: 13 }}>
            Changes take effect from the next automatic cycle.
          </span>
          <SubmitButton intent="save" pendingText="Saving…">
            Save settings
          </SubmitButton>
        </div>
      </ActionForm>
    </>
  );
}
