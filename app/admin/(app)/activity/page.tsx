import { requireAdmin } from '@/lib/auth';
import { q, q1 } from '@/lib/db';
import { fmtDateTime, timeAgo } from '@/lib/format';
import { hasClaude } from '@/lib/ai';
import { mailConfigured } from '@/lib/mail';
import { getSettings } from '@/lib/settings';
import { Badge, Empty, Notice, PageHead, Stat } from '@/components/ui';
import SubmitButton from '../search/SubmitButton';
import { checkRepliesAction, runCycleAction, testEmailAction } from './actions';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type JobRow = {
  id: number;
  job: string;
  started_at: string;
  finished_at: string | null;
  summary: Record<string, unknown> | null;
  error: string | null;
};

const JOB_LABEL: Record<string, string> = {
  cycle: 'Full cycle',
  check_replies: 'Check replies',
};

function SummaryList({ summary }: { summary: Record<string, unknown> | null }) {
  if (!summary) return <span className="muted">—</span>;
  const entries = Object.entries(summary);
  if (!entries.length) return <span className="muted">—</span>;
  return (
    <div style={{ display: 'grid', gap: 2, fontSize: 13 }}>
      {entries.map(([k, v]) => (
        <div key={k}>
          <strong>{k}:</strong>{' '}
          {v && typeof v === 'object'
            ? Object.entries(v as Record<string, unknown>)
                .map(([a, b]) => `${a}: ${typeof b === 'object' ? JSON.stringify(b) : String(b)}`)
                .join(', ')
            : String(v)}
        </div>
      ))}
    </div>
  );
}

function duration(a: string, b: string | null) {
  if (!b) return 'running…';
  const s = (new Date(b).getTime() - new Date(a).getTime()) / 1000;
  return s < 60 ? `${s.toFixed(1)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
}

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireAdmin();
  const { ok, err } = await searchParams;
  const [s, runs, lastCycle] = await Promise.all([
    getSettings(),
    q<JobRow>('SELECT * FROM job_runs ORDER BY started_at DESC LIMIT 50'),
    q1<{ started_at: string; finished_at: string | null }>(
      "SELECT started_at, finished_at FROM job_runs WHERE job = 'cycle' ORDER BY started_at DESC LIMIT 1",
    ),
  ]);
  const gmail = mailConfigured(s);
  const claude = hasClaude(s);

  return (
    <div className="stack">
      <PageHead
        title="Activity log"
        sub="Every automatic and manual run of the outreach engine."
        actions={
          <>
            <form action={runCycleAction}>
              <SubmitButton pendingText="Running… (up to a minute)">Run a full cycle now</SubmitButton>
            </form>
            <form action={checkRepliesAction}>
              <SubmitButton className="btn" pendingText="Checking…">
                Check replies now
              </SubmitButton>
            </form>
            <form action={testEmailAction}>
              <SubmitButton className="btn" pendingText="Sending…">
                Send test email to me
              </SubmitButton>
            </form>
          </>
        }
      />
      {ok ? <Notice>{ok}</Notice> : null}
      {err ? <Notice kind="error">{err}</Notice> : null}

      <div className="grid grid-3">
        <Stat
          label="Gmail"
          value={gmail ? <Badge tone="green">Connected</Badge> : <Badge tone="red">Not connected</Badge>}
          sub={gmail ? s.gmail_address : 'Add your Gmail app password in Settings'}
        />
        <Stat
          label="Claude (AI writing)"
          value={claude ? <Badge tone="green">Key set</Badge> : <Badge tone="amber">No key</Badge>}
          sub={claude ? `Writer: ${s.claude_model_writer}` : 'Built-in templates and keyword sorting are used'}
        />
        <Stat
          label="Last cycle"
          value={lastCycle ? timeAgo(lastCycle.started_at) : 'Never'}
          sub={lastCycle ? fmtDateTime(lastCycle.started_at) : 'Runs automatically once deployed'}
        />
      </div>

      <Notice>
        The cycle runs automatically six times a day (about every 4 hours). Each run checks Gmail for replies and
        answers them, writes due follow-ups, sends approved emails within your daily limit and business hours, runs
        one automatic search and drafts first emails for the best new leads.
      </Notice>

      {runs.length === 0 ? (
        <div className="card">
          <Empty>No runs yet.</Empty>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Job</th>
                <th>Started</th>
                <th>Duration</th>
                <th>Summary</th>
                <th>Error</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r) => (
                <tr key={r.id}>
                  <td>
                    {JOB_LABEL[r.job] ?? r.job}
                    {r.summary && typeof r.summary.trigger === 'string' ? (
                      <div className="hint">{String(r.summary.trigger)}</div>
                    ) : null}
                  </td>
                  <td>{fmtDateTime(r.started_at)}</td>
                  <td>{duration(r.started_at, r.finished_at)}</td>
                  <td>
                    <SummaryList
                      summary={
                        r.summary
                          ? Object.fromEntries(Object.entries(r.summary).filter(([k]) => k !== 'trigger'))
                          : null
                      }
                    />
                  </td>
                  <td>{r.error ? <span style={{ color: 'var(--red)', fontSize: 13 }}>{r.error}</span> : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
