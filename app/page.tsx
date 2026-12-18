import type { Metadata } from 'next';
import './public.css';
import { getContact } from '@/components/public/contact';
import { SiteFooter, SiteHeader } from '@/components/public/SiteChrome';
import ContactForm from '@/components/public/ContactForm';
import {
  IconBook,
  IconBox,
  IconBuilding,
  IconCalendar,
  IconCart,
  IconCheck,
  IconClock,
  IconFolder,
  IconGlobe,
  IconHandshake,
  IconLaptop,
  IconLedger,
  IconLock,
  IconMail,
  IconPaper,
  IconReport,
  IconShield,
  IconStore,
  IconWhatsApp,
} from '@/components/public/Icons';

export const revalidate = 600;

export const metadata: Metadata = {
  title: { absolute: 'ClearDesk — Your paperwork, handled' },
  description:
    'Done-for-you bookkeeping, accounts and paperwork management for busy small-business owners, freelancers and online sellers in the US, UK, Malaysia and Kuwait. A small monthly fee, agreed after a short chat.',
};

const SERVICES = [
  {
    icon: IconLedger,
    title: 'Bookkeeping & accounts',
    text: 'Your income and expenses recorded, sorted into categories and kept up to date every month.',
  },
  {
    icon: IconPaper,
    title: 'Paperwork handling',
    text: 'Forms, letters, registrations and renewals prepared and filed for you, start to finish.',
  },
  {
    icon: IconFolder,
    title: 'Document organisation',
    text: 'Receipts, invoices and contracts named, filed and easy to find whenever you need them.',
  },
  {
    icon: IconCalendar,
    title: 'Deadline & task scheduling',
    text: 'Every due date tracked, with reminders and work planned well before anything is late.',
  },
  {
    icon: IconHandshake,
    title: 'Middleman / admin support',
    text: 'We deal with offices, suppliers and service providers on your behalf, so you do not have to.',
  },
  {
    icon: IconReport,
    title: 'Monthly PDF report',
    text: 'A clear summary each month: money in and out, work done, and what is coming up next.',
  },
];

const STEPS = [
  { title: 'A short chat', text: 'Tell us about your business and the paperwork that eats your time. Ten minutes is enough.' },
  { title: 'Agree the scope', text: 'We agree exactly what we will handle for you and a small monthly fee that suits your business.' },
  { title: 'Hand it over', text: 'Send your papers, photos of receipts or give access to the accounts we will look after.' },
  { title: 'We do the work', text: 'We get on with it, and you can watch every task and document in your private client area.' },
];

const AUDIENCE = [
  { icon: IconStore, title: 'Small business owners', text: 'No admin staff, and every evening lost to receipts and forms.' },
  { icon: IconCart, title: 'Online sellers', text: 'Orders, fees, refunds and supplier bills from many platforms, kept in one place.' },
  { icon: IconLaptop, title: 'Freelancers & consultants', text: 'Invoices, expenses and paperwork kept tidy while you do client work.' },
  {
    icon: IconBuilding,
    title: 'Clinics, academies, restaurants & printers',
    text: 'Busy front-line businesses with suppliers, staff and renewals to keep on top of.',
  },
  {
    icon: IconGlobe,
    title: 'Overseas owners with paperwork in Pakistan',
    text: 'Business or property paperwork in Pakistan handled on the ground for you, while you live abroad.',
  },
];

const COUNTRY_LIST = [
  { code: 'US', name: 'United States', note: 'Remote support' },
  { code: 'UK', name: 'United Kingdom', note: 'Remote support' },
  { code: 'MY', name: 'Malaysia', note: 'Remote support' },
  { code: 'KW', name: 'Kuwait', note: 'Remote support' },
];

const FAQ = [
  {
    q: 'Are my documents and details kept confidential?',
    a: 'Yes. Your documents are stored in your own private client area that only you and Hamas can open, behind a password. They are never shared with anyone else, never sold, and are used only to do the work you asked for. If you stop using the service, we can delete everything on request.',
  },
  {
    q: 'How does pricing work?',
    a: 'It is a small monthly fee that depends on how much paperwork you have and what you want us to handle. We agree it with you after a short chat, before any work starts, so there are no surprises.',
  },
  {
    q: 'Which countries do you work with?',
    a: 'We work with business owners in the United States, United Kingdom, Malaysia and Kuwait, fully remotely. We also handle paperwork in Pakistan for owners who live overseas.',
  },
  {
    q: 'What happens to my existing accountant or tax filing?',
    a: 'Nothing changes there. We are not a replacement for a certified accountant or tax adviser. We keep your records organised and ready, and can work alongside your accountant so that filing time is quicker and easier for everyone.',
  },
  {
    q: 'How do I start?',
    a: 'Send a message using the form below or on WhatsApp. Hamas will reply personally, set up a short chat, and once we agree what to handle you get your own client login.',
  },
];

export default async function Home() {
  const contact = await getContact();
  return (
    <div className="site">
      <SiteHeader contact={contact} />
      <main id="top">
        {/* Hero */}
        <section className="hero">
          <div className="wrap">
            <div>
              <div className="eyebrow">
                <i /> Bookkeeping, accounts &amp; paperwork management
              </div>
              <h1>
                Your paperwork, <span>handled.</span>
              </h1>
              <p className="lead">
                Hand over your bookkeeping, accounts and day-to-day admin for a small monthly fee. We keep everything
                organised and on time, and you can see exactly what we are doing.
              </p>
              <div className="cta">
                <a className="pbtn pbtn-primary" href="#contact">
                  Book a free 10-minute chat
                </a>
                <a className="pbtn pbtn-wa" href={contact.whatsappUrl} target="_blank" rel="noopener noreferrer">
                  <IconWhatsApp /> Chat on WhatsApp
                </a>
              </div>
              <ul className="reassure">
                <li>
                  <IconCheck /> Fee agreed after a free chat
                </li>
                <li>
                  <IconLock /> Private client login
                </li>
                <li>
                  <IconClock /> Reply within one working day
                </li>
              </ul>
            </div>
            <div className="hero-visual" aria-hidden="true">
              <div className="sheet s1" />
              <div className="sheet s2" />
              <div className="tidy">
                <div className="t-head">
                  <b>This month</b>
                  <span className="chip">On track</span>
                </div>
                <ul>
                  <li>
                    <span className="tick">
                      <IconCheck stroke="#fff" />
                    </span>
                    Receipts recorded &amp; categorised
                  </li>
                  <li>
                    <span className="tick">
                      <IconCheck stroke="#fff" />
                    </span>
                    Supplier invoices filed
                  </li>
                  <li>
                    <span className="tick">
                      <IconCheck stroke="#fff" />
                    </span>
                    Licence renewal submitted
                  </li>
                  <li className="pending">
                    <span className="open" />
                    Monthly report — due on the 3rd
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* Services */}
        <section className="sec" id="services">
          <div className="wrap">
            <div className="sec-head">
              <div className="kicker">Services</div>
              <h2>What we take off your plate</h2>
              <p>The admin that keeps a business running, done for you each month, so you can focus on your customers.</p>
            </div>
            <div className="pgrid c3">
              {SERVICES.map((s) => (
                <article className="svc" key={s.title}>
                  <div className="ico">
                    <s.icon />
                  </div>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section className="sec alt" id="how">
          <div className="wrap">
            <div className="sec-head center">
              <div className="kicker">How it works</div>
              <h2>Four simple steps</h2>
              <p>Getting started takes a few days, not weeks.</p>
            </div>
            <ol className="steps">
              {STEPS.map((s) => (
                <li key={s.title}>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Who it's for */}
        <section className="sec" id="who">
          <div className="wrap">
            <div className="sec-head">
              <div className="kicker">Who it&apos;s for</div>
              <h2>Made for busy owners without an office team</h2>
              <p>If paperwork keeps piling up while you run the business, this is for you.</p>
            </div>
            <div className="pgrid c2">
              {AUDIENCE.map((a) => (
                <div className="who" key={a.title}>
                  <div className="ico">
                    <a.icon />
                  </div>
                  <div>
                    <h3>{a.title}</h3>
                    <p>{a.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Client area */}
        <section className="sec alt" id="client-area">
          <div className="wrap showcase">
            <div>
              <div className="kicker">Your client area</div>
              <h2>You always see what we&apos;re doing</h2>
              <p className="sub">
                Every client gets a private login. No chasing for updates: it is all there whenever you want to look.
              </p>
              <ul className="points">
                <li>
                  <span className="dot">
                    <IconCheck />
                  </span>
                  <div>
                    <b>Tasks, done and pending</b>
                    <span>See what has been finished and what is coming up, with due dates.</span>
                  </div>
                </li>
                <li>
                  <span className="dot">
                    <IconFolder />
                  </span>
                  <div>
                    <b>Your documents in one place</b>
                    <span>Upload receipts and papers, and download anything we have prepared.</span>
                  </div>
                </li>
                <li>
                  <span className="dot">
                    <IconReport />
                  </span>
                  <div>
                    <b>A monthly PDF report</b>
                    <span>Income, expenses and work done, summarised clearly every month.</span>
                  </div>
                </li>
              </ul>
            </div>
            <div>
              <div className="mock" aria-hidden="true">
                <div className="chrome">
                  <i />
                  <i />
                  <i />
                  <span>Client area</span>
                </div>
                <div className="body">
                  <div className="side">
                    <b>
                      Clear<em>Desk</em>
                    </b>
                    <span className="on">Overview</span>
                    <span>Tasks</span>
                    <span>Documents</span>
                    <span>Reports</span>
                  </div>
                  <div className="content">
                    <div className="tiles">
                      <div className="tile">
                        <small>Pending</small>
                        <strong>3</strong>
                      </div>
                      <div className="tile">
                        <small>Done this month</small>
                        <strong>12</strong>
                      </div>
                      <div className="tile">
                        <small>Documents</small>
                        <strong>48</strong>
                      </div>
                    </div>
                    <div className="list">
                      <div>
                        <span>Record October receipts</span>
                        <span className="pill done">Done</span>
                      </div>
                      <div>
                        <span>Renew trade licence</span>
                        <span className="pill todo">Due 28 Nov</span>
                      </div>
                      <div>
                        <span>Reply to supplier about invoice</span>
                        <span className="pill done">Done</span>
                      </div>
                      <div>
                        <span>Monthly report: October</span>
                        <span className="pill pdf">PDF</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <p className="caption">Illustration of the client area. Example data only.</p>
            </div>
          </div>
        </section>

        {/* Trusted with */}
        <section className="sec" id="trusted">
          <div className="wrap">
            <div className="sec-head">
              <div className="kicker">Already trusted with</div>
              <h2>Real businesses, handled today</h2>
              <p>ClearDesk already looks after the paperwork for:</p>
            </div>
            <div className="pgrid c2">
              <div className="trust">
                <div className="flag">
                  <IconBook />
                </div>
                <div>
                  <h3>An education platform in Malaysia</h3>
                  <p>Records, admin and paperwork kept in order month after month.</p>
                </div>
              </div>
              <div className="trust">
                <div className="flag">
                  <IconBox />
                </div>
                <div>
                  <h3>A printing &amp; packaging business in Pakistan</h3>
                  <p>Accounts, documents and day-to-day admin handled for the owners.</p>
                </div>
              </div>
            </div>
            <p className="fineprint">Client names are kept private. That is how we treat yours, too.</p>
          </div>
        </section>

        {/* Where we work */}
        <section className="sec alt" id="where">
          <div className="wrap">
            <div className="sec-head center">
              <div className="kicker">Where we work</div>
              <h2>Remote, wherever you are</h2>
              <p>Everything is done online, so distance is never a problem.</p>
            </div>
            <div className="pgrid c4">
              {COUNTRY_LIST.map((c) => (
                <div className="country" key={c.code}>
                  <div className="code">{c.code}</div>
                  <h3>{c.name}</h3>
                  <p>{c.note}</p>
                </div>
              ))}
            </div>
            <p className="remote-note">
              Living abroad with paperwork in Pakistan? We can handle that on the ground for you too.
            </p>
          </div>
        </section>

        {/* FAQ */}
        <section className="sec" id="faq">
          <div className="wrap">
            <div className="sec-head center">
              <div className="kicker">FAQ</div>
              <h2>Questions people ask</h2>
            </div>
            <div className="faq">
              {FAQ.map((f, i) => (
                <details key={f.q} open={i === 0}>
                  <summary>{f.q}</summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Contact */}
        <section className="sec contact" id="contact">
          <div className="wrap grid">
            <div className="intro">
              <div className="kicker">Get in touch</div>
              <h2>Book a free 10-minute chat</h2>
              <p>
                Tell us a little about your business and the paperwork you want off your desk. Hamas will reply
                personally and suggest a time to talk. There is no obligation.
              </p>
              <div className="direct">
                <a className="line" href={contact.whatsappUrl} target="_blank" rel="noopener noreferrer">
                  <IconWhatsApp />
                  <span>
                    <small>WhatsApp</small>
                    {contact.whatsappDisplay}
                  </span>
                </a>
                <a className="line" href={`mailto:${contact.email}`}>
                  <IconMail />
                  <span>
                    <small>Email</small>
                    {contact.email}
                  </span>
                </a>
                <div className="safe">
                  <IconShield />
                  <span>Your details are private and never shared or sold.</span>
                </div>
              </div>
            </div>
            <div className="formcard">
              <h3>Send a message</h3>
              <p>It takes a minute. We reply within one working day.</p>
              <ContactForm whatsappUrl={contact.whatsappUrl} />
            </div>
          </div>
        </section>
      </main>
      <SiteFooter contact={contact} />
    </div>
  );
}
