import { requireClient } from '@/lib/auth';
import { Empty, PageHead } from '@/components/ui';
import { fmtSize, listDocs } from '@/lib/clients';
import { fmtDate } from '@/lib/format';
import UploadForm from './UploadForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Documents' };

export default async function PortalDocuments() {
  const me = await requireClient();
  const docs = await listDocs(me.id);
  return (
    <>
      <PageHead title="Documents" sub="Send us your papers here, and download anything we have prepared for you." />
      <div className="split">
        <div>
          {docs.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>File</th>
                    <th>From</th>
                    <th>Size</th>
                    <th>Added</th>
                  </tr>
                </thead>
                <tbody>
                  {docs.map((d) => (
                    <tr key={d.id}>
                      <td>
                        <a href={`/api/documents/${d.id}`} style={{ fontWeight: 600, wordBreak: 'break-word' }}>
                          {d.filename}
                        </a>
                        {d.note ? <div className="muted" style={{ fontSize: 13 }}>{d.note}</div> : null}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>{d.uploaded_by === 'client' ? 'You' : 'ClearDesk'}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{fmtSize(d.size)}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(d.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="card">
              <Empty>No documents yet. Upload your first one using the form.</Empty>
            </div>
          )}
        </div>
        <div className="card">
          <h3>Upload a document</h3>
          <UploadForm />
          <p className="muted" style={{ fontSize: 12.5, marginTop: 14, marginBottom: 0 }}>
            Your files are private. Only you and Hamas can see them.
          </p>
        </div>
      </div>
    </>
  );
}
