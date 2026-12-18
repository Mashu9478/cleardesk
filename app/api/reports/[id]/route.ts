import { getSession } from '@/lib/auth';
import { q1 } from '@/lib/db';
import { contentDisposition } from '@/lib/clients';

export const dynamic = 'force-dynamic';

/** Download a monthly report PDF. Allowed for the admin, or for the client it belongs to. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return new Response('Not found', { status: 404 });

  const [admin, client] = await Promise.all([getSession('admin'), getSession('client')]);
  if (!admin && !client) return new Response('Please sign in', { status: 401 });

  const r = await q1<{ client_id: number; period: string; pdf_b64: string; business: string; status: string }>(
    `SELECT r.client_id, r.period, r.pdf_b64, COALESCE(NULLIF(c.business_name, ''), c.name) AS business, c.status
     FROM reports r JOIN clients c ON c.id = r.client_id WHERE r.id = $1`,
    [id],
  );
  if (!r) return new Response('Not found', { status: 404 });

  let allowed = false;
  if (admin) allowed = !!(await q1('SELECT 1 FROM admin_users WHERE id = $1', [admin.id]));
  if (!allowed && client) allowed = client.id === r.client_id && r.status !== 'archived';
  if (!allowed) return new Response('Not found', { status: 404 });

  const body = Buffer.from(r.pdf_b64, 'base64');
  const slug = r.business.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'client';
  const inline = new URL(req.url).searchParams.get('view') === '1';
  return new Response(new Uint8Array(body), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Length': String(body.length),
      'Content-Disposition': contentDisposition(`ClearDesk-report-${r.period}-${slug}.pdf`, inline),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
