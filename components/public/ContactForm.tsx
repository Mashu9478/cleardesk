'use client';

import { useActionState, useEffect, useState, startTransition, type FormEvent } from 'react';
import { submitEnquiry, type EnquiryState } from './actions';
import { IconCheck, IconWhatsApp } from './Icons';

/** Submit through a transition so React does not reset the fields (keeps input when validation fails). */
function keep(action: (fd: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => action(fd));
  };
}

export default function ContactForm({ whatsappUrl }: { whatsappUrl: string }) {
  const [state, action, pending] = useActionState<EnquiryState, FormData>(submitEnquiry, {});
  const [startedAt, setStartedAt] = useState('');
  useEffect(() => setStartedAt(String(Date.now())), []);

  if (state.ok) {
    return (
      <div className="thanks" role="status">
        <div className="ok">
          <IconCheck />
        </div>
        <h3>Thank you{state.name ? `, ${state.name}` : ''}!</h3>
        <p>Your message has arrived. Hamas will reply personally within one working day.</p>
        <a className="pbtn pbtn-wa" href={whatsappUrl} target="_blank" rel="noopener noreferrer">
          <IconWhatsApp /> In a hurry? Message on WhatsApp
        </a>
      </div>
    );
  }

  return (
    <form action={action} onSubmit={keep(action)} className="pform">
      <div>
        <label htmlFor="cf-name">Your name</label>
        <input id="cf-name" name="name" type="text" required maxLength={120} autoComplete="name" />
      </div>
      <div>
        <label htmlFor="cf-email">Email</label>
        <input id="cf-email" name="email" type="email" required maxLength={200} autoComplete="email" />
      </div>
      <div>
        <label htmlFor="cf-business">
          Business name <span className="opt">(if any)</span>
        </label>
        <input id="cf-business" name="business" type="text" maxLength={200} autoComplete="organization" />
      </div>
      <div>
        <label htmlFor="cf-country">Country</label>
        <select id="cf-country" name="country" defaultValue="">
          <option value="" disabled>
            Choose…
          </option>
          <option value="US">United States</option>
          <option value="GB">United Kingdom</option>
          <option value="MY">Malaysia</option>
          <option value="KW">Kuwait</option>
          <option value="PK">Pakistan</option>
          <option value="OTHER">Somewhere else</option>
        </select>
      </div>
      <div className="full">
        <label htmlFor="cf-help">What do you need help with?</label>
        <textarea
          id="cf-help"
          name="help"
          required
          maxLength={4000}
          placeholder="e.g. I sell online and my receipts and invoices are all over the place. I'd like someone to keep my books and remind me of deadlines."
        />
      </div>
      <div className="full">
        <label htmlFor="cf-wa">
          WhatsApp number <span className="opt">(optional, with country code)</span>
        </label>
        <input id="cf-wa" name="whatsapp" type="tel" maxLength={40} autoComplete="tel" placeholder="+44 7…" />
      </div>
      <div className="hp" aria-hidden="true">
        <label htmlFor="cf-site">Leave this empty</label>
        <input id="cf-site" name="company_website" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <input type="hidden" name="started_at" value={startedAt} />
      {state.error ? (
        <div className="err full" role="alert">
          {state.error}
        </div>
      ) : null}
      <div className="submit full">
        <button className="pbtn pbtn-primary" disabled={pending}>
          {pending ? 'Sending…' : 'Send message'}
        </button>
        <small>Your details are private and only used to reply to you.</small>
      </div>
    </form>
  );
}
