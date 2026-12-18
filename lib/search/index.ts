/**
 * Lead search: find businesses (OpenStreetMap or Google Places), look for a public email on
 * their website, score them and save new ones as leads.
 */
import { CATEGORIES, COUNTRIES } from '../constants';
import { q, q1 } from '../db';
import { insertLead } from '../leads';
import { getSettings } from '../settings';
import { siteUrl } from '../outreach/site';
import type { SearchInput, SearchResult } from '../outreach/types';
import { crawlForEmail, pool } from './crawl';
import { shouldSkipBusiness } from './filters';
import { geocodeCity, searchGoogle, searchNominatim, searchOverpass, type Place } from './places';
import { scoreLead } from './score';

export { scoreLead } from './score';

const MAX_PLACES = 40;

export type SearchOptions = {
  /** Whole-search time budget in ms (default 45 s). */
  budgetMs?: number;
};

export async function runSearch(input: SearchInput, opts: SearchOptions = {}): Promise<SearchResult> {
  const started = Date.now();
  const deadline = started + (opts.budgetMs ?? 45_000);
  const s = await getSettings();
  const source: 'osm' | 'google' = input.source === 'google' ? 'google' : 'osm';
  const country = (input.country || '').toUpperCase();
  const city = (input.city || '').trim();
  const category = input.category;

  const row = await q1<{ id: number }>(
    `INSERT INTO searches (country, city, category, source, auto, status)
     VALUES ($1, $2, $3, $4, $5, 'running') RETURNING id`,
    [country, city, category, source, !!input.auto],
  );
  const searchId = row!.id;

  try {
    if (!CATEGORIES[category]) throw new Error(`Unknown client type "${category}"`);
    if (!city) throw new Error('Please choose or type a city');
    const ua = `ClearDesk/1.0 (+${siteUrl(s)}; contact ${s.gmail_address})`;

    // 1. City centre: from our list, else geocode free text.
    const known = COUNTRIES[country]?.cities.find((c) => c.name.toLowerCase() === city.toLowerCase());
    const centre = known ? { lat: known.lat, lon: known.lon } : await geocodeCity(city, country, ua);

    // 2. Places.
    let places: Place[];
    if (source === 'google') {
      if (!s.google_places_key) throw new Error('Google Places key is not set (Settings)');
      places = await searchGoogle(s.google_places_key, category, city, country, centre);
    } else {
      if (!centre) throw new Error(`Could not find "${city}" on the map`);
      // Nominatim (reliable) first; the Overpass mirrors only as a backup. Leave ~8 s for reading websites.
      let nomErr = '';
      try {
        places = await searchNominatim(category, centre.lat, centre.lon, ua, deadline - 15_000);
      } catch (e) {
        places = [];
        nomErr = (e as Error).message;
      }
      if (places.length < 5) {
        try {
          places = places.concat(await searchOverpass(category, centre.lat, centre.lon, ua, deadline - 8_000));
        } catch (e) {
          if (!places.length) throw new Error(`${nomErr ? nomErr + ' | ' : ''}${(e as Error).message}`);
        }
      }
    }

    // 3. Drop competitors, chains and duplicates; prefer places with contact details.
    const seen = new Set<string>();
    places = places.filter((p) => {
      const k = p.name.toLowerCase();
      if (seen.has(k) || shouldSkipBusiness(p.name, p.tags)) return false;
      seen.add(k);
      return true;
    });
    places.sort((a, b) => (b.email ? 2 : 0) + (b.website ? 1 : 0) - ((a.email ? 2 : 0) + (a.website ? 1 : 0)));
    places = places.slice(0, MAX_PLACES);
    const found = places.length;

    // Skip ones we already have (no need to crawl their sites again).
    const refs = places.map((p) => p.sourceRef);
    const existing = new Set(
      refs.length
        ? (
            await q<{ source_ref: string }>('SELECT source_ref FROM leads WHERE source = $1 AND source_ref = ANY($2::text[])', [
              source,
              refs,
            ])
          ).map((r) => r.source_ref)
        : [],
    );
    const fresh = places.filter((p) => !existing.has(p.sourceRef));

    // 4. Look for emails on websites (concurrency 5, within the time budget).
    const crawl = new Map<string, { email: string | null; noCareersPage: boolean | null }>();
    const toCrawl = fresh.filter((p) => p.website && !p.email);
    await pool(toCrawl, 5, async (p) => {
      if (Date.now() > deadline - 2000) return;
      const r = await crawlForEmail(p.website!, ua, deadline);
      crawl.set(p.sourceRef, r);
    });

    // 5. Score and save.
    let added = 0;
    for (const p of fresh) {
      const c = crawl.get(p.sourceRef);
      const email = p.email || c?.email || null;
      const { score, reasons } = scoreLead({
        email,
        website: p.website,
        phone: p.phone,
        category,
        noCareersPage: c?.noCareersPage ?? null,
      });
      const id = await insertLead({
        name: p.name,
        category,
        country,
        city,
        address: p.address,
        website: p.website,
        email,
        phone: p.phone,
        source,
        source_ref: p.sourceRef,
        search_id: searchId,
        score,
        score_reasons: reasons,
      });
      if (id) added++;
    }

    await q("UPDATE searches SET status = 'done', found_count = $2, new_count = $3 WHERE id = $1", [searchId, found, added]);
    return { searchId, found, added };
  } catch (e) {
    const error = (e as Error).message || String(e);
    await q("UPDATE searches SET status = 'error', error = $2 WHERE id = $1", [searchId, error.slice(0, 500)]).catch(() => {});
    return { searchId, found: 0, added: 0, error };
  }
}
