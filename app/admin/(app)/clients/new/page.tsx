import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { q1 } from '@/lib/db';
import { getLead } from '@/lib/leads';
import { COUNTRIES } from '@/lib/constants';
import { Notice, PageHead } from '@/components/ui';
import { ClientForm, type ClientDefaults } from '../forms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'New client' };

export default async function NewClientPage({ searchParams }: { searchParams: Promise<{ lead?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const leadId = Number(sp.lead);
  const lead = Number.isInteger(leadId) && leadId > 0 ? await getLead(leadId) : null;
  const existing = lead?.client_id
    ? await q1<{ id: number }>('SELECT id FROM clients WHERE id = $1', [lead.client_id])
    : lead?.email
      ? await q1<{ id: number }>('SELECT id FROM clients WHERE lower(email) = lower($1)', [lead.email])
      : null;

  const country = lead?.country && (COUNTRIES[lead.country] || lead.country === 'PK') ? lead.country : '';
  const initial: ClientDefaults = lead
    ? {
        lead_id: lead.id,
        name: lead.contact_name || lead.name,
        business_name: lead.name,
        email: lead.email,
        phone: lead.phone,
        country,
        currency: COUNTRIES[country]?.currency ?? (country === 'PK' ? 'PKR' : 'USD'),
        services: '',
        notes: lead.handover_summary || '',
      }
    : { currency: 'USD' };

  return (
    <>
      <PageHead
        title="New client"
        sub={
          lead ? (
            <>
              Converting lead <Link href={`/admin/leads/${lead.id}`}>{lead.name}</Link>. Saving marks the lead as won.
            </>
          ) : (
            'Add someone whose paperwork you will handle. You can invite them to their client area next.'
          )
        }
      />
      {existing ? (
        <div style={{ marginBottom: 16 }}>
          <Notice kind="warn">
            This lead is already a client. <Link href={`/admin/clients/${existing.id}`}>Open the client page</Link>.
          </Notice>
        </div>
      ) : null}
      <div className="card" style={{ maxWidth: 820 }}>
        <ClientForm initial={initial} mode="create" />
      </div>
    </>
  );
}
