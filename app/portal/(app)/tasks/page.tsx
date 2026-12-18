import { requireClient } from '@/lib/auth';
import { Badge, Empty, PageHead } from '@/components/ui';
import { REPEAT_LABEL, TASK_STATUS, fmtDay, listTasks, stampMs, type Task } from '@/lib/clients';
import { fmtDate } from '@/lib/format';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Tasks' };

function TaskTable({ tasks, done }: { tasks: Task[]; done?: boolean }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>Task</th>
            <th>Due</th>
            <th>{done ? 'Done on' : 'Status'}</th>
          </tr>
        </thead>
        <tbody>
          {tasks.map((t) => (
            <tr key={t.id}>
              <td>
                <div style={{ fontWeight: 600 }}>{t.title}</div>
                {t.details ? (
                  <div className="muted" style={{ fontSize: 13.5, whiteSpace: 'pre-wrap' }}>
                    {t.details}
                  </div>
                ) : null}
                {t.repeat !== 'none' ? (
                  <div className="muted" style={{ fontSize: 12.5 }}>
                    Repeats: {REPEAT_LABEL[t.repeat]?.toLowerCase()}
                  </div>
                ) : null}
              </td>
              <td style={{ whiteSpace: 'nowrap' }}>
                {t.overdue ? <Badge tone="red">Overdue · {fmtDay(t.due_date)}</Badge> : fmtDay(t.due_date)}
              </td>
              <td style={{ whiteSpace: 'nowrap' }}>
                {done ? (
                  fmtDate(t.done_at)
                ) : (
                  <Badge tone={TASK_STATUS[t.status]?.tone}>{TASK_STATUS[t.status]?.label ?? t.status}</Badge>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function PortalTasks() {
  const me = await requireClient();
  const tasks = await listTasks(me.id);
  const pending = tasks.filter((t) => t.status === 'pending');
  const progress = tasks.filter((t) => t.status === 'in_progress');
  const done = tasks
    .filter((t) => t.status === 'done')
    .sort((a, b) => stampMs(b.done_at) - stampMs(a.done_at));

  return (
    <>
      <PageHead title="Tasks" sub="Everything we are working on for you. This list updates as soon as work is done." />
      {!tasks.length ? (
        <div className="card">
          <Empty>No tasks yet. Once we agree what to handle, each piece of work will appear here.</Empty>
        </div>
      ) : (
        <div className="stack">
          <section>
            <h2>In progress ({progress.length})</h2>
            {progress.length ? <TaskTable tasks={progress} /> : <p className="muted">Nothing in progress right now.</p>}
          </section>
          <section>
            <h2>Pending ({pending.length})</h2>
            {pending.length ? <TaskTable tasks={pending} /> : <p className="muted">Nothing waiting.</p>}
          </section>
          <section>
            <h2>Done ({done.length})</h2>
            {done.length ? <TaskTable tasks={done} done /> : <p className="muted">Completed tasks will appear here.</p>}
          </section>
        </div>
      )}
    </>
  );
}
