/**
 * Public interface of the outreach engine. Other parts of the app (lead pages, dashboard)
 * import ONLY from this file.
 *
 *   lib/search/*            finding businesses + emails, scoring
 *   lib/outreach/draft.ts   first emails and follow-ups (Claude or templates)
 *   lib/outreach/send.ts    approvals, cap, business-hours window, sending
 *   lib/outreach/replies.ts reading Gmail, sorting replies, answering, hand-over
 *   lib/outreach/cycle.ts   the scheduled cycle
 */
export type { SearchInput, SearchResult } from './types';
export { siteUrl } from './site';

/** Find businesses, fetch their sites for a public email, score them, save new leads. */
export { runSearch } from '../search';

/** Write the first outreach email for a lead (Claude, or a template). Returns the new message id.
 *  The message is 'pending_approval' or 'approved' depending on settings. Moves lead to 'drafted'. */
export { draftFirstEmail } from './draft';

export {
  /** Approve a pending message, optionally with edited subject/body. It will go out in the next send run. */
  approveMessage,
  /** Discard a pending message. */
  discardMessage,
  /** Send one approved message immediately (respects the daily cap and suppression list). */
  sendMessageNow,
  /** Hamas writes his own reply to a lead from the dashboard; sent at once, threaded. */
  sendManualEmail,
  /** Send a test email to Hamas's own address to confirm Gmail works. */
  sendTestEmail,
  /** Generic transactional email (used by the client area for invites). Not counted in the outreach cap. */
  sendSystemEmail,
} from './send';

/** Read new mail from Gmail, match to leads, sort, auto-answer and hand over.
 *  Mark a lead as ready for Hamas, write a hand-over summary and email Hamas. */
export { checkReplies, handOver } from './replies';

/** One scheduled cycle: check replies, follow-ups, send approved within cap, auto-search, draft. */
export { runCycle } from './cycle';
