/** Small display helpers shared by the admin pages. */

export function hostOf(url: string | null | undefined): string {
  if (!url) return '';
  try {
    return new URL(url.includes('://') ? url : `https://${url}`).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function hrefOf(url: string): string {
  return url.includes('://') ? url : `https://${url}`;
}

export function excerpt(text: string | null | undefined, max = 160): string {
  if (!text) return '';
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

export function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e)) || 'Something went wrong.';

/** Text for the WhatsApp button: a short greeting from Hamas. */
export function waGreeting(lead: { contact_name: string | null; name: string }, sender: string, business: string) {
  const who = lead.contact_name?.trim() || lead.name;
  return `Hi ${who}, this is ${sender} from ${business}. Thank you for your reply about getting help with your bookkeeping and paperwork. Is now a good time for a quick chat?`;
}

/** A sane label for event types in the activity timeline. */
export function eventLabel(type: string): string {
  const map: Record<string, string> = {
    created: 'Lead added',
    stage: 'Stage changed',
    edited: 'Details edited',
    drafted: 'Email written',
    approved: 'Email approved',
    discarded: 'Email discarded',
    sent: 'Email sent',
    send_failed: 'Sending failed',
    reply: 'Reply received',
    inbound: 'Reply received',
    ai_reply: 'AI answered',
    handover: 'Handed to you',
    suppressed: 'Do not contact',
    note: 'Note',
    followup: 'Follow-up',
  };
  return map[type] ?? type.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
}
