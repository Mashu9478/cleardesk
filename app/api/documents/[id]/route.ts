import { getSession } from '@/lib/auth';
import { q1 } from '@/lib/db';
import { contentDisposition } from '@/lib/clients';

export const dynamic = 'force-dynamic';

/** Download a document. Allowed for the admin, or for the client who owns it. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return new Response('Not found', { status: 404 });

  const [admin, client] = await Promise.all([getSession('admin'), getSession('client')]);
  if (!admin && !client) return new Response('Please sign in', { status: 401 });

  const doc = await q1<{ client_id: number; filename: string; mime: string | null; data_b64: string; status: string }>(
    `SELECT d.client_id, d.filename, d.mime, d.data_b64, c.status
     FROM documents d JOIN clients c ON c.id = d.client_id WHERE d.id = $1`,
    [id],
  );
  if (!doc) return new Response('Not found', { status: 404 });

  let allowed = false;
  if (admin) allowed = !!(await q1('SELECT 1 FROM admin_users WHERE id = $1', [admin.id]));
  if (!allowed && client) allowed = client.id === doc.client_id && doc.status !== 'archived';
  if (!allowed) return new Response('Not found', { status: 404 });

  const body = Buffer.from(doc.data_b64, 'base64');
  const stored = doc.mime || 'application/octet-stream';
  // Never serve active content (HTML, SVG, scripts) with its own type.
  const mime = /^(text\/html|application\/xhtml|image\/svg|text\/xml|application\/xml|text\/javascript|application\/(x-)?javascript)/i.test(stored) ? 'application/octet-stream' : stored;
  // Only PDFs and plain images may open in the browser; everything else downloads.
  const inline =
    new URL(req.url).searchParams.get('view') === '1' && /^(application\/pdf|image\/(png|jpe?g|gif|webp))$/.test(mime);
  const headers: Record<string, string> = {
    'Content-Type': mime,
    'Content-Length': String(body.length),
    'Content-Disposition': contentDisposition(doc.filename, inline),
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  };
  if (!inline) headers['Content-Security-Policy'] = "default-src 'none'; sandbox";
  return new Response(new Uint8Array(body), { headers });
}
