'use server';

import { q, q1 } from '@/lib/db';
import { insertLead, logEvent, setStage } from '@/lib/leads';
import { countryName } from '@/lib/constants';
import { handOver } from '@/lib/outreach';

export type EnquiryState = { ok?: boolean; error?: string; name?: string };

const COUNTRY_CODES = ['US', 'GB', 'MY', 'KW', 'PK'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const clip = (v: FormDataEntryValue | null, max: number) => String(v ?? '').trim().slice(0, max);

/** Website contact form: creates (or updates) a lead, marks it replied and hands it to Hamas. */
export async function submitEnquiry(_: EnquiryState, form: FormData): Promise<EnquiryState> {
  // Bots: hidden honeypot field must stay empty, and a human takes more than a couple of seconds.
  if (clip(form.get('company_website'), 200)) return { ok: true };
  const started = Number(form.get('started_at') || 0);
  if (started && Date.now() - started < 2500) return { ok: true };

  const name = clip(form.get('name'), 120);
  const email = clip(form.get('email'), 200).toLowerCase();
  const business = clip(form.get('business'), 200);
  const countryRaw = clip(form.get('country'), 10).toUpperCase();
  const help = clip(form.get('help'), 4000);
  const whatsapp = clip(form.get('whatsapp'), 40);

  if (name.length < 2) return { error: 'Please tell us your name.' };
  if (!EMAIL_RE.test(email)) return { error: 'Please enter a valid email address so Hamas can reply.' };
  if (help.length < 5) return { error: 'Please tell us a little about what you need help with.' };
  if (whatsapp && !/^[+\d][\d\s().-]{5,}$/.test(whatsapp)) return { error: 'That WhatsApp number does not look right.' };
  if (/https?:\/\/\S+.*https?:\/\/\S+.*https?:\/\//is.test(help)) return { error: 'Please remove the links from your message.' };

  const country = COUNTRY_CODES.includes(countryRaw) ? countryRaw : null;
  const when = new Date().toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Karachi',
  });
  const note = [
    `Website enquiry (${when} PKT):`,
    help,
    '',
    `Name: ${name}`,
    business ? `Business: ${business}` : null,
    `Country: ${country ? countryName(country) : countryRaw === 'OTHER' ? 'Somewhere else' : 'Not given'}`,
    whatsapp ? `WhatsApp: ${whatsapp}` : null,
  ]
    .filter((l) => l !== null)
    .join('\n');

  try {
    let leadId: number | null = null;
    let stage = '';
    const existing = await q1<{ id: number; stage: string }>('SELECT id, stage FROM leads WHERE lower(email) = $1', [email]);
    if (existing) {
      leadId = existing.id;
      stage = existing.stage;
      await q(
        `UPDATE leads SET
           notes = CASE WHEN COALESCE(notes, '') = '' THEN $2 ELSE notes || E'\\n\\n' || $2 END,
           contact_name = COALESCE(contact_name, $3),
           phone = COALESCE(NULLIF(phone, ''), $4),
           country = COALESCE(country, $5),
           last_reply_at = now(), updated_at = now()
         WHERE id = $1`,
        [leadId, note, name, whatsapp || null, country],
      );
    } else {
      leadId = await insertLead({
        source: 'website_form',
        name: business || name,
        contact_name: name,
        email,
        phone: whatsapp || null,
        country,
        notes: note,
        score: 90,
        score_reasons: ['Website enquiry'],
      });
      if (!leadId) {
        // Lost a race with another insert of the same email: append to that one instead.
        const again = await q1<{ id: number; stage: string }>('SELECT id, stage FROM leads WHERE lower(email) = $1', [email]);
        if (!again) throw new Error('Could not save the enquiry');
        leadId = again.id;
        stage = again.stage;
        await q(`UPDATE leads SET notes = COALESCE(notes || E'\\n\\n', '') || $2, updated_at = now() WHERE id = $1`, [
          leadId,
          note,
        ]);
      }
      await q('UPDATE leads SET last_reply_at = now() WHERE id = $1', [leadId]);
    }

    await logEvent(leadId, 'website_enquiry', help.slice(0, 300));
    // An existing client writing in stays "won"; everyone else is now a warm reply.
    if (stage !== 'won') await setStage(leadId, 'replied', 'website enquiry');

    try {
      await handOver(leadId, 'Website enquiry');
    } catch (e) {
      // Gmail may not be configured yet; the lead is still saved and visible in the dashboard.
      await logEvent(leadId, 'handover_failed', e instanceof Error ? e.message.slice(0, 300) : 'unknown error').catch(
        () => {},
      );
    }
  } catch (e) {
    console.error('submitEnquiry failed', e);
    return { error: 'Sorry, something went wrong sending your message. Please try WhatsApp or email instead.' };
  }

  return { ok: true, name: name.split(/\s+/)[0] };
}
