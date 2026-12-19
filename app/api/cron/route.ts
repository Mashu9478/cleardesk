/**
 * Scheduled entry point. Vercel Cron calls GET /api/cron?slot=N with
 * "Authorization: Bearer $CRON_SECRET" (Vercel adds it automatically when CRON_SECRET is set).
 */
import { NextResponse } from 'next/server';
import { runCycle } from '@/lib/outreach';
import { redraftQueuedFirstEmails } from '@/lib/outreach/draft';
import { claude } from '@/lib/ai';
import { getSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const url = new URL(req.url);
  // Vercel Cron sends the Bearer header; ?key= lets an operator trigger a run from a link.
  const ok = !!secret && (req.headers.get('authorization') === `Bearer ${secret}` || url.searchParams.get('key') === secret);
  if (!ok) {
    return NextResponse.json({ error: 'unauthorised' }, { status: 401 });
  }
  const slot = url.searchParams.get('slot') ?? '';
  // Operator action: rewrite queued first emails with Claude (in batches; call again until remaining = 0).
  // Operator diagnostic: one tiny Claude call with each configured model; reports errors only, never the key.
  if (url.searchParams.get('action') === 'claudetest') {
    const st = await getSettings();
    const result: Record<string, string> = {
      build: (process.env.VERCEL_GIT_COMMIT_SHA || 'local').slice(0, 7),
      writer_model: st.claude_model_writer,
      fast_model: st.claude_model_fast,
    };
    for (const m of ['writer', 'fast'] as const) {
      try {
        const t = await claude(st, { model: m, prompt: 'Reply with the single word OK.', maxTokens: 10 });
        result[m] = `ok: ${t.slice(0, 20)}`;
      } catch (e) {
        result[m] = `error: ${(e as Error).message.slice(0, 300)}`;
      }
    }
    return NextResponse.json(result);
  }
  if (url.searchParams.get('action') === 'redraft') {
    try {
      return NextResponse.json({ ok: true, redraft: await redraftQueuedFirstEmails(Date.now() + 55_000) });
    } catch (e) {
      return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
    }
  }
  try {
    const summary = await runCycle(`cron${slot ? ` #${slot}` : ''}`);
    return NextResponse.json({ ok: true, summary });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
