import type { Metadata } from 'next';
import { getContact } from '@/components/public/contact';

export const revalidate = 600;
export const metadata: Metadata = {
  title: 'Privacy notice',
  description: 'How ClearDesk collects, uses and protects your information.',
};

export default async function PrivacyPage() {
  const c = await getContact();
  return (
    <article className="doc">
      <h1>Privacy notice</h1>
      <p className="updated">Plain and short, because your privacy should be easy to understand.</p>

      <p>
        {c.businessName} provides bookkeeping, accounts and paperwork management for small businesses. This notice
        explains what information we collect, why, and what you can ask us to do with it.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>
          <strong>When you contact us:</strong> your name, email address, business name, country, your message and, if
          you give it, your WhatsApp number.
        </li>
        <li>
          <strong>When you become a client:</strong> your contact details, the documents you share with us (such as
          receipts, invoices, letters and forms), the income and expense records we keep for you, and the tasks and
          reports we prepare.
        </li>
        <li>
          <strong>When you use the client area:</strong> a secure login cookie so you stay signed in. We do not use
          advertising or tracking cookies.
        </li>
      </ul>

      <h2>How we use it</h2>
      <p>
        Only to reply to you and to provide the service you asked for: keeping your records, handling your paperwork,
        tracking deadlines and preparing your reports. We may contact you about your work with us.
      </p>

      <h2>Who can see it</h2>
      <p>
        Your client area and documents are private and protected by your password. Only you and the person handling
        your account can see them. We never sell your information, and we never share it with anyone except where you
        have asked us to (for example, sending a form to an office on your behalf) or where the law requires it.
      </p>

      <h2>How long we keep it</h2>
      <p>
        We keep your records for as long as you are a client, and afterwards only as long as needed to hand them back
        to you or as the law requires.
      </p>

      <h2>Your choices</h2>
      <p>
        You can ask for a copy of your information, ask us to correct it, or ask us to delete it at any time. Just email{' '}
        <a href={`mailto:${c.email}`}>{c.email}</a> and we will take care of it.
      </p>

      <h2>Contact</h2>
      <p>
        Questions about privacy? Email <a href={`mailto:${c.email}`}>{c.email}</a> or message us on{' '}
        <a href={c.whatsappUrl} target="_blank" rel="noopener noreferrer">
          WhatsApp ({c.whatsappDisplay})
        </a>
        .
      </p>
    </article>
  );
}
