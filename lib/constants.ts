/** Lead stages, in funnel order. */
export const STAGES = [
  { id: 'found', label: 'Found', tone: 'grey' },
  { id: 'drafted', label: 'Email waiting approval', tone: 'amber' },
  { id: 'contacted', label: 'Contacted', tone: 'blue' },
  { id: 'replied', label: 'Replied', tone: 'violet' },
  { id: 'conversation', label: 'In conversation', tone: 'violet' },
  { id: 'ready', label: 'Ready for Hamas', tone: 'green' },
  { id: 'won', label: 'Won', tone: 'green' },
  { id: 'lost', label: 'Lost', tone: 'red' },
  { id: 'do_not_contact', label: 'Do not contact', tone: 'red' },
] as const;
export type StageId = (typeof STAGES)[number]['id'];
export const stageLabel = (id: string) => STAGES.find((s) => s.id === id)?.label ?? id;
export const stageTone = (id: string) => STAGES.find((s) => s.id === id)?.tone ?? 'grey';

/** How the AI sorts a reply. */
export const REPLY_CATEGORIES = [
  { id: 'interested', label: 'Interested', tone: 'green' },
  { id: 'question', label: 'Question', tone: 'blue' },
  { id: 'price', label: 'Price asked', tone: 'amber' },
  { id: 'not_now', label: 'Not now', tone: 'grey' },
  { id: 'not_interested', label: 'Not interested', tone: 'red' },
  { id: 'unsubscribe', label: 'Unsubscribe', tone: 'red' },
  { id: 'wrong_person', label: 'Wrong person', tone: 'grey' },
  { id: 'auto_reply', label: 'Auto-reply / out of office', tone: 'grey' },
  { id: 'other', label: 'Other', tone: 'grey' },
] as const;
export type ReplyCategory = (typeof REPLY_CATEGORIES)[number]['id'];
export const replyLabel = (id: string | null | undefined) =>
  REPLY_CATEGORIES.find((c) => c.id === id)?.label ?? (id || '—');
export const replyTone = (id: string | null | undefined) => REPLY_CATEGORIES.find((c) => c.id === id)?.tone ?? 'grey';

/** Target countries (ISO code → name, currency, main cities with centre coordinates). */
export const COUNTRIES: Record<
  string,
  { name: string; currency: string; cities: { name: string; lat: number; lon: number }[] }
> = {
  US: {
    name: 'United States',
    currency: 'USD',
    cities: [
      { name: 'New York', lat: 40.7128, lon: -74.006 },
      { name: 'Houston', lat: 29.7604, lon: -95.3698 },
      { name: 'Chicago', lat: 41.8781, lon: -87.6298 },
      { name: 'Dallas', lat: 32.7767, lon: -96.797 },
      { name: 'Los Angeles', lat: 34.0522, lon: -118.2437 },
      { name: 'Atlanta', lat: 33.749, lon: -84.388 },
      { name: 'Phoenix', lat: 33.4484, lon: -112.074 },
      { name: 'Miami', lat: 25.7617, lon: -80.1918 },
      { name: 'Seattle', lat: 47.6062, lon: -122.3321 },
      { name: 'Denver', lat: 39.7392, lon: -104.9903 },
    ],
  },
  GB: {
    name: 'United Kingdom',
    currency: 'GBP',
    cities: [
      { name: 'London', lat: 51.5074, lon: -0.1278 },
      { name: 'Manchester', lat: 53.4808, lon: -2.2426 },
      { name: 'Birmingham', lat: 52.4862, lon: -1.8904 },
      { name: 'Leeds', lat: 53.8008, lon: -1.5491 },
      { name: 'Glasgow', lat: 55.8642, lon: -4.2518 },
      { name: 'Bristol', lat: 51.4545, lon: -2.5879 },
      { name: 'Leicester', lat: 52.6369, lon: -1.1398 },
      { name: 'Bradford', lat: 53.795, lon: -1.7594 },
    ],
  },
  MY: {
    name: 'Malaysia',
    currency: 'MYR',
    cities: [
      { name: 'Kuala Lumpur', lat: 3.139, lon: 101.6869 },
      { name: 'Petaling Jaya', lat: 3.1073, lon: 101.6067 },
      { name: 'George Town', lat: 5.4141, lon: 100.3288 },
      { name: 'Johor Bahru', lat: 1.4927, lon: 103.7414 },
      { name: 'Shah Alam', lat: 3.0733, lon: 101.5185 },
      { name: 'Ipoh', lat: 4.5975, lon: 101.0901 },
      { name: 'Kota Kinabalu', lat: 5.9804, lon: 116.0735 },
    ],
  },
  KW: {
    name: 'Kuwait',
    currency: 'KWD',
    cities: [
      { name: 'Kuwait City', lat: 29.3759, lon: 47.9774 },
      { name: 'Hawalli', lat: 29.3328, lon: 48.0286 },
      { name: 'Salmiya', lat: 29.3337, lon: 48.0761 },
      { name: 'Farwaniya', lat: 29.2775, lon: 47.9586 },
      { name: 'Fahaheel', lat: 29.0825, lon: 48.1303 },
    ],
  },
};
export const countryName = (code: string | null | undefined) => (code && COUNTRIES[code]?.name) || code || '—';

/**
 * Client types → OpenStreetMap tags and Google Places text queries.
 * osm: list of [key, value-regex] pairs.
 */
export const CATEGORIES: Record<string, { label: string; osm: [string, string][]; google: string; weight: number }> = {
  small_business: {
    label: 'Small businesses (no admin staff)',
    osm: [
      ['shop', 'hardware|furniture|electronics|clothes|florist|stationery|gift|interior_decoration|tailor|optician'],
      ['craft', 'carpenter|electrician|plumber|painter|builder|hvac'],
    ],
    google: 'small business',
    weight: 10,
  },
  ecommerce: {
    label: 'Online sellers & e-commerce',
    osm: [['shop', 'boutique|cosmetics|jewelry|shoes|bag|perfumery|toys']],
    google: 'online store',
    weight: 8,
  },
  freelancers: {
    label: 'Freelancers & consultants',
    osm: [['office', 'consulting|company|it|architect|graphic_design|coworking|estate_agent']],
    google: 'consultant',
    weight: 10,
  },
  clinics: {
    label: 'Clinics & practices',
    osm: [
      ['amenity', 'dentist|clinic|doctors|veterinary'],
      ['healthcare', 'physiotherapist|optometrist|psychotherapist'],
    ],
    google: 'private clinic',
    weight: 9,
  },
  education: {
    label: 'Tutors, academies & training centres',
    osm: [['amenity', 'language_school|music_school|driving_school|training|prep_school']],
    google: 'tuition centre',
    weight: 9,
  },
  restaurants: {
    label: 'Restaurants & cafés',
    osm: [['amenity', 'restaurant|cafe']],
    google: 'restaurant',
    weight: 6,
  },
  printing: {
    label: 'Printing & packaging',
    osm: [
      ['shop', 'copyshop|printing'],
      ['craft', 'printer|signmaker'],
    ],
    google: 'printing company',
    weight: 9,
  },
  agencies: {
    label: 'Small agencies (travel, marketing, real estate)',
    osm: [
      ['shop', 'travel_agency'],
      ['office', 'travel_agent|advertising_agency|estate_agent|employment_agency'],
    ],
    google: 'agency',
    weight: 8,
  },
};
export const categoryLabel = (id: string | null | undefined) => (id && CATEGORIES[id]?.label) || id || '—';

export const SOURCES: Record<string, string> = {
  osm: 'OpenStreetMap',
  google: 'Google Places',
  manual: 'Added by hand',
  csv: 'CSV import',
  website_form: 'Website enquiry',
};
