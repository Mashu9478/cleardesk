import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { q } from '@/lib/db';
import { CATEGORIES, COUNTRIES, SOURCES, STAGES, categoryLabel, countryName } from '@/lib/constants';
import { timeAgo } from '@/lib/format';
import { Empty, PageHead, ReplyBadge, StageBadge } from '@/components/ui';
import { ActionForm, SelectAll, SubmitButton } from '@/components/admin/ActionForm';
import { hostOf } from '@/components/admin/helpers';
import { bulkLeads } from './actions';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const PER_PAGE = 50;
type SP = Record<string, string | string[] | undefined>;

type Row = {
  id: number;
  name: string;
  website: string | null;
  city: string | null;
  country: string | null;
  category: string | null;
  email: string | null;
  phone: string | null;
  score: number;
  stage: string;
  reply_category: string | null;
  last_activity: string;
};

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

export default async function LeadsPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireAdmin();
  const sp = await searchParams;
  const f = {
    stage: one(sp.stage),
    q: one(sp.q).trim(),
    country: one(sp.country),
    category: one(sp.category),
    source: one(sp.source),
    has_email: one(sp.has_email) === '1',
    sort: one(sp.sort) || 'newest',
  };
  const page = Math.max(1, Number.parseInt(one(sp.page), 10) || 1);

  // Filters shared by the tab counts and the list (everything except the stage).
  const where: string[] = [];
  const params: unknown[] = [];
  if (f.q) {
    params.push(`%${f.q.replace(/[\\%_]/g, (c) => '\\' + c)}%`);
    where.push(`(l.name ILIKE $${params.length} OR l.email ILIKE $${params.length} OR l.city ILIKE $${params.length})`);
  }
  if (f.country) {
    params.push(f.country);
    where.push(`l.country = $${params.length}`);
  }
  if (f.category) {
    params.push(f.category);
    where.push(`l.category = $${params.length}`);
  }
  if (f.source) {
    params.push(f.source);
    where.push(`l.source = $${params.length}`);
  }
  if (f.has_email) where.push(`l.email IS NOT NULL AND l.email <> ''`);
  const baseWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const listWhere = [...where];
  const listParams = [...params];
  if (f.stage && STAGES.some((s) => s.id === f.stage)) {
    listParams.push(f.stage);
    listWhere.push(`l.stage = $${listParams.length}`);
  }
  const order =
    f.sort === 'score'
      ? 'l.score DESC, l.created_at DESC, l.id DESC'
      : f.sort === 'activity'
        ? 'last_activity DESC, l.id DESC'
        : 'l.created_at DESC, l.id DESC';
  listParams.push(PER_PAGE, (page - 1) * PER_PAGE);

  const [counts, rows] = await Promise.all([
    q<{ stage: string; n: number }>(`SELECT l.stage, count(*)::int AS n FROM leads l ${baseWhere} GROUP BY l.stage`, params),
    q<Row>(
      `SELECT l.id, l.name, l.website, l.city, l.country, l.category, l.email, l.phone, l.score, l.stage,
              l.reply_category,
              GREATEST(l.updated_at, l.last_reply_at, l.last_contacted_at) AS last_activity
       FROM leads l
       ${listWhere.length ? `WHERE ${listWhere.join(' AND ')}` : ''}
       ORDER BY ${order}
       LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
      listParams,
    ),
  ]);

  const byStage = Object.fromEntries(counts.map((c) => [c.stage, c.n])) as Record<string, number>;
  const all = counts.reduce((a, c) => a + c.n, 0);
  const total = f.stage ? byStage[f.stage] ?? 0 : all;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const filtered = !!(f.q || f.country || f.category || f.source || f.has_email);

  const link = (patch: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    const merged: Record<string, string | number | undefined> = {
      stage: f.stage,
      q: f.q,
      country: f.country,
      category: f.category,
      source: f.source,
      has_email: f.has_email ? '1' : '',
      sort: f.sort === 'newest' ? '' : f.sort,
      ...patch,
    };
    for (const [k, v] of Object.entries(merged)) if (v !== undefined && v !== '' && !(k === 'page' && v === 1)) p.set(k, String(v));
    const s = p.toString();
    return `/admin/leads${s ? `?${s}` : ''}`;
  };

  return (
    <>
      <PageHead
        title="Leads"
        sub="Every business the app has found, and where each one is in the conversation."
        actions={
          <Link href="/admin/search" className="btn btn-primary">
            Find more leads
          </Link>
        }
      />

      <div className="tabs">
        <Link href={link({ stage: '', page: 1 })} className={!f.stage ? 'active' : ''}>
          All · {all}
        </Link>
        {STAGES.map((s) => (
          <Link key={s.id} href={link({ stage: s.id, page: 1 })} className={f.stage === s.id ? 'active' : ''}>
            {s.label} · {byStage[s.id] ?? 0}
          </Link>
        ))}
      </div>

      <form method="get" action="/admin/leads" className="card tight" style={{ marginBottom: 14 }}>
        {f.stage ? <input type="hidden" name="stage" value={f.stage} /> : null}
        <div className="row" style={{ alignItems: 'flex-end', gap: 10 }}>
          <div style={{ flex: '2 1 220px' }}>
            <label htmlFor="q">Search</label>
            <input id="q" name="q" type="text" defaultValue={f.q} placeholder="Name, email or city" />
          </div>
          <div style={{ flex: '1 1 140px' }}>
            <label htmlFor="country">Country</label>
            <select id="country" name="country" defaultValue={f.country}>
              <option value="">All countries</option>
              {Object.entries(COUNTRIES).map(([code, c]) => (
                <option key={code} value={code}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 180px' }}>
            <label htmlFor="category">Client type</label>
            <select id="category" name="category" defaultValue={f.category}>
              <option value="">All types</option>
              {Object.entries(CATEGORIES).map(([id, c]) => (
                <option key={id} value={id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 140px' }}>
            <label htmlFor="source">Source</label>
            <select id="source" name="source" defaultValue={f.source}>
              <option value="">All sources</option>
              {Object.entries(SOURCES).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div style={{ flex: '1 1 130px' }}>
            <label htmlFor="sort">Sort by</label>
            <select id="sort" name="sort" defaultValue={f.sort}>
              <option value="newest">Newest</option>
              <option value="score">Best score</option>
              <option value="activity">Last activity</option>
            </select>
          </div>
          <label className="check" style={{ marginBottom: 10 }}>
            <input type="checkbox" name="has_email" value="1" defaultChecked={f.has_email} />
            Has email
          </label>
          <div className="row" style={{ gap: 8, marginBottom: 2 }}>
            <button className="btn btn-dark">Filter</button>
            {filtered ? (
              <Link href={f.stage ? `/admin/leads?stage=${f.stage}` : '/admin/leads'} className="btn">
                Clear
              </Link>
            ) : null}
          </div>
        </div>
      </form>

      <ActionForm action={bulkLeads}>
        <div className="row between" style={{ marginBottom: 10 }}>
          <div className="row" style={{ gap: 8 }}>
            <span className="muted" style={{ fontSize: 13 }}>
              With the ticked leads:
            </span>
            <SubmitButton intent="draft" className="btn btn-primary btn-sm" pendingText="Writing emails…">
              Write first emails for selected
            </SubmitButton>
            <SubmitButton
              intent="dnc"
              className="btn btn-sm btn-danger"
              confirm="Mark the ticked leads as Do not contact? They will never be emailed again."
            >
              Mark do-not-contact
            </SubmitButton>
          </div>
          <span className="muted" style={{ fontSize: 13 }}>
            {total
              ? `Showing ${(page - 1) * PER_PAGE + 1}–${Math.min(page * PER_PAGE, total)} of ${total}`
              : 'No leads'}
          </span>
        </div>

        {rows.length === 0 ? (
          <div className="card">
            <Empty>
              {all === 0 && !filtered ? (
                <>
                  No leads yet. <Link href="/admin/search">Find your first leads</Link>.
                </>
              ) : (
                'No leads match these filters.'
              )}
            </Empty>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th style={{ width: 30 }}>
                    <SelectAll />
                  </th>
                  <th>Business</th>
                  <th>Location</th>
                  <th>Type</th>
                  <th>Contact</th>
                  <th style={{ textAlign: 'right' }}>Score</th>
                  <th>Stage</th>
                  <th>Last reply</th>
                  <th>Last activity</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <input type="checkbox" name="ids" value={r.id} aria-label={`Select ${r.name}`} />
                    </td>
                    <td style={{ minWidth: 180 }}>
                      <Link href={`/admin/leads/${r.id}`} style={{ fontWeight: 600 }}>
                        {r.name}
                      </Link>
                      {r.website ? (
                        <div className="muted" style={{ fontSize: 12 }}>
                          {hostOf(r.website)}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      {r.city || '—'}
                      <div className="muted" style={{ fontSize: 12 }}>
                        {countryName(r.country)}
                      </div>
                    </td>
                    <td style={{ fontSize: 13, maxWidth: 180 }}>{categoryLabel(r.category)}</td>
                    <td style={{ fontSize: 13, wordBreak: 'break-all', maxWidth: 220 }}>
                      {r.email || <span className="muted">No email</span>}
                      {r.phone ? (
                        <div className="muted" style={{ fontSize: 12 }}>
                          {r.phone}
                        </div>
                      ) : null}
                    </td>
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>{r.score}</td>
                    <td>
                      <StageBadge stage={r.stage} />
                    </td>
                    <td>{r.reply_category ? <ReplyBadge category={r.reply_category} /> : <span className="muted">—</span>}</td>
                    <td className="muted" style={{ fontSize: 13, whiteSpace: 'nowrap' }}>
                      {timeAgo(r.last_activity)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </ActionForm>

      {pages > 1 ? (
        <div className="row" style={{ justifyContent: 'center', marginTop: 16 }}>
          {page > 1 ? (
            <Link className="btn btn-sm" href={link({ page: page - 1 })}>
              ← Previous
            </Link>
          ) : null}
          <span className="muted" style={{ fontSize: 13 }}>
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Link className="btn btn-sm" href={link({ page: page + 1 })}>
              Next →
            </Link>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
