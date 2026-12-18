/**
 * The scheduled cycle (cron, six times a day) and job_runs logging.
 */
import { hasClaude } from '../ai';
import { CATEGORIES, COUNTRIES } from '../constants';
import { q, q1 } from '../db';
import { mailConfigured } from '../mail';
import { runSearch } from '../search';
import { bool, getSettings, num, setSetting, type Settings } from '../settings';
import { draftDueFollowups, draftFirstEmail, leadsToDraft } from './draft';
import { processInbox } from './replies';
import { sendApprovedBatch } from './send';

const STEP_CUTOFF_MS = 50_000;

/** Record a job in job_runs. Returns the summary (or rethrows after logging the error). */
export async function withJobRun<T extends Record<string, unknown>>(job: string, fn: () => Promise<T>): Promise<T> {
  const row = await q1<{ id: number }>('INSERT INTO job_runs (job) VALUES ($1) RETURNING id', [job]);
  try {
    const summary = await fn();
    await q('UPDATE job_runs SET finished_at = now(), summary = $2::jsonb WHERE id = $1', [row!.id, JSON.stringify(summary)]);
    return summary;
  } catch (e) {
    await q('UPDATE job_runs SET finished_at = now(), error = $2 WHERE id = $1', [row!.id, ((e as Error).message || String(e)).slice(0, 1000)]);
    throw e;
  }
}

/** The next (country, city, category) for auto-search, rotating categories fastest. */
export function nextAutoSearch(s: Pick<Settings, 'target_countries' | 'target_categories'>, cursor: number) {
  const countries = s.target_countries.split(',').map((c) => c.trim().toUpperCase()).filter((c) => COUNTRIES[c]);
  const cats = s.target_categories.split(',').map((c) => c.trim()).filter((c) => CATEGORIES[c]);
  if (!countries.length || !cats.length) return null;
  const maxCities = Math.max(...countries.map((c) => COUNTRIES[c].cities.length));
  const total = cats.length * countries.length * maxCities;
  const i = ((cursor % total) + total) % total;
  const category = cats[i % cats.length];
  const country = countries[Math.floor(i / cats.length) % countries.length];
  const cities = COUNTRIES[country].cities;
  const city = cities[Math.floor(i / (cats.length * countries.length)) % cities.length].name;
  return { country, city, category };
}

export async function runCycle(trigger: string): Promise<Record<string, unknown>> {
  const started = Date.now();
  const cutoff = started + STEP_CUTOFF_MS;
  const busy = await q1(
    "SELECT id FROM job_runs WHERE job = 'cycle' AND finished_at IS NULL AND started_at > now() - interval '4 minutes' LIMIT 1",
  );
  if (busy) return { skipped: 'another cycle is still running', trigger };

  const summary: Record<string, unknown> = { trigger };
  const errors: string[] = [];
  const row = await q1<{ id: number }>('INSERT INTO job_runs (job) VALUES ($1) RETURNING id', ['cycle']);

  const step = async (name: string, fn: () => Promise<unknown>) => {
    if (Date.now() > cutoff) {
      summary[name] = 'skipped: out of time';
      return;
    }
    try {
      summary[name] = await fn();
    } catch (e) {
      const msg = (e as Error).message || String(e);
      summary[name] = `error: ${msg.slice(0, 200)}`;
      errors.push(`${name}: ${msg}`);
    }
  };

  try {
    const s = await getSettings();
    const gmail = mailConfigured(s);
    if (!hasClaude(s)) summary.claude = 'no API key: using templates';

    // Replies first: people who wrote back should hear from us fastest.
    await step('replies', async () => (gmail ? processInbox(s, Math.min(cutoff, Date.now() + 30_000)) : 'skipped: Gmail not connected'));

    await step('followups', async () => draftDueFollowups(s, cutoff));

    await step('send', async () =>
      gmail ? sendApprovedBatch(s, Math.min(cutoff, Date.now() + 20_000), 8) : 'skipped: Gmail not connected',
    );

    await step('search', async () => {
      if (!bool(s.auto_search_enabled)) return 'skipped: auto-search off';
      const cursor = num(s.auto_search_cursor, 0);
      const next = nextAutoSearch(s, cursor);
      await setSetting('auto_search_cursor', String(cursor + 1));
      if (!next) return 'skipped: no target countries/categories';
      const remaining = cutoff - Date.now();
      if (remaining < 15_000) return 'skipped: out of time';
      const source = s.google_places_key ? 'google' : 'osm';
      const r = await runSearch({ ...next, source, auto: true }, { budgetMs: Math.min(30_000, remaining - 5_000) });
      return { ...next, source, found: r.found, added: r.added, ...(r.error ? { error: r.error } : {}) };
    });

    await step('drafts', async () => {
      if (!bool(s.auto_draft_enabled)) return 'skipped: auto-draft off';
      // Don't write far ahead of what Gmail can send: cap the unsent queue (waiting for approval or approved).
      const pending = await q1<{ n: number }>(
        "SELECT count(*)::int AS n FROM messages WHERE status IN ('pending_approval','approved') AND kind = 'first'",
      );
      const room = Math.min(8, 100 - (pending?.n ?? 0));
      if (room <= 0) return 'skipped: 100 first emails already queued';
      const ids = await leadsToDraft(s, room);
      let drafted = 0;
      let failed = 0;
      // Three at a time to stay within the time budget.
      for (let i = 0; i < ids.length && Date.now() < cutoff; i += 3) {
        const res = await Promise.allSettled(ids.slice(i, i + 3).map((id) => draftFirstEmail(id)));
        drafted += res.filter((r) => r.status === 'fulfilled').length;
        failed += res.filter((r) => r.status === 'rejected').length;
      }
      return { drafted, failed, eligible: ids.length };
    });
  } catch (e) {
    errors.push((e as Error).message || String(e));
  }

  summary.seconds = Math.round((Date.now() - started) / 100) / 10;
  await q('UPDATE job_runs SET finished_at = now(), summary = $2::jsonb, error = $3 WHERE id = $1', [
    row!.id,
    JSON.stringify(summary),
    errors.length ? errors.join(' | ').slice(0, 1000) : null,
  ]);
  return summary;
}
