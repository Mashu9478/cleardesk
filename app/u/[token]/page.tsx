/**
 * Public unsubscribe page. Shows only the business name; one button adds the address to the
 * do-not-contact list.
 */
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { q1 } from '@/lib/db';
import { logEvent, suppress } from '@/lib/leads';
import { getSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Unsubscribe', robots: { index: false, follow: false } };

type LeadRow = { id: number; name: string; email: string | null; stage: string };

async function findLead(token: string) {
  if (!token || token.length > 100) return null;
  return q1<LeadRow>('SELECT id, name, email, stage FROM leads WHERE unsubscribe_token = $1', [token]);
}

async function unsubscribe(formData: FormData) {
  'use server';
  const token = String(formData.get('token') ?? '');
  const lead = await findLead(token);
  if (lead) {
    if (lead.email) await suppress(lead.email, 'unsubscribed');
    else await q1("UPDATE leads SET stage = 'do_not_contact', next_followup_at = NULL WHERE id = $1", [lead.id]);
    await logEvent(lead.id, 'unsubscribed', 'unsubscribe page');
  }
  redirect(`/u/${encodeURIComponent(token)}?done=1`);
}

export default async function UnsubscribePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ done?: string }>;
}) {
  const { token } = await params;
  const { done } = await searchParams;
  const [lead, s] = await Promise.all([findLead(token), getSettings()]);
  const already = lead?.stage === 'do_not_contact';

  return (
    <div className="auth">
      <div className="card">
        <div className="brand">
          Clear<span>Desk</span>
        </div>
        <p className="muted" style={{ marginTop: 0 }}>{s.tagline}</p>
        <hr />
        {!lead ? (
          <>
            <h2>Link not recognised</h2>
            <p>
              This unsubscribe link is not valid any more. To stop emails, simply reply to the email with the word
              &ldquo;stop&rdquo;.
            </p>
          </>
        ) : done || already ? (
          <>
            <h2>You&rsquo;re unsubscribed</h2>
            <p>
              We won&rsquo;t email <strong>{lead.name}</strong> again. Sorry for the interruption, and thank you for
              letting us know.
            </p>
          </>
        ) : (
          <>
            <h2>Unsubscribe</h2>
            <p>
              Stop all emails from {s.business_name} to <strong>{lead.name}</strong>?
            </p>
            <form action={unsubscribe}>
              <input type="hidden" name="token" value={token} />
              <button className="btn btn-primary" type="submit">
                Unsubscribe me
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
