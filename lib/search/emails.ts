/**
 * Email extraction from web pages: mailto links + plain text, junk filtering and picking the
 * best owner-facing address. Pure functions (no network).
 */

export const FREE_PROVIDERS = new Set([
  'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.co.uk', 'ymail.com', 'hotmail.com', 'hotmail.co.uk', 'outlook.com',
  'live.com', 'live.co.uk', 'msn.com', 'icloud.com', 'me.com', 'aol.com', 'protonmail.com', 'proton.me', 'gmx.com',
  'btinternet.com', 'sky.com', 'yahoo.com.my',
]);
/** The providers that earn the "owner uses a personal address" score bonus. */
export const OWNER_FREE = /@(gmail|googlemail|yahoo|ymail|hotmail|outlook|live)\./i;

const JUNK_DOMAINS = /(^|\.)(example\.(com|org|net)|domain\.com|email\.com|yourdomain\.com|yoursite\.com|company\.com|sentry\.io|sentry-next\.wixpress\.com|wixpress\.com|wix\.com|sentry\.wixpress\.com|godaddy\.com|squarespace\.com|wordpress\.(com|org)|shopify\.com|mysite\.com|test\.com|website\.com|ingest\.sentry\.io|schema\.org|w3\.org|png|jpg|jpeg|gif|svg|webp)$/i;
const JUNK_LOCAL = /^(no-?reply|do-?not-?reply|donotreply|noreply|mailer-daemon|postmaster|abuse|privacy|gdpr|dpo|webmaster|hostmaster|root|example|test|user|name|your-?name|yourname|email|someone|john\.?doe|jane\.?doe|firstname|lastname)$/i;
const FILE_EXT = /\.(png|jpe?g|gif|svg|webp|avif|ico|css|js|mjs|json|pdf|woff2?|ttf)$/i;

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,24}/gi;

/** Decode the usual obfuscations: HTML entities for @ and ., %40, " [at] ", " (dot) ". */
function deobfuscate(html: string): string {
  return html
    .replace(/&#0*64;|&#x0*40;|%40|&commat;/gi, '@')
    .replace(/&#0*46;|&#x0*2e;|&period;/gi, '.')
    .replace(/\s*[\[(]\s*at\s*[\])]\s*/gi, '@')
    .replace(/\s*[\[(]\s*dot\s*[\])]\s*/gi, '.')
    .replace(/\\u0040/gi, '@');
}

export function cleanEmail(raw: string): string | null {
  let e = raw.trim().toLowerCase();
  e = e.replace(/^mailto:/, '').split('?')[0];
  // JSON-escaped HTML artefacts like "u003einfo@site.com" or "u003c".
  e = e.replace(/^(u00[0-9a-f]{2})+/, '').replace(/^[._%+-]+/, '').replace(/[._-]+$/, '');
  try {
    e = decodeURIComponent(e);
  } catch {
    /* keep as is */
  }
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,24}$/.test(e)) return null;
  const [local, domain] = e.split('@');
  if (!local || !domain || local.length > 64) return null;
  if (FILE_EXT.test(e) || /@\d+x\./.test(e)) return null; // logo@2x.png
  if (JUNK_DOMAINS.test(domain) || JUNK_LOCAL.test(local)) return null;
  if (/sentry|wixpress|cloudflare|\.local$/.test(domain)) return null;
  if (/^[0-9a-f]{16,}$/.test(local)) return null; // tracking hashes
  return e;
}

/** All plausible email addresses in a page (mailto links first, then text), de-duplicated. */
export function extractEmails(html: string): string[] {
  const src = deobfuscate(html || '');
  const out = new Set<string>();
  for (const m of src.matchAll(/mailto:([^"'<>\s]+)/gi)) {
    const e = cleanEmail(m[1]);
    if (e) out.add(e);
  }
  for (const m of src.matchAll(EMAIL_RE)) {
    const e = cleanEmail(m[0]);
    if (e) out.add(e);
  }
  return [...out];
}

export function hostOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

const GOOD_LOCAL = /^(info|hello|hi|contact|enquiries|enquiry|inquiries|inquiry|office|admin|mail|team|owner|director|manager|bookings?|reception|sales|studio|clinic|shop|store)$/;
const MEH_LOCAL = /^(support|help|service|customerservice|orders?|accounts?|billing|finance|invoices?)$/;
const BAD_LOCAL = /^(jobs|careers|recruit(ment|ing)?|hr|press|media|marketing|newsletter|news|legal|compliance|security|it|dev|developer|feedback|complaints?)$/;

/** Score an address for "this reaches the owner / main inbox". Higher is better; < 0 means don't use. */
export function emailQuality(email: string, siteHost: string | null): number {
  const [local, domain] = email.split('@');
  let q = 0;
  const own = !!siteHost && (domain === siteHost || domain.endsWith('.' + siteHost) || siteHost.endsWith('.' + domain));
  if (own) q += 30;
  else if (FREE_PROVIDERS.has(domain)) q += 20;
  else q -= 10; // some third party (web designer, platform…)
  if (GOOD_LOCAL.test(local)) q += 15;
  else if (MEH_LOCAL.test(local)) q += 3;
  else if (BAD_LOCAL.test(local)) q -= 25;
  else if (/^[a-z]+(\.[a-z]+)?$/.test(local)) q += 8; // a person's name
  return q;
}

/** Pick the best address, or null if none is usable. */
export function pickBestEmail(emails: string[], website: string | null | undefined): string | null {
  const host = hostOf(website);
  const ranked = emails
    .map((e) => ({ e, q: emailQuality(e, host) }))
    .filter((x) => x.q > -5)
    .sort((a, b) => b.q - a.q);
  return ranked[0]?.e ?? null;
}

/** A careers / jobs page link usually means a bigger team (less likely to need us). */
export function hasCareersLink(html: string): boolean {
  return /<a\b[^>]*href=["'][^"']*(careers?|jobs|vacanc|join-?(our|the)-?team|work-?with-?us|recruit)[^"']*["']/i.test(html || '');
}

/** Same-site contact/about links found in a page, absolute, best first. */
export function findContactLinks(html: string, base: string): string[] {
  const out: string[] = [];
  let origin: string;
  try {
    origin = new URL(base).origin;
  } catch {
    return out;
  }
  for (const m of (html || '').matchAll(/<a\b[^>]*href=["']([^"'#]+)["']/gi)) {
    const href = m[1];
    if (!/contact|about|impressum|get-in-touch|reach-us/i.test(href)) continue;
    try {
      const u = new URL(href, base);
      if (u.origin !== origin) continue;
      const s = u.toString();
      if (!out.includes(s)) out.push(s);
    } catch {
      /* ignore */
    }
  }
  return out.sort((a, b) => (/contact/i.test(b) ? 1 : 0) - (/contact/i.test(a) ? 1 : 0)).slice(0, 3);
}
