import { requireClient } from '@/lib/auth';
import { Empty, PageHead, Stat } from '@/components/ui';
import { currentMonth, fmtSize, ledgerTotals, listReports, monthLabel } from '@/lib/clients';
import { fmtDate, money } from '@/lib/format';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Reports' };

export default async function PortalReports() {
  const me = await requireClient();
  const month = currentMonth();
  const [reports, totals] = await Promise.all([listReports(me.id), ledgerTotals(me.id, month)]);
  const cur = me.currency || 'USD';

  return (
    <>
      <PageHead title="Reports" sub="Your monthly PDF reports, plus a quick look at this month so far." />

      <h2>{monthLabel(month)} so far</h2>
      <div className="grid grid-3" style={{ marginBottom: 8 }}>
        <Stat label="Income" value={money(totals.income, cur)} />
        <Stat label="Expenses" value={money(totals.expense, cur)} />
        <Stat
          label="Net"
          value={<span style={{ color: totals.net < 0 ? 'var(--red)' : undefined }}>{money(totals.net, cur)}</span>}
          sub={`${totals.count} ${totals.count === 1 ? 'entry' : 'entries'} recorded`}
        />
      </div>
      <p className="muted" style={{ fontSize: 13, marginBottom: 26 }}>
        Figures update as we record your income and expenses. The full breakdown is in your monthly report.
      </p>

      <h2>Monthly reports</h2>
      {reports.length ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Month</th>
                <th>Notes</th>
                <th>Issued</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {reports.map((r) => (
                <tr key={r.id}>
                  <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{monthLabel(r.period)}</td>
                  <td className="muted" style={{ whiteSpace: 'pre-wrap' }}>{r.notes || '—'}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(r.created_at)}</td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <a className="btn btn-sm" href={`/api/reports/${r.id}?view=1`} target="_blank" rel="noopener">
                      View
                    </a>{' '}
                    <a className="btn btn-sm btn-primary" href={`/api/reports/${r.id}`}>
                      Download PDF <span style={{ opacity: 0.8 }}>({fmtSize(r.size)})</span>
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card">
          <Empty>Your first monthly report will appear here after the end of the month.</Empty>
        </div>
      )}
    </>
  );
}
