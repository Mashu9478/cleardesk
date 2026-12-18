import Link from 'next/link';
import type { ContactInfo } from './contact';
import { IconMenu, IconWhatsApp, LogoMark } from './Icons';

const NAV = [
  { href: '/#services', label: 'Services' },
  { href: '/#how', label: 'How it works' },
  { href: '/#who', label: "Who it's for" },
  { href: '/#faq', label: 'FAQ' },
  { href: '/#contact', label: 'Contact' },
];

export function Logo() {
  return (
    <Link href="/" className="logo" aria-label="ClearDesk home">
      <LogoMark />
      <span>
        Clear<b>Desk</b>
      </span>
    </Link>
  );
}

export function SiteHeader({ contact }: { contact: ContactInfo }) {
  return (
    <header className="site-header">
      <div className="wrap bar">
        <Logo />
        <nav className="links" aria-label="Main">
          {NAV.map((n) => (
            <a key={n.href} href={n.href}>
              {n.label}
            </a>
          ))}
        </nav>
        <div className="actions">
          <Link href="/portal/login" className="login">
            Client login
          </Link>
          <a className="pbtn pbtn-wa pbtn-sm" href={contact.whatsappUrl} target="_blank" rel="noopener noreferrer">
            <IconWhatsApp />
            <span className="wa-label">Chat on WhatsApp</span>
            <span className="sr-only">Chat on WhatsApp</span>
          </a>
          <details className="menu">
            <summary aria-label="Open menu">
              <IconMenu />
            </summary>
            <div className="panel">
              {NAV.map((n) => (
                <a key={n.href} href={n.href}>
                  {n.label}
                </a>
              ))}
              <Link href="/portal/login">Client login</Link>
            </div>
          </details>
        </div>
      </div>
    </header>
  );
}

export function SiteFooter({ contact }: { contact: ContactInfo }) {
  const year = new Date().getFullYear();
  return (
    <footer className="site-footer">
      <div className="wrap bar">
        <div>
          <Logo />
          <p className="tag">Bookkeeping, accounts &amp; paperwork management.</p>
        </div>
        <nav aria-label="Footer">
          <a href="/#services">Services</a>
          <a href="/#contact">Contact</a>
          <Link href="/privacy">Privacy</Link>
          <Link href="/portal/login">Client login</Link>
          <a href={`mailto:${contact.email}`}>{contact.email}</a>
        </nav>
        <div>
          &copy; {year} {contact.businessName}. All rights reserved.
        </div>
      </div>
    </footer>
  );
}
