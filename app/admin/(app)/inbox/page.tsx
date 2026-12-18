import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { REPLY_CATEGORIES, countryName } from '@/lib/constants';
import { q } from '@/lib/db';
import { fmtDateTime, timeAgo } from '@/lib/format';
import { Badge, Empty, PageHead, ReplyBadge, StageBadge } from '@/components/ui';

export const dynamic = 'force-dynamic';

type Row = {
  id: number;
  lead_id: number;
  subject: string | null;
  body: string | null;
  category: string | null;
  ai_summary: string | null;
  created_at: string;
  from_addr: string | null;
  name: string;
  city: string | null;
  country: string | null;
  stage: string;
  answer_body: string | null;
  answer_status: string | null;
  answer_at: string | null;
  answer_kind: string | null;
};

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ cat?: string }> }) {
  await requireAdmin();
  const { cat: rawCat } = await searchParams;
  const cat = REPLY_CATEGORIES.some((c) => c.id === rawCat) ? rawCat! : '';

  const [rows, counts] = await Promise.all([
    q<Row>(
      `SELECT m.id, m.lead_id, m.subject, m.body, m.category, m.ai_summary, m.created_at, m.from_addr,
              l.name, l.city, l.country, l.stage,
              a.body AS answer_body, a.status AS answer_status, coalesce(a.sent_at, a.created_at) AS answer_at, a.kind AS answer_kind
       FROM messages m
       JOIN leads l ON l.id = m.lead_id
       LEFT JOIN LATERAL (
         SELECT o.body, o.status, o.sent_at, o.created_at, o.kind FROM messages o
         WHERE o.lead_id = m.lead_id AND o.direction = 'out' AND o.kind IN ('ai_reply','manual')
           AND o.status IN ('sent','approved','pending_approval') AND o.created_at >= m.created_at
         ORDER BY o.created_at LIMIT 1
       ) a ON true
       WHERE m.direction = 'in' ${cat ? 'AND m.category = $1' : ''}
       ORDER BY m.created_at DESC
       LIMIT 100`,
      cat ? [cat] : [],
    ),
    q<{ category: string | null; n: number }>(
      "SELECT category, count(*)::int AS n FROM messages WHERE direction = 'in' GROUP BY category",
    ),
  ]);
  const total = counts.reduce((a, c) => a + c.n, 0);
  const countOf = (id: string) => counts.find((c) => c.category === id)?.n ?? 0;

  return (
    <div className="stack">
      <PageHead
        title="Replies"
        sub="Every reply from a lead, sorted automatically. Interested people and price questions are handed to you."
      />

      <nav className="tabs">
        <Link href="/admin/inbox" className={!cat ? 'active' : ''}>
          All ({total})
        </Link>
        {REPLY_CATEGORIES.map((c) => (
          <Link key={c.id} href={`/admin/inbox?cat=${c.id}`} className={cat === c.id ? 'active' : ''}>
            {c.label} ({countOf(c.id)})
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <div className="card">
          <Empty>{cat ? 'No replies in this group yet.' : 'No replies yet. They appear here after each check of your Gmail.'}</Empty>
        </div>
      ) : (
        rows.map((r) => (
          <div key={r.id} className="card">
            <div className="row between" style={{ marginBottom: 8 }}>
              <div className="row">
                <strong>
                  <Link href={`/admin/leads/${r.lead_id}`}>{r.name}</Link>
                </strong>
                <span className="muted">{[r.city, countryName(r.country)].filter(Boolean).join(', ')}</span>
                <ReplyBadge category={r.category} />
                <StageBadge stage={r.stage} />
              </div>
              <span className="muted" title={fmtDateTime(r.created_at)}>
                {timeAgo(r.created_at)}
              </span>
            </div>
            {r.ai_summary ? (
              <p style={{ marginBottom: 10 }}>
                <strong>Summary:</strong> {r.ai_summary}
              </p>
            ) : null}
            <div className="thread">
              <div className="mail in">
                <div className="meta">
                  <span>From {r.from_addr}</span>
                  {r.subject ? <span>· {r.subject}</span> : null}
                  <span>· {fmtDateTime(r.created_at)}</span>
                </div>
                <div className="body">{(r.body ?? '').slice(0, 2500)}</div>
              </div>
              {r.answer_body ? (
                <div className="mail out">
                  <div className="meta">
                    <span>Our answer</span>
                    {r.answer_kind === 'manual' ? <Badge>written by you</Badge> : <Badge tone="blue">AI</Badge>}
                    {r.answer_status === 'sent' ? (
                      <Badge tone="green">sent {fmtDateTime(r.answer_at)}</Badge>
                    ) : r.answer_status === 'pending_approval' ? (
                      <Badge tone="amber">waiting approval</Badge>
                    ) : (
                      <Badge tone="blue">approved, sending soon</Badge>
                    )}
                  </div>
                  <div className="body">{r.answer_body.slice(0, 2500)}</div>
                </div>
              ) : null}
            </div>
            <div className="row" style={{ marginTop: 10 }}>
              <Link className="btn btn-sm" href={`/admin/leads/${r.lead_id}`}>
                Open conversation
              </Link>
            </div>
          </div>
        ))
      )}
    </div>
  );
}
