/**
 * Which businesses to skip: competitors (accountants, bookkeepers, tax firms) and big chains.
 */

const COMPETITOR =
  /\b(accountants?|accounting|accountancy|book-?keep(ing|ers?)?|tax(es|ation)?|cpa|cpas|chartered|audit(ors?|ing)?|payroll|h&r block|jackson hewitt|liberty tax|vat (services|returns))\b/i;

const CHAINS = [
  "mcdonald's", 'mcdonalds', 'starbucks', 'kfc', 'subway', 'tesco', 'burger king', 'pizza hut', "domino's", 'dominos',
  'costa coffee', 'pret a manger', 'greggs', 'sainsbury', 'asda', 'morrisons', 'aldi', 'lidl', 'boots pharmacy', 'superdrug',
  'specsavers', 'walmart', 'cvs pharmacy', 'walgreens', '7-eleven', '7 eleven', 'dunkin', 'taco bell',
  'chipotle', "papa john", 'tim hortons', 'nando', 'five guys', 'shake shack', 'ikea', 'h&m', 'zara', 'uniqlo',
  'apple store', 'vodafone', 'verizon', 't-mobile', 'at&t', 'fedex', 'the ups store',
  'staples', 'office depot', 'home depot', "lowe's", 'best buy', 'gamestop', 'jollibee', 'mydin', 'aeon mall',
  'watsons', 'marrybrown', 'secret recipe', 'old town white coffee', 'texas chicken', 'baskin robbins',
  'hardees', "hardee's", 'little caesars', 'johnny rockets', 'the body shop', 'sephora', 'marks & spencer', 'm&s',
  'wilko', 'poundland', 'b&q', 'screwfix', 'toolstation', 'halfords', 'currys', 'argos', 'regus', 'wework',
];
const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Whole-word match on any chain name ("Starbucks Reserve" is caught, "Targeted Ads" is not). */
const CHAIN_RE = new RegExp(`(^|[^a-z0-9])(${CHAINS.map(esc).join('|')})($|[^a-z0-9])`, 'i');

export function isCompetitor(name: string, tags: Record<string, string> = {}): boolean {
  if (tags.office === 'accountant' || tags.office === 'tax_advisor' || tags.office === 'financial') return true;
  return COMPETITOR.test(name);
}

export function isChain(name: string, tags: Record<string, string> = {}): boolean {
  // OSM marks chain branches with brand / brand:wikidata tags.
  if (tags.brand || tags['brand:wikidata'] || tags['brand:wikipedia']) return true;
  return CHAIN_RE.test(name.replace(/[’`]/g, "'"));
}

export const shouldSkipBusiness = (name: string, tags: Record<string, string> = {}) =>
  !name?.trim() || isCompetitor(name, tags) || isChain(name, tags);
