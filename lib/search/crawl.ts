/**
 * Polite website crawler: fetches a business homepage (and a few contact pages) to find a
 * public email address. Respects robots.txt "Disallow: /" for all agents / our agent.
 */
import { extractEmails, findContactLinks, hasCareersLink, pickBestEmail } from './emails';

const PAGE_TIMEOUT = 6_000;
const MAX_BYTES = 1_500_000;

/** Hostnames we never fetch (local / private network), since website URLs come from public map data. */
export function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (!h.includes('.') && !h.includes(':')) return true; // single-label names
  if (h.includes(':')) return h === '::1' || /^f[cd]|^fe80/.test(h); // IPv6 loopback / private / link-local
  const m = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

export function normaliseUrl(url: string): string | null {
  const t = url.trim();
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(t) && !/^https?:\/\//i.test(t)) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    if (!/^https?:$/.test(u.protocol) || isPrivateHost(u.hostname)) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** GET a page as text (HTML only), with timeout and size cap. Returns null on any problem. */
export async function fetchText(url: string, ua: string, timeoutMs = PAGE_TIMEOUT, htmlOnly = true): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: { 'user-agent': ua, accept: htmlOnly ? 'text/html,application/xhtml+xml' : '*/*' },
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok || !res.body) return null;
    const type = res.headers.get('content-type') || '';
    if (htmlOnly && type && !/html|xml/i.test(type)) return null;
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.byteLength;
      if (size > MAX_BYTES) {
        await reader.cancel().catch(() => {});
        break;
      }
    }
    return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
  } catch {
    return null;
  }
}

/**
 * Parse robots.txt and say whether the whole site ("/") is disallowed for our bot.
 * Only "Disallow: /" (everything) matters to us, since we read at most 4 public pages.
 */
export function robotsDisallowsAll(robots: string, agent = 'cleardeskbot'): boolean {
  const groups: { agents: string[]; disallowAll: boolean }[] = [];
  let cur: { agents: string[]; disallowAll: boolean } | null = null;
  let lastWasAgent = false;
  for (const rawLine of robots.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*/, '').trim();
    if (!line) continue;
    const [k, ...rest] = line.split(':');
    const key = k.trim().toLowerCase();
    const val = rest.join(':').trim();
    if (key === 'user-agent') {
      if (!cur || !lastWasAgent) {
        cur = { agents: [], disallowAll: false };
        groups.push(cur);
      }
      cur.agents.push(val.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (cur && key === 'disallow' && val === '/') cur.disallowAll = true;
      if (cur && key === 'allow' && val === '/') cur.disallowAll = false;
    }
  }
  const own = groups.filter((g) => g.agents.some((a) => a !== '*' && agent.includes(a)));
  const relevant = own.length ? own : groups.filter((g) => g.agents.includes('*'));
  return relevant.some((g) => g.disallowAll);
}

export type CrawlResult = { email: string | null; noCareersPage: boolean | null; blocked?: boolean };

/** Look for a public email on a business website. `deadline` is an absolute ms timestamp. */
export async function crawlForEmail(website: string, ua: string, deadline: number): Promise<CrawlResult> {
  const home = normaliseUrl(website);
  if (!home || Date.now() > deadline - 1000) return { email: null, noCareersPage: null };
  const origin = new URL(home).origin;

  const robots = await fetchText(`${origin}/robots.txt`, ua, 4_000, false);
  if (robots && robotsDisallowsAll(robots)) return { email: null, noCareersPage: null, blocked: true };

  const left = () => Math.min(PAGE_TIMEOUT, deadline - Date.now());
  if (left() < 1500) return { email: null, noCareersPage: null };
  const html = await fetchText(home, ua, left());
  if (!html) return { email: null, noCareersPage: null };

  const noCareersPage = !hasCareersLink(html);
  const found = new Set(extractEmails(html));
  let best = pickBestEmail([...found], home);
  if (best) return { email: best, noCareersPage };

  // Try the contact pages linked from the homepage, then the usual paths.
  const candidates = [
    ...findContactLinks(html, home),
    `${origin}/contact`,
    `${origin}/contact-us`,
    `${origin}/about`,
  ].filter((u, i, a) => a.indexOf(u) === i && u.replace(/\/$/, '') !== home.replace(/\/$/, ''));
  for (const url of candidates.slice(0, 4)) {
    if (left() < 1500) break;
    const page = await fetchText(url, ua, left());
    if (!page) continue;
    for (const e of extractEmails(page)) found.add(e);
    best = pickBestEmail([...found], home);
    if (best) break;
  }
  return { email: best, noCareersPage };
}

/** Run async jobs with limited concurrency. */
export async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}
