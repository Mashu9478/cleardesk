import { requireAdmin } from '@/lib/auth';
import { CATEGORIES, COUNTRIES, SOURCES, categoryLabel, countryName } from '@/lib/constants';
import { q } from '@/lib/db';
import { fmtDateTime } from '@/lib/format';
import { getSettings } from '@/lib/settings';
import { Badge, Empty, Notice, PageHead } from '@/components/ui';
import { addLeadAction, findLeadsAction, importCsvAction } from './actions';
import SubmitButton from './SubmitButton';

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // the search server action can take up to ~50 s

type SearchRow = {
  id: number;
  created_at: string;
  country: string | null;
  city: string | null;
  category: string | null;
  source: string | null;
  auto: boolean;
  status: string;
  found_count: number;
  new_count: number;
  error: string | null;
};

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAdmin();
  const { ok, err } = await searchParams;
  const [s, searches] = await Promise.all([
    getSettings(),
    q<SearchRow>('SELECT * FROM searches ORDER BY created_at DESC LIMIT 30'),
  ]);
  const hasGoogle = !!s.google_places_key;
  const countries = Object.entries(COUNTRIES);

  return (
    <div className="stack">
      <PageHead
        title="Find leads"
        sub="Search a city for small businesses, look for a public email on their website, score them and save the new ones."
      />
      {ok ? <Notice>{ok}</Notice> : null}
      {err ? <Notice kind="error">{err}</Notice> : null}

      <div className="grid grid-2">
        <form className="card" action={findLeadsAction}>
          <h3>Search a city</h3>
          <div className="field">
            <label htmlFor="city_pick">City</label>
            <select id="city_pick" name="city_pick" defaultValue="">
              <option value="">— choose a city —</option>
              {countries.map(([code, c]) => (
                <optgroup key={code} label={c.name}>
                  {c.cities.map((city) => (
                    <option key={city.name} value={`${code}|${city.name}`}>
                      {city.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          <div className="grid grid-2">
            <div className="field">
              <label htmlFor="city_text">…or type another city</label>
              <input id="city_text" name="city_text" type="text" placeholder="e.g. Liverpool" />
            </div>
            <div className="field">
              <label htmlFor="country">Its country</label>
              <select id="country" name="country" defaultValue="US">
                {countries.map(([code, c]) => (
                  <option key={code} value={code}>
                    {c.name}
                  </option>
                ))}
              </select>
              <div className="hint">Only used for a typed city.</div>
            </div>
          </div>
          <div className="field">
            <label htmlFor="category">Client type</label>
            <select id="category" name="category" defaultValue="small_business">
              {Object.entries(CATEGORIES).map(([k, c]) => (
                <option key={k} value={k}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="source">Source</label>
            <select id="source" name="source" defaultValue={hasGoogle ? 'google' : 'osm'}>
              <option value="osm">OpenStreetMap (free)</option>
              <option value="google" disabled={!hasGoogle}>
                Google Places{hasGoogle ? '' : ' — add a key in Settings'}
              </option>
            </select>
            <div className="hint">
              Google usually finds more businesses with websites. Each search saves up to 40 businesses and takes up to a
              minute.
            </div>
          </div>
          <SubmitButton pendingText="Searching… (up to a minute)">Find leads</SubmitButton>
        </form>

        <div className="card">
          <h3>How it works</h3>
          <p>
            Accountants, bookkeepers, tax firms and big chains are skipped automatically. For businesses with a website
            but no listed email, ClearDesk reads their homepage and contact page to find one (it respects robots.txt).
          </p>
          <p>
            Each lead gets a score out of 100: email found +35, website +10, phone +5, client-type fit, personal email
            +5, and no careers page (likely a small team) +10.
          </p>
          <p className="muted">
            Leads without an email are still saved so you can call or message them, but they can&rsquo;t be emailed.
            Automatic searches also run with every cycle when auto-search is on in Settings.
          </p>
        </div>
      </div>

      <div>
        <h2>Recent searches</h2>
        {searches.length === 0 ? (
          <div className="card">
            <Empty>No searches yet. Run your first one above.</Empty>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Place</th>
                  <th>Client type</th>
                  <th>Source</th>
                  <th>Found</th>
                  <th>New</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {searches.map((r) => (
                  <tr key={r.id}>
                    <td>{fmtDateTime(r.created_at)}</td>
                    <td>
                      {r.city}, {countryName(r.country)}
                    </td>
                    <td>{categoryLabel(r.category)}</td>
                    <td>
                      {SOURCES[r.source ?? ''] ?? r.source} {r.auto ? <Badge tone="blue">auto</Badge> : null}
                    </td>
                    <td>{r.found_count}</td>
                    <td>{r.new_count}</td>
                    <td>
                      {r.status === 'done' ? (
                        <Badge tone="green">done</Badge>
                      ) : r.status === 'error' ? (
                        <>
                          <Badge tone="red">error</Badge>
                          <div className="hint">{r.error}</div>
                        </>
                      ) : (
                        <Badge tone="amber">{r.status}</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="grid grid-2">
        <form className="card" action={addLeadAction}>
          <h3>Add a lead by hand</h3>
          <div className="field">
            <label htmlFor="name">Business name *</label>
            <input id="name" name="name" type="text" required />
          </div>
          <div className="grid grid-2">
            <div className="field">
              <label htmlFor="email">Email</label>
              <input id="email" name="email" type="email" />
            </div>
            <div className="field">
              <label htmlFor="phone">Phone</label>
              <input id="phone" name="phone" type="tel" />
            </div>
          </div>
          <div className="field">
            <label htmlFor="website">Website</label>
            <input id="website" name="website" type="text" placeholder="example.com" />
          </div>
          <div className="grid grid-2">
            <div className="field">
              <label htmlFor="m_country">Country</label>
              <select id="m_country" name="country" defaultValue="US">
                {countries.map(([code, c]) => (
                  <option key={code} value={code}>
                    {c.name}
                  </option>
                ))}
                <option value="">Other</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="city">City</label>
              <input id="city" name="city" type="text" />
            </div>
          </div>
          <div className="field">
            <label htmlFor="m_category">Client type</label>
            <select id="m_category" name="category" defaultValue="small_business">
              {Object.entries(CATEGORIES).map(([k, c]) => (
                <option key={k} value={k}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="notes">Notes</label>
            <textarea id="notes" name="notes" rows={3} style={{ minHeight: 70 }} />
          </div>
          <SubmitButton pendingText="Saving…">Add lead</SubmitButton>
        </form>

        <form className="card" action={importCsvAction}>
          <h3>Import CSV</h3>
          <p className="muted">
            Paste rows with a header line. Columns: <code>name,email,website,phone,country,city,category</code>. Country
            can be a code (US, GB, MY, KW) or name; category can be a client-type key such as{' '}
            <code>clinics</code>. Duplicates (same email) are skipped. Up to 1,000 rows.
          </p>
          <div className="field">
            <label htmlFor="csv">CSV rows</label>
            <textarea
              id="csv"
              name="csv"
              rows={10}
              placeholder={'name,email,website,phone,country,city,category\nBright Smile Dental,info@brightsmile.com,brightsmile.com,+1 212 555 0100,US,New York,clinics'}
              style={{ fontFamily: 'ui-monospace, monospace', fontSize: 13 }}
            />
          </div>
          <SubmitButton pendingText="Importing…">Import</SubmitButton>
        </form>
      </div>
    </div>
  );
}
