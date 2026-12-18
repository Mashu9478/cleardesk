/**
 * Built-in email templates and a keyword reply classifier.
 * Used whenever there is no Anthropic key, or Claude fails / writes something unsafe.
 * Pure functions only (no DB), so they are easy to test.
 */
import { REPLY_CATEGORIES, countryName } from '../constants';

export type LeadLike = {
  id: number;
  name: string;
  contact_name?: string | null;
  category?: string | null;
  city?: string | null;
  country?: string | null;
};

/** What we call the business in a sentence ("your clinic"). */
const NOUNS: Record<string, string> = {
  small_business: 'business',
  ecommerce: 'online shop',
  freelancers: 'consultancy',
  clinics: 'practice',
  education: 'academy',
  restaurants: 'restaurant',
  printing: 'print business',
  agencies: 'agency',
};
export const categoryNoun = (cat: string | null | undefined) => (cat && NOUNS[cat]) || 'business';

export const PROOF_LINE =
  'I already do this for an education platform in Malaysia and a printing & packaging business in Pakistan.';

/** "+923054494946" → "+92 305 4494946"; other formats are returned unchanged. */
export function formatPhone(p: string | null | undefined): string {
  const raw = (p || '').trim();
  const d = raw.replace(/[^\d]/g, '');
  if (d.startsWith('92') && d.length === 12) return `+92 ${d.slice(2, 5)} ${d.slice(5)}`;
  return raw;
}

export function greeting(l: LeadLike): string {
  const first = l.contact_name?.trim().split(/\s+/)[0];
  return first ? `Hi ${first},` : `Hi ${l.name} team,`;
}

const place = (l: LeadLike) => [l.city, l.country ? countryName(l.country) : null].filter(Boolean).join(', ');

/** Short, natural subject line. */
export function firstSubject(l: LeadLike): string {
  const variants = [`Paperwork at ${l.name}`, `Quick question for ${l.name}`, `${l.name}: the admin side`];
  return variants[l.id % variants.length].slice(0, 90);
}

/** First outreach email, 80–130 words, no prices, no promises. Signature is appended at send time. */
export function firstEmailTemplate(l: LeadLike, whatsapp: string): { subject: string; body: string } {
  const noun = categoryNoun(l.category);
  const where = l.city ? ` in ${l.city}` : '';
  const wa = formatPhone(whatsapp);
  const bodies = [
    `${greeting(l)}

I came across ${l.name}${where} and wanted to ask: who looks after the paperwork side of the ${noun}?

I'm Hamas, and I take bookkeeping, accounts and day-to-day paperwork off owners' plates — recording income and expenses, filing documents and keeping track of deadlines. Each month you get a clear PDF report, and a private client area shows every task I'm working on, so nothing is hidden.

${PROOF_LINE}

If that would free up some of your time, I'd be happy to have a quick chat on WhatsApp (${wa}) — or just reply here.

Best regards,`,
    `${greeting(l)}

Running a ${noun} usually means evenings spent on receipts, invoices and forms. I'm Hamas, and I handle that for small business owners so they don't have to.

I keep the books and accounts in order, file documents, and track deadlines for you. You get a simple monthly PDF report and a private online area where you can see every task, done or pending.

${PROOF_LINE}

Would it help ${l.name}${where} to hand this over? A short WhatsApp chat (${wa}) or a reply to this email is all it takes to see if it fits.

Kind regards,`,
    `${greeting(l)}

A quick note from Hamas. I help owners of small businesses${l.city ? ` like yours in ${l.city}` : ''} get rid of the paperwork they would rather not do themselves.

That means bookkeeping, keeping accounts up to date, organising and filing documents, and reminding you before deadlines. You see everything in a private client area, and every month you get a tidy PDF report.

${PROOF_LINE}

If the admin side of ${l.name} takes more time than you'd like, I'd be glad to talk — reply here or message me on WhatsApp (${wa}).

Best wishes,`,
  ];
  return { subject: firstSubject(l), body: bodies[l.id % bodies.length] };
}

/** Follow-up #1 (n = 1) or the polite last note (n >= 2). ≤ 70 words. */
export function followupTemplate(l: LeadLike, n: number, whatsapp: string): string {
  const wa = formatPhone(whatsapp);
  if (n <= 1) {
    return `${greeting(l)}

Just bringing my last note back to the top of your inbox. If bookkeeping, accounts or paperwork take up time at ${l.name}, I'm happy to take them over — with a monthly PDF report and a private area where you can see every task.

A quick reply or a WhatsApp message (${wa}) is enough to start a conversation.

Best regards,`;
  }
  return `${greeting(l)}

This is my last note, so I won't fill your inbox. If handing over the bookkeeping and paperwork ever becomes useful for ${l.name}, just reply to this email or message me on WhatsApp (${wa}) — I'd be glad to help.

Wishing you a good month ahead,`;
}

export type ReplyMode = 'answer' | 'not_now' | 'handover';

/** Fallback answers when Claude is not available. */
export function replyTemplate(mode: ReplyMode, l: LeadLike, whatsapp: string): string {
  const wa = formatPhone(whatsapp);
  const hi = greeting(l);
  if (mode === 'not_now') {
    return `${hi}

Thank you for letting me know — completely understood. I'll leave it with you, and if the timing changes, just reply here or message me on WhatsApp (${wa}).

All the best,`;
  }
  if (mode === 'handover') {
    return `${hi}

Thank you for getting back to me — great to hear from you. I'll message you personally so we can go through what ${l.name} needs, and I'll share a quote that fits.

If it's easier, you can also reach me straight away on WhatsApp: ${wa}.

Best regards,`;
  }
  return `${hi}

Thanks for your reply — good question. The easiest way to answer it properly is a short chat, so I can understand how things work at ${l.name} today. You can reach me on WhatsApp (${wa}), or reply here with a good time.

Best regards,`;
}

export function handoverSummaryTemplate(
  l: LeadLike & { email?: string | null; phone?: string | null; website?: string | null; reply_category?: string | null },
  lastReply: string,
  reason: string,
): string {
  return [
    `${l.name} — ${categoryNoun(l.category)}${place(l) ? ` in ${place(l)}` : ''}.`,
    `Why handed over: ${reason}.`,
    l.reply_category ? `Reply type: ${l.reply_category}.` : '',
    lastReply ? `Their last message: "${lastReply.replace(/\s+/g, ' ').slice(0, 400)}"` : '',
    'Suggested next step: message them personally on WhatsApp or email, understand their paperwork today, and share a quote.',
  ]
    .filter(Boolean)
    .join('\n');
}

/* ------------------------------------------------------------------ */
/* Keyword classifier                                                  */
/* ------------------------------------------------------------------ */

export type Classification = { category: string; summary: string; wants_call: boolean };
export const CATEGORY_IDS = REPLY_CATEGORIES.map((c) => c.id) as string[];

const RULES: [string, RegExp][] = [
  ['unsubscribe', /\b(unsubscribe|remove me|take me off|stop (emailing|contacting|sending)|do not (email|contact)|don'?t (email|contact) me)\b|^\s*stop\s*[.!]?\s*$/i],
  ['auto_reply', /\b(out of (the )?office|auto(matic)?[- ]?reply|away (from|until)|on (annual |maternity |sick )?leave|limited access to (my )?email|currently away|will respond (to your email )?(when|on my return)|thank you for (your email|contacting us)[^.]*we will)\b/i],
  ['wrong_person', /\b(wrong (person|address|email)|not the right person|no longer (works|working|with)|left the company|not responsible for)\b/i],
  ['not_interested', /\b(not interested|no thanks|no,? thank you|we'?re (fine|good|all set|covered)|already (have|use|got) (an? )?(accountant|bookkeeper|someone)|not (for|right for) us|not looking)\b/i],
  ['price', /\b(price|pricing|cost|costs|how much|rates?|fees?|charges?|quote|quotation|budget|per month|monthly fee)\b/i],
  ['interested', /\b(interested|sounds (good|great|interesting)|tell me more|let'?s (talk|chat|discuss)|can we (talk|chat|speak|meet|have a (quick )?(call|chat))|call me|whatsapp me|yes,? please|keen|would like to (know|learn|discuss|talk)|happy to (talk|chat)|more (info|information|details))\b/i],
  ['not_now', /\b(not (right )?now|maybe later|later this year|next (month|year|quarter)|busy (right now|at the moment)|get back to you|reach out (again )?later|in a few (weeks|months)|not at the moment)\b/i],
];

/** Keyword-based reply sorting, used without a Claude key (or if Claude fails). */
export function classifyByKeywords(text: string, subject = '', autoHeader = false): Classification {
  const body = (text || '').trim();
  const hay = `${subject}\n${body}`;
  const wants_call = /\b(call|phone|whatsapp|meet|meeting|zoom|teams|speak|talk)\b/i.test(body);
  if (autoHeader || /^(automatic reply|auto[- ]?reply|out of office)/i.test(subject.trim())) {
    return { category: 'auto_reply', summary: 'Automatic reply / out of office.', wants_call: false };
  }
  let category = 'other';
  for (const [cat, re] of RULES) {
    if (re.test(cat === 'auto_reply' ? hay : body)) {
      category = cat;
      break;
    }
  }
  if (category === 'other' && body.includes('?')) category = 'question';
  const firstLine = body.split('\n').find((x) => x.trim())?.trim() ?? '';
  const summary = firstLine ? firstLine.slice(0, 140) : '(empty reply)';
  return { category, summary, wants_call: category === 'not_interested' || category === 'unsubscribe' ? false : wants_call };
}

/* ------------------------------------------------------------------ */
/* Safety checks on AI text                                            */
/* ------------------------------------------------------------------ */

const MONEY = /(?:[$£€]|\bRM|\bKWD|\bKD|\bUSD|\bGBP|\bMYR|\bEUR|\bPKR|\bRs\.?)\s?\d|\d\s?(?:USD|GBP|MYR|KWD|EUR|PKR|dollars|pounds|ringgit|dinars?)\b/i;
const PROMISES = /\b(certified (public )?accountant|chartered accountant|\bCPA\b|guarantee[ds]?|we will file your tax|I will file your tax|tax filing included|sign (the|a) contract|agreed?\b.*\bterms)\b/i;

/** True when AI text mentions a price or makes a promise the system must never make. */
export function looksUnsafe(text: string): boolean {
  return MONEY.test(text) || PROMISES.test(text);
}

export const wordCount = (t: string) => (t.trim().match(/\S+/g) ?? []).length;

/** Clean up common AI artefacts: code fences, "Subject:" lines, trailing signatures with the name. */
export function tidyBody(body: string, senderName: string): string {
  let b = (body || '').replace(/```[a-z]*\n?|```/gi, '').replace(/\r\n/g, '\n').trim();
  b = b.replace(/^subject:.*\n+/i, '');
  // Drop a trailing bare name line (the signature is appended automatically).
  const lines = b.split('\n');
  while (lines.length && (lines[lines.length - 1].trim() === '' || lines[lines.length - 1].trim() === senderName.trim() || lines[lines.length - 1].trim() === 'Hamas')) {
    lines.pop();
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
