'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { checkReplies, runCycle, sendTestEmail } from '@/lib/outreach';
import { withJobRun } from '@/lib/outreach/cycle';

const back = (kind: 'ok' | 'err', msg: string): never => redirect(`/admin/activity?${kind}=${encodeURIComponent(msg)}`);

/** "a: 1, b: 2" from a summary object (nested objects flattened one level). */
function describe(o: Record<string, unknown>): string {
  return Object.entries(o)
    .filter(([k]) => k !== 'trigger')
    .map(([k, v]) =>
      v && typeof v === 'object'
        ? `${k} (${Object.entries(v as Record<string, unknown>).map(([a, b]) => `${a}: ${b}`).join(', ')})`
        : `${k}: ${v}`,
    )
    .join(' · ');
}

export async function runCycleAction() {
  await requireAdmin();
  let msg = '';
  let error = '';
  try {
    const r = await runCycle('manual');
    msg = r.skipped ? `Not started: ${r.skipped}.` : `Cycle finished — ${describe(r)}`;
  } catch (e) {
    error = (e as Error).message;
  }
  revalidatePath('/admin', 'layout');
  if (error) back('err', `Cycle failed: ${error}`);
  back('ok', msg);
}

export async function checkRepliesAction() {
  await requireAdmin();
  let msg = '';
  let error = '';
  try {
    const r = await withJobRun('check_replies', () => checkReplies());
    msg = `Replies checked — ${describe(r)}`;
  } catch (e) {
    error = (e as Error).message;
  }
  revalidatePath('/admin', 'layout');
  if (error) back('err', `Could not check replies: ${error}`);
  back('ok', msg);
}

export async function testEmailAction() {
  await requireAdmin();
  const r = await sendTestEmail();
  if (!r.ok) back('err', `Test email failed: ${r.error}`);
  back('ok', 'Test email sent — check your inbox.');
}
