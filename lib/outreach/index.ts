/**
 * Public interface of the outreach engine. Other parts of the app (lead pages, dashboard)
 * import ONLY from this file. The engine agent replaces these stubs with real implementations,
 * keeping the same names and signatures.
 */

export type SearchInput = {
  country: string; // ISO code, e.g. 'US'
  city: string; // city name from COUNTRIES[country].cities, or free text
  category: string; // key of CATEGORIES
  source?: 'osm' | 'google';
  auto?: boolean;
};
export type SearchResult = { searchId: number; found: number; added: number; error?: string };

/** Find businesses, fetch their sites for a public email, score them, save new leads. */
export async function runSearch(_input: SearchInput): Promise<SearchResult> {
  throw new Error('not implemented');
}

/** Write the first outreach email for a lead (Claude, or a template). Returns the new message id.
 *  The message is 'pending_approval' or 'approved' depending on settings. Moves lead to 'drafted'. */
export async function draftFirstEmail(_leadId: number): Promise<number> {
  throw new Error('not implemented');
}

/** Approve a pending message, optionally with edited subject/body. It will go out in the next send run. */
export async function approveMessage(_messageId: number, _edits?: { subject?: string; body?: string }) {
  throw new Error('not implemented');
}

/** Discard a pending message. */
export async function discardMessage(_messageId: number) {
  throw new Error('not implemented');
}

/** Send one approved message immediately (respects the daily cap and suppression list). */
export async function sendMessageNow(_messageId: number): Promise<{ ok: boolean; error?: string }> {
  throw new Error('not implemented');
}

/** Hamas writes his own reply to a lead from the dashboard; sent at once, threaded. */
export async function sendManualEmail(
  _leadId: number,
  _subject: string,
  _body: string,
): Promise<{ ok: boolean; error?: string }> {
  throw new Error('not implemented');
}

/** Read new mail from Gmail, match to leads, sort, auto-answer and hand over. */
export async function checkReplies(): Promise<Record<string, number>> {
  throw new Error('not implemented');
}

/** Mark a lead as ready for Hamas, write a hand-over summary and email Hamas. */
export async function handOver(_leadId: number, _reason: string) {
  throw new Error('not implemented');
}

/** One scheduled cycle: auto-search, draft, send approved within cap, follow-ups, check replies. */
export async function runCycle(_trigger: string): Promise<Record<string, unknown>> {
  throw new Error('not implemented');
}

/** Send a test email to Hamas's own address to confirm Gmail works. */
export async function sendTestEmail(): Promise<{ ok: boolean; error?: string }> {
  throw new Error('not implemented');
}

/** Generic transactional email (used by the client area for invites). Not counted in the outreach cap. */
export async function sendSystemEmail(_to: string, _subject: string, _body: string): Promise<{ ok: boolean; error?: string }> {
  throw new Error('not implemented');
}
