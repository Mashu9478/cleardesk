/**
 * Gmail transport: SMTP (nodemailer) for sending, IMAP (imapflow + mailparser) for reading replies.
 * Uses Hamas's personal Gmail with an App Password (settings.gmail_address / gmail_app_password).
 * No database access here — lib/outreach/* decides what to send and what to do with replies.
 */
import { randomBytes } from 'node:crypto';
import nodemailer from 'nodemailer';
import { ImapFlow } from 'imapflow';
import { simpleParser, type AddressObject } from 'mailparser';
import type { Settings } from './settings';

export function mailConfigured(s: Pick<Settings, 'gmail_address' | 'gmail_app_password'>): boolean {
  return !!s.gmail_address?.trim() && !!s.gmail_app_password?.trim();
}

/** Our own Message-ID, so replies can be matched back to the message row. */
export function makeMessageId(dbId: number | string): string {
  return `<cd.${dbId}.${randomBytes(6).toString('hex')}@cleardesk.mail>`;
}

/** Normalise a Message-ID to the "<...>" form we store. */
export function normMsgId(id: string | null | undefined): string | null {
  if (!id) return null;
  const t = id.trim();
  if (!t) return null;
  return t.startsWith('<') ? t : `<${t}>`;
}

/* ------------------------------------------------------------------ */
/* Sending                                                            */
/* ------------------------------------------------------------------ */

export type OutgoingMail = {
  to: string;
  subject: string;
  text: string;
  /** Message-ID to use (from makeMessageId). Generated when omitted. */
  messageId?: string;
  inReplyTo?: string | null;
  references?: string[];
  /** Adds List-Unsubscribe headers (mailto + this URL). */
  unsubscribeUrl?: string | null;
  replyTo?: string;
};

function transport(s: Settings) {
  return nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: s.gmail_address.trim(), pass: s.gmail_app_password.replace(/\s+/g, '') },
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
}

/** Send one plain-text email. Throws on failure; returns the Message-ID used. */
export async function sendMail(s: Settings, m: OutgoingMail): Promise<{ messageId: string }> {
  if (!mailConfigured(s)) throw new Error('Gmail is not connected (address or app password missing)');
  const messageId = m.messageId || makeMessageId('sys');
  const headers: Record<string, string> = {};
  if (m.unsubscribeUrl) {
    headers['List-Unsubscribe'] = `<mailto:${s.gmail_address.trim()}?subject=unsubscribe>, <${m.unsubscribeUrl}>`;
  }
  const refs = (m.references ?? []).filter(Boolean);
  await transport(s).sendMail({
    from: { name: s.sender_name || s.business_name, address: s.gmail_address.trim() },
    to: m.to,
    subject: m.subject,
    text: m.text,
    messageId,
    ...(m.inReplyTo ? { inReplyTo: m.inReplyTo } : {}),
    ...(refs.length ? { references: refs } : {}),
    ...(m.replyTo ? { replyTo: m.replyTo } : {}),
    headers,
  });
  return { messageId };
}

/* ------------------------------------------------------------------ */
/* Reading                                                            */
/* ------------------------------------------------------------------ */

export type InboundMail = {
  uid: number;
  messageId: string | null;
  inReplyTo: string | null;
  references: string[];
  from: string; // lower-case address
  fromName: string;
  subject: string;
  /** Reply text with quoted history removed. */
  text: string;
  /** Full text (used for bounce detection). */
  rawText: string;
  date: Date;
  /** Auto-Submitted / X-Autoreply style headers present. */
  autoHeader: boolean;
  /** From mailer-daemon / postmaster. */
  isBounce: boolean;
};

function firstAddress(a: AddressObject | AddressObject[] | undefined): { address: string; name: string } {
  const obj = Array.isArray(a) ? a[0] : a;
  const v = obj?.value?.[0];
  return { address: (v?.address || '').toLowerCase(), name: v?.name || '' };
}

/** Very small HTML → text fallback for HTML-only mails. */
function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h\d)>/gi, '\n')
    .replace(/<blockquote[\s\S]*?<\/blockquote>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n');
}

/**
 * Remove quoted history from a reply: lines starting with '>' and everything from
 * "On … wrote:" (may wrap over two lines), "-----Original Message-----", Outlook
 * "From: … Sent: …" blocks and "________________" separators.
 */
export function stripQuoted(text: string): string {
  let t = (text || '').replace(/\r\n/g, '\n');
  const cutPatterns: RegExp[] = [
    /^[ \t]*On [^\n]{0,300}(\n[^\n]{0,200})?\bwrote:[ \t]*$/im,
    /^[ \t]*Le [^\n]{0,300}a écrit ?:[ \t]*$/im,
    /^[ \t]*-{2,}\s*Original Message\s*-{2,}/im,
    /^[ \t]*-{2,}\s*Forwarded message\s*-{2,}/im,
    /^[ \t]*_{8,}[ \t]*$/m,
    /^[ \t]*From:[^\n]*\n[ \t]*(Sent|Date):[^\n]*/im,
  ];
  for (const re of cutPatterns) {
    const m = re.exec(t);
    if (m) t = t.slice(0, m.index);
  }
  t = t
    .split('\n')
    .filter((line) => !/^[ \t]*>/.test(line))
    .join('\n');
  return t.replace(/\n{3,}/g, '\n\n').trim();
}

export type FetchResult = { mails: InboundMail[]; lastUid: number; more: boolean };

/**
 * Read INBOX messages with UID > sinceUid (first run, sinceUid = 0: only the last 7 days).
 * At most `limit` messages are returned, oldest first. `lastUid` is the highest UID that is
 * safe to store as the new watermark; `more` says there are still unread ones left.
 */
export async function fetchNewMail(s: Settings, sinceUid: number, limit = 25): Promise<FetchResult> {
  if (!mailConfigured(s)) throw new Error('Gmail is not connected (address or app password missing)');
  const client = new ImapFlow({
    host: 'imap.gmail.com',
    port: 993,
    secure: true,
    auth: { user: s.gmail_address.trim(), pass: s.gmail_app_password.replace(/\s+/g, '') },
    logger: false,
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
    disableAutoIdle: true,
  });
  const mails: InboundMail[] = [];
  let lastUid = sinceUid;
  let more = false;
  await client.connect();
  try {
    const lock = await client.getMailboxLock('INBOX');
    try {
      const mailbox = client.mailbox;
      const uidNext = mailbox && typeof mailbox === 'object' ? Number(mailbox.uidNext ?? 0) : 0;
      const found =
        sinceUid > 0
          ? await client.search({ uid: `${sinceUid + 1}:*` }, { uid: true })
          : await client.search({ since: new Date(Date.now() - 7 * 86400_000) }, { uid: true });
      // "N:*" always matches the newest message even if its UID < N, so filter again.
      const uids = (found || []).filter((u) => u > sinceUid).sort((a, b) => a - b);
      const batch = uids.slice(0, limit);
      more = uids.length > batch.length;

      if (batch.length) {
        for await (const msg of client.fetch(
          batch.join(','),
          { uid: true, source: { maxLength: 800_000 } },
          { uid: true },
        )) {
          try {
            if (!msg.source) continue;
            const p = await simpleParser(msg.source);
            const from = firstAddress(p.from);
            const rawText = p.text || (typeof p.html === 'string' ? htmlToText(p.html) : '') || '';
            const refsHeader = p.references;
            const references = (Array.isArray(refsHeader) ? refsHeader : refsHeader ? [refsHeader] : [])
              .flatMap((r) => r.split(/\s+/))
              .map((r) => normMsgId(r))
              .filter((r): r is string => !!r);
            const autoSubmitted = String(p.headers.get('auto-submitted') ?? '').toLowerCase();
            const precedence = String(p.headers.get('precedence') ?? '').toLowerCase();
            const autoHeader =
              (!!autoSubmitted && autoSubmitted !== 'no') ||
              p.headers.has('x-autoreply') ||
              p.headers.has('x-autorespond') ||
              /auto_reply|auto-reply/.test(precedence);
            mails.push({
              uid: msg.uid,
              messageId: normMsgId(p.messageId),
              inReplyTo: normMsgId(typeof p.inReplyTo === 'string' ? p.inReplyTo : null),
              references,
              from: from.address,
              fromName: from.name,
              subject: p.subject || '',
              text: stripQuoted(rawText).slice(0, 8000),
              rawText: rawText.slice(0, 20000),
              date: p.date || new Date(),
              autoHeader,
              isBounce: /mailer-daemon|postmaster/i.test(from.address),
            });
          } catch (e) {
            console.error('[mail] could not parse message uid', msg.uid, (e as Error).message);
          }
        }
        lastUid = batch[batch.length - 1];
      }
      // Nothing (more) to read: move the watermark to the mailbox head so we never rescan.
      if (!more && uidNext > 1) lastUid = Math.max(lastUid, uidNext - 1);
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => client.close());
  }
  mails.sort((a, b) => a.uid - b.uid);
  return { mails, lastUid, more };
}
