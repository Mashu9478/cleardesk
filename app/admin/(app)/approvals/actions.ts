'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { approveMessage, discardMessage, sendMessageNow } from '@/lib/outreach';

const back = (kind: 'ok' | 'err', msg: string): never => redirect(`/admin/approvals?${kind}=${encodeURIComponent(msg)}`);
const edits = (f: FormData) => ({ subject: String(f.get('subject') ?? ''), body: String(f.get('body') ?? '') });

function refresh() {
  revalidatePath('/admin/approvals');
  revalidatePath('/admin', 'layout');
}

export async function approveAction(f: FormData) {
  await requireAdmin();
  const id = Number(f.get('id'));
  let error = '';
  try {
    await approveMessage(id, edits(f));
  } catch (e) {
    error = (e as Error).message;
  }
  refresh();
  if (error) back('err', error);
  back('ok', 'Approved — it will go out in the next sending run (within business hours in their country).');
}

export async function approveSendAction(f: FormData) {
  await requireAdmin();
  const id = Number(f.get('id'));
  let error = '';
  try {
    await approveMessage(id, edits(f));
    const r = await sendMessageNow(id);
    if (!r.ok) error = `Approved, but not sent: ${r.error}`;
  } catch (e) {
    error = (e as Error).message;
  }
  refresh();
  if (error) back('err', error);
  back('ok', 'Approved and sent.');
}

export async function discardAction(f: FormData) {
  await requireAdmin();
  const id = Number(f.get('id'));
  let error = '';
  try {
    await discardMessage(id);
  } catch (e) {
    error = (e as Error).message;
  }
  refresh();
  if (error) back('err', error);
  back('ok', 'Discarded.');
}

export async function approveAllAction(f: FormData) {
  await requireAdmin();
  const ids = String(f.get('ids') ?? '')
    .split(',')
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0);
  let done = 0;
  for (const id of ids) {
    try {
      await approveMessage(id);
      done++;
    } catch {
      /* already handled elsewhere */
    }
  }
  refresh();
  back('ok', `${done} message${done === 1 ? '' : 's'} approved. They go out in the next sending runs, within the daily limit.`);
}
