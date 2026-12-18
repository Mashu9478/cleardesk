/**
 * Place sources: OpenStreetMap Overpass (free) and Google Places (New) Text Search (needs a key).
 */
import { CATEGORIES, COUNTRIES } from '../constants';
import { cleanEmail } from './emails';

export type Place = {
  name: string;
  source: 'osm' | 'google';
  sourceRef: string;
  website: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  tags: Record<string, string>;
};

const OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

/** A random point within `km` of a centre (uniform over the disc). */
export function randomPointNear(lat: number, lon: number, km = 6): { lat: number; lon: number } {
  const d = Math.sqrt(Math.random()) * km;
  const b = Math.random() * 2 * Math.PI;
  return {
    lat: lat + (d * Math.cos(b)) / 111.32,
    lon: lon + (d * Math.sin(b)) / (111.32 * Math.cos((lat * Math.PI) / 180)),
  };
}

export function buildOverpassQuery(category: string, lat: number, lon: number, radius = 3000): string {
  const cat = CATEGORIES[category];
  if (!cat) throw new Error(`Unknown category: ${category}`);
  const around = `(around:${radius},${lat.toFixed(5)},${lon.toFixed(5)})`;
  const parts = cat.osm.flatMap(([k, re]) => [
    `node["${k}"~"^(${re})$"]["name"]${around};`,
    `way["${k}"~"^(${re})$"]["name"]${around};`,
  ]);
  return `[out:json][timeout:25];(${parts.join('')});out center tags 150;`;
}

function osmAddress(t: Record<string, string>): string | null {
  const street = [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ');
  const parts = [street, t['addr:suburb'], t['addr:city'], t['addr:postcode']].filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}

/** `deadline` (ms timestamp) caps the total time spent across both mirrors. */
export async function searchOverpass(
  category: string,
  lat: number,
  lon: number,
  ua: string,
  deadline = Date.now() + 50_000,
): Promise<Place[]> {
  const p = randomPointNear(lat, lon, 6);
  const body = 'data=' + encodeURIComponent(buildOverpassQuery(category, p.lat, p.lon));
  const errs: string[] = [];
  for (const url of OVERPASS) {
    const left = Math.min(20_000, deadline - Date.now());
    if (left < 4_000) break;
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          accept: 'application/json',
          'user-agent': ua,
        },
        body,
        signal: AbortSignal.timeout(left),
      });
      if (!res.ok) {
        errs.push(`${new URL(url).host} HTTP ${res.status}`);
        continue;
      }
      // Overloaded mirrors sometimes answer 200 with an XML/HTML error page, or JSON with a "remark".
      const text = await res.text();
      let data: any;
      try {
        data = JSON.parse(text);
      } catch {
        errs.push(`${new URL(url).host} sent an error page: ${text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 140)}`);
        continue;
      }
      if (!Array.isArray(data?.elements) || (data.remark && /error|timed out|runtime/i.test(data.remark))) {
        errs.push(`${new URL(url).host}: ${String(data?.remark || 'no data').slice(0, 120)}`);
        continue;
      }
      const els: any[] = data.elements;
      return els
        .filter((e) => e?.tags?.name)
        // Public bodies and branded chains are not buyers of a small-business paperwork service.
        .filter((e) => !/^(public|government|military|religious)$/i.test(e.tags['operator:type'] || ''))
        .filter((e) => !e.tags['brand:wikidata'] && !e.tags['operator:wikidata'])
        .map((e) => {
          const t: Record<string, string> = e.tags;
          return {
            name: t.name.trim(),
            source: 'osm' as const,
            sourceRef: `${e.type}/${e.id}`,
            website: t.website || t['contact:website'] || t.url || null,
            email: cleanEmail(t.email || t['contact:email'] || '') || null,
            phone: t.phone || t['contact:phone'] || t['contact:mobile'] || null,
            address: osmAddress(t),
            tags: t,
          };
        });
    } catch (e) {
      errs.push(`${new URL(url).host}: ${(e as Error).message}`);
    }
  }
  throw new Error(`Map search failed — ${errs.join(' | ') || 'no response'}`);
}

export async function searchGoogle(
  key: string,
  category: string,
  city: string,
  country: string,
  centre: { lat: number; lon: number } | null,
): Promise<Place[]> {
  const cat = CATEGORIES[category];
  if (!cat) throw new Error(`Unknown category: ${category}`);
  const countryName = COUNTRIES[country]?.name ?? country;
  const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'X-Goog-Api-Key': key,
      'X-Goog-FieldMask':
        'places.id,places.displayName,places.formattedAddress,places.websiteUri,places.internationalPhoneNumber',
    },
    body: JSON.stringify({
      textQuery: `${cat.google} in ${city}, ${countryName}`,
      pageSize: 20,
      ...(country.length === 2 ? { regionCode: country } : {}),
      ...(centre ? { locationBias: { circle: { center: { latitude: centre.lat, longitude: centre.lon }, radius: 15000 } } } : {}),
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const data: any = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`Google Places error: ${data?.error?.message || 'HTTP ' + res.status}`);
  return (data?.places ?? [])
    .filter((p: any) => p?.displayName?.text)
    .map((p: any) => ({
      name: String(p.displayName.text).trim(),
      source: 'google' as const,
      sourceRef: String(p.id),
      website: p.websiteUri || null,
      email: null,
      phone: p.internationalPhoneNumber || null,
      address: p.formattedAddress || null,
      tags: {},
    }));
}

/** Find a city's centre with OpenStreetMap Nominatim (for free-text cities). */
export async function geocodeCity(city: string, country: string, ua: string): Promise<{ lat: number; lon: number } | null> {
  const url =
    'https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' +
    encodeURIComponent(`${city}, ${COUNTRIES[country]?.name ?? country}`) +
    (country.length === 2 ? `&countrycodes=${country.toLowerCase()}` : '');
  try {
    const res = await fetch(url, { headers: { 'user-agent': ua }, signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return null;
    const data: any[] = await res.json();
    if (!data?.[0]) return null;
    return { lat: Number(data[0].lat), lon: Number(data[0].lon) };
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Nominatim (OpenStreetMap's own search) — reliable free source.      */
/* Usage policy: max 1 request/second, identifying User-Agent.         */
/* ------------------------------------------------------------------ */

const PHRASE_FIX: Record<string, string> = {
  doctors: 'doctor',
  copyshop: 'copy shop',
  printing: 'print shop',
  printer: 'printing company',
  hvac: 'heating engineer',
  it: 'IT company',
  company: 'company office',
  estate_agent: 'estate agent',
  advertising_agency: 'advertising agency',
  employment_agency: 'employment agency',
  travel_agency: 'travel agency',
  travel_agent: 'travel agent',
  graphic_design: 'graphic designer',
  interior_decoration: 'interior design shop',
  language_school: 'language school',
  music_school: 'music school',
  driving_school: 'driving school',
  prep_school: 'tuition centre',
  training: 'training centre',
};

function shuffle<T>(a: T[]): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

export async function searchNominatim(
  category: string,
  lat: number,
  lon: number,
  ua: string,
  deadline = Date.now() + 40_000,
  maxTerms = 4,
): Promise<Place[]> {
  const cat = CATEGORIES[category];
  if (!cat) throw new Error(`Unknown category: ${category}`);
  // Every (key, value) pair of the category, e.g. ['amenity','dentist'].
  const pairs = cat.osm.flatMap(([k, re]) => re.split('|').map((v) => [k, v] as [string, string]));
  const terms = shuffle(pairs).slice(0, maxTerms);
  const p = randomPointNear(lat, lon, 4);
  const d = 0.06; // ~6–7 km box
  const viewbox = [p.lon - d * 1.6, p.lat + d, p.lon + d * 1.6, p.lat - d].map((n) => n.toFixed(5)).join(',');
  const out: Place[] = [];
  const errs: string[] = [];
  for (const [key, value] of terms) {
    if (deadline - Date.now() < 5_000) break;
    const phrase = PHRASE_FIX[value] ?? value.replace(/_/g, ' ');
    const url =
      'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=40&extratags=1&addressdetails=1&bounded=1' +
      `&viewbox=${viewbox}&q=${encodeURIComponent(phrase)}`;
    try {
      const res = await fetch(url, {
        headers: { 'user-agent': ua, accept: 'application/json', 'accept-language': 'en' },
        signal: AbortSignal.timeout(Math.min(12_000, deadline - Date.now())),
      });
      if (!res.ok) {
        errs.push(`nominatim HTTP ${res.status}`);
      } else {
        const rows: any[] = await res.json();
        for (const r of rows) {
          // Keep only real places of the type we asked for (drops streets named "Printer Street" etc.).
          if (r?.category !== key || r?.type !== value || !r?.name) continue;
          const t: Record<string, string> = { ...(r.extratags || {}), [key]: value, name: r.name };
          if (/^(public|government|military|religious)$/i.test(t['operator:type'] || '')) continue;
          if (t['brand:wikidata'] || t['operator:wikidata']) continue;
          const a = r.address || {};
          const address =
            [[a.house_number, a.road].filter(Boolean).join(' '), a.suburb, a.city || a.town, a.postcode]
              .filter(Boolean)
              .join(', ') || null;
          out.push({
            name: String(r.name).trim(),
            source: 'osm',
            sourceRef: `${r.osm_type}/${r.osm_id}`,
            website: t.website || t['contact:website'] || t.url || null,
            email: cleanEmail(t.email || t['contact:email'] || '') || null,
            phone: t.phone || t['contact:phone'] || t['contact:mobile'] || null,
            address,
            tags: t,
          });
        }
      }
    } catch (e) {
      errs.push(`nominatim: ${(e as Error).message}`);
    }
    await new Promise((r) => setTimeout(r, 1_100)); // usage policy: 1 request per second
  }
  if (!out.length && errs.length) throw new Error(errs.join(' | '));
  return out;
}
