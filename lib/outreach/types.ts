export type SearchInput = {
  country: string; // ISO code, e.g. 'US'
  city: string; // city name from COUNTRIES[country].cities, or free text
  category: string; // key of CATEGORIES
  source?: 'osm' | 'google';
  auto?: boolean;
};
export type SearchResult = { searchId: number; found: number; added: number; error?: string };
