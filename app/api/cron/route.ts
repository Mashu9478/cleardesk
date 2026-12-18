/**
 * Scheduled entry point. Vercel Cron calls GET /api/cron?slot=N with
 * "Authorization: Bearer $CRON_SECRET" (Vercel adds it automatically when CRON_SECRET is set).
 */
import { NextResponse } from 'next/server';
import { runCycle } from '@/lib/outreach';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorised' }, { status: 401 });
  }
  const slot = new URL(req.url).searchParams.get('slot') ?? '';
  try {
    const summary = await runCycle(`cron${slot ? ` #${slot}` : ''}`);
    return NextResponse.json({ ok: true, summary });
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
