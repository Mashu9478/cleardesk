'use client';

import { useActionState, useEffect, useRef, useState, type ReactNode, startTransition, type FormEvent } from 'react';
import {
  addLedger,
  adminUpload,
  createClient,
  emailInvite,
  generateReport,
  updateClient,
  type FormState,
} from './actions';

/** Submit through a transition so React does not reset the fields (keeps input when validation fails). */
function keep(action: (fd: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => action(fd));
  };
}

const COUNTRY_OPTIONS = [
  { code: 'US', name: 'United States', currency: 'USD' },
  { code: 'GB', name: 'United Kingdom', currency: 'GBP' },
  { code: 'MY', name: 'Malaysia', currency: 'MYR' },
  { code: 'KW', name: 'Kuwait', currency: 'KWD' },
  { code: 'PK', name: 'Pakistan', currency: 'PKR' },
];
const CURRENCIES = ['USD', 'GBP', 'MYR', 'KWD', 'PKR', 'EUR', 'AED', 'SAR', 'QAR', 'CAD', 'AUD'];

function Feedback({ state }: { state: FormState }) {
  if (state.error) return <div className="notice error" style={{ margin: '10px 0' }}>{state.error}</div>;
  if (state.ok) return <div className="notice" style={{ margin: '10px 0' }}>{state.ok}</div>;
  return null;
}

/** Submit button that asks for confirmation first. */
export function ConfirmButton({
  message,
  children,
  className = 'btn btn-sm btn-danger',
}: {
  message: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="submit"
      className={className}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    >
      {children}
    </button>
  );
}

export type ClientDefaults = {
  id?: number;
  lead_id?: number | null;
  name?: string | null;
  business_name?: string | null;
  email?: string | null;
  phone?: string | null;
  country?: string | null;
  currency?: string | null;
  services?: string | null;
  notes?: string | null;
};

export function ClientForm({ initial, mode }: { initial: ClientDefaults; mode: 'create' | 'edit' }) {
  const [state, action, pending] = useActionState<FormState, FormData>(mode === 'create' ? createClient : updateClient, {});
  const [country, setCountry] = useState(initial.country || '');
  const [currency, setCurrency] = useState(
    initial.currency || COUNTRY_OPTIONS.find((c) => c.code === initial.country)?.currency || 'USD',
  );
  const [currencyTouched, setCurrencyTouched] = useState(mode === 'edit');
  const currencies = CURRENCIES.includes(currency) ? CURRENCIES : [currency, ...CURRENCIES];

  return (
    <form action={action} onSubmit={keep(action)}>
      {initial.id ? <input type="hidden" name="id" value={initial.id} /> : null}
      {initial.lead_id ? <input type="hidden" name="lead_id" value={initial.lead_id} /> : null}
      <div className="grid grid-2">
        <div className="field">
          <label htmlFor="c-name">Contact name</label>
          <input id="c-name" name="name" type="text" required defaultValue={initial.name ?? ''} />
        </div>
        <div className="field">
          <label htmlFor="c-biz">Business name</label>
          <input id="c-biz" name="business_name" type="text" defaultValue={initial.business_name ?? ''} />
        </div>
        <div className="field">
          <label htmlFor="c-email">Email</label>
          <input id="c-email" name="email" type="email" required defaultValue={initial.email ?? ''} />
          <div className="hint">The client signs in to their area with this email.</div>
        </div>
        <div className="field">
          <label htmlFor="c-phone">Phone / WhatsApp</label>
          <input id="c-phone" name="phone" type="tel" defaultValue={initial.phone ?? ''} />
        </div>
        <div className="field">
          <label htmlFor="c-country">Country</label>
          <select
            id="c-country"
            name="country"
            value={country}
            onChange={(e) => {
              setCountry(e.target.value);
              const cur = COUNTRY_OPTIONS.find((c) => c.code === e.target.value)?.currency;
              if (cur && !currencyTouched) setCurrency(cur);
            }}
          >
            <option value="">Other / not set</option>
            {COUNTRY_OPTIONS.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="c-cur">Currency for their accounts</label>
          <select
            id="c-cur"
            name="currency"
            value={currency}
            onChange={(e) => {
              setCurrency(e.target.value);
              setCurrencyTouched(true);
            }}
          >
            {currencies.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="c-services">Services agreed</label>
        <textarea
          id="c-services"
          name="services"
          defaultValue={initial.services ?? ''}
          placeholder={'e.g.\nMonthly bookkeeping\nSupplier invoices and payments follow-up\nLicence renewals'}
        />
      </div>
      <div className="field">
        <label htmlFor="c-notes">Private notes</label>
        <textarea id="c-notes" name="notes" defaultValue={initial.notes ?? ''} />
        <div className="hint">Only you see these. Clients never see notes.</div>
      </div>
      <Feedback state={state} />
      <button className="btn btn-primary" disabled={pending}>
        {pending ? 'Saving…' : mode === 'create' ? 'Create client' : 'Save changes'}
      </button>
    </form>
  );
}

export function AdminUploadForm({ clientId }: { clientId: number }) {
  const [state, action, pending] = useActionState<FormState, FormData>(adminUpload, {});
  const [tooBig, setTooBig] = useState(false);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);
  return (
    <form action={action} onSubmit={keep(action)} ref={ref}>
      <input type="hidden" name="client_id" value={clientId} />
      <div className="field">
        <label htmlFor="d-file">File (up to 3 MB)</label>
        <input
          id="d-file"
          name="file"
          type="file"
          required
          onChange={(e) => setTooBig((e.currentTarget.files?.[0]?.size ?? 0) > 3 * 1024 * 1024)}
        />
      </div>
      <div className="field">
        <label htmlFor="d-note">Note for the client (optional)</label>
        <input id="d-note" name="note" type="text" maxLength={500} />
      </div>
      {tooBig ? <div className="notice warn" style={{ marginBottom: 10 }}>That file is larger than 3 MB.</div> : null}
      <Feedback state={state} />
      <button className="btn btn-primary" disabled={pending || tooBig}>
        {pending ? 'Uploading…' : 'Upload'}
      </button>
    </form>
  );
}

export function LedgerForm({ clientId, defaultDate, categories }: { clientId: number; defaultDate: string; categories: string[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(addLedger, {});
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) {
      const f = ref.current;
      if (f) {
        (f.elements.namedItem('amount') as HTMLInputElement).value = '';
        (f.elements.namedItem('description') as HTMLInputElement).value = '';
      }
    }
  }, [state]);
  return (
    <form action={action} onSubmit={keep(action)} ref={ref}>
      <input type="hidden" name="client_id" value={clientId} />
      <div className="form-row">
        <div className="field">
          <label htmlFor="l-date">Date</label>
          <input id="l-date" name="entry_date" type="date" required defaultValue={defaultDate} />
        </div>
        <div className="field">
          <label htmlFor="l-kind">Type</label>
          <select id="l-kind" name="kind" defaultValue="expense">
            <option value="income">Income</option>
            <option value="expense">Expense</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="l-cat">Category</label>
          <input id="l-cat" name="category" type="text" list="ledger-cats" maxLength={100} placeholder="e.g. Rent" />
          <datalist id="ledger-cats">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
        <div className="field" style={{ gridColumn: 'span 2' }}>
          <label htmlFor="l-desc">Description</label>
          <input id="l-desc" name="description" type="text" maxLength={500} />
        </div>
        <div className="field">
          <label htmlFor="l-amt">Amount</label>
          <input id="l-amt" name="amount" type="text" inputMode="decimal" required placeholder="0.00" />
        </div>
        <div className="field">
          <button className="btn btn-primary" disabled={pending} style={{ width: '100%', justifyContent: 'center' }}>
            {pending ? 'Adding…' : 'Add entry'}
          </button>
        </div>
      </div>
      <Feedback state={state} />
    </form>
  );
}

export function ReportForm({ clientId, months }: { clientId: number; months: { value: string; label: string; exists: boolean }[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(generateReport, {});
  return (
    <form action={action} onSubmit={keep(action)}>
      <input type="hidden" name="client_id" value={clientId} />
      <div className="field">
        <label htmlFor="r-period">Month</label>
        <select id="r-period" name="period" defaultValue={months[1]?.value ?? months[0]?.value}>
          {months.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
              {m.exists ? ' (replace existing)' : ''}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="r-notes">Notes on the report (optional)</label>
        <textarea id="r-notes" name="notes" placeholder="e.g. Please send the December electricity bill." />
        <div className="hint">Printed on the report, visible to the client.</div>
      </div>
      <Feedback state={state} />
      <button className="btn btn-primary" disabled={pending}>
        {pending ? 'Building PDF…' : 'Generate PDF report'}
      </button>
    </form>
  );
}

export function EmailInviteButton({ clientId }: { clientId: number }) {
  const [state, action, pending] = useActionState<FormState, FormData>(emailInvite, {});
  return (
    <form action={action} onSubmit={keep(action)} className="inline-form">
      <input type="hidden" name="client_id" value={clientId} />
      <button className="btn btn-primary" disabled={pending}>
        {pending ? 'Sending…' : 'Email the invite'}
      </button>
      <Feedback state={state} />
    </form>
  );
}

export function CopyField({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="copy-box">
      <input type="text" readOnly value={value} onFocus={(e) => e.currentTarget.select()} aria-label="Invite link" />
      <button
        type="button"
        className="btn"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          } catch {
            /* ignore */
          }
        }}
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}
