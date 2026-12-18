import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from 'pdf-lib';
import { q, q1 } from './db';
import { getSettings } from './settings';
import { isPeriod, monthLabel, monthRange } from './clients';
import { money } from './format';

/* A4 in points */
const W = 595.28;
const H = 841.89;
const M = 48; // side margin
const TOP = 60; // top margin on continuation pages
const BOTTOM = 64; // keep clear for the footer

const NAVY = rgb(15 / 255, 42 / 255, 68 / 255);
const TEAL = rgb(14 / 255, 140 / 255, 127 / 255);
const TEAL_LIGHT = rgb(111 / 255, 214 / 255, 201 / 255);
const TEAL_SOFT = rgb(230 / 255, 244 / 255, 242 / 255);
const INK = rgb(29 / 255, 39 / 255, 51 / 255);
const MUTED = rgb(90 / 255, 101 / 255, 115 / 255);
const LINE = rgb(223 / 255, 229 / 255, 235 / 255);
const ZEBRA = rgb(247 / 255, 249 / 255, 251 / 255);
const RED = rgb(185 / 255, 28 / 255, 28 / 255);
const GREEN = rgb(21 / 255, 128 / 255, 61 / 255);
const WHITE = rgb(1, 1, 1);

/* Characters Helvetica (WinAnsi) cannot draw are transliterated or replaced. */
const TRANSLIT: Record<string, string> = {
  '\u2018': "'", '\u2019': "'", '\u201a': "'", '\u201b': "'",
  '\u201c': '"', '\u201d': '"', '\u201e': '"',
  '\u2013': '-', '\u2014': '-', '\u2212': '-', '\u2010': '-', '\u2011': '-',
  '\u2026': '...', '\u2022': '-', '\u00a0': ' ', '\u202f': ' ', '\u2009': ' ', '\u2007': ' ', '\u200b': '',
  '\t': '  ', '\r': '',
};

function makeSanitizer(font: PDFFont) {
  const ok = new Map<string, boolean>();
  return (input: unknown): string => {
    let out = '';
    for (const ch of String(input ?? '')) {
      const t = TRANSLIT[ch];
      if (t !== undefined) {
        out += t;
        continue;
      }
      const code = ch.codePointAt(0)!;
      if (code < 32 || (code >= 0x7f && code < 0xa0)) {
        out += ch === '\n' ? '\n' : ' ';
        continue;
      }
      let good = ok.get(ch);
      if (good === undefined) {
        try {
          font.encodeText(ch);
          good = true;
        } catch {
          good = false;
        }
        ok.set(ch, good);
      }
      out += good ? ch : '?';
    }
    return out;
  };
}

type Row = { cells: string[]; bold?: boolean; fill?: RGB; color?: RGB };

class Writer {
  doc: PDFDocument;
  font: PDFFont;
  bold: PDFFont;
  page!: PDFPage;
  y = 0;
  clean: (s: unknown) => string;
  contHeader: string;

  constructor(doc: PDFDocument, font: PDFFont, bold: PDFFont, contHeader: string) {
    this.doc = doc;
    this.font = font;
    this.bold = bold;
    this.clean = makeSanitizer(font);
    this.contHeader = contHeader;
  }

  newPage(continuation = true) {
    this.page = this.doc.addPage([W, H]);
    this.y = H - TOP;
    if (continuation) {
      this.page.drawRectangle({ x: 0, y: H - 6, width: W, height: 6, color: TEAL });
      this.text(this.contHeader, M, H - 34, 9, { color: MUTED });
      this.page.drawLine({ start: { x: M, y: H - 44 }, end: { x: W - M, y: H - 44 }, thickness: 0.6, color: LINE });
      this.y = H - 66;
    }
  }

  ensure(h: number) {
    if (this.y - h < BOTTOM) this.newPage(true);
  }

  width(s: string, size: number, bold = false) {
    return (bold ? this.bold : this.font).widthOfTextAtSize(this.clean(s), size);
  }

  text(s: string, x: number, y: number, size: number, o: { bold?: boolean; color?: RGB } = {}) {
    const t = this.clean(s);
    if (!t) return;
    this.page.drawText(t, { x, y, size, font: o.bold ? this.bold : this.font, color: o.color ?? INK });
  }

  /** Break text into lines that fit `maxW`. Honors newlines; splits very long words. */
  wrap(s: string, size: number, maxW: number, bold = false): string[] {
    const f = bold ? this.bold : this.font;
    const out: string[] = [];
    for (const para of this.clean(s).split('\n')) {
      const words = para.split(/ +/);
      let line = '';
      for (let word of words) {
        while (f.widthOfTextAtSize(word, size) > maxW && word.length > 1) {
          let cut = word.length - 1;
          while (cut > 1 && f.widthOfTextAtSize(word.slice(0, cut), size) > maxW) cut--;
          if (line) {
            out.push(line);
            line = '';
          }
          out.push(word.slice(0, cut));
          word = word.slice(cut);
        }
        const tryLine = line ? `${line} ${word}` : word;
        if (f.widthOfTextAtSize(tryLine, size) <= maxW) line = tryLine;
        else {
          if (line) out.push(line);
          line = word;
        }
      }
      out.push(line);
    }
    return out;
  }

  heading(s: string) {
    this.ensure(48);
    this.y -= 10;
    this.page.drawRectangle({ x: M, y: this.y - 3, width: 4, height: 16, color: TEAL });
    this.text(s, M + 12, this.y, 13, { bold: true, color: NAVY });
    this.y -= 22;
  }

  para(s: string, size = 10, color: RGB = INK) {
    const lines = this.wrap(s, size, W - 2 * M);
    for (const l of lines) {
      this.ensure(size + 4);
      this.text(l, M, this.y, size, { color });
      this.y -= size + 4;
    }
  }

  /**
   * Draw a table. `cols` are widths (sum = content width); `align` per column.
   * Header row is repeated on new pages. Cells wrap.
   */
  table(header: string[], cols: number[], align: ('l' | 'r')[], rows: Row[]) {
    const size = 9.5;
    const pad = 6;
    const lh = size + 3;
    const drawHeader = () => {
      this.ensure(22 + lh + 2 * pad);
      this.page.drawRectangle({ x: M, y: this.y - 8, width: W - 2 * M, height: 20, color: NAVY });
      let x = M;
      header.forEach((h, i) => {
        const tx = align[i] === 'r' ? x + cols[i] - pad - this.width(h, 8.5, true) : x + pad;
        this.text(h.toUpperCase(), tx, this.y - 1, 8.5, { bold: true, color: WHITE });
        x += cols[i];
      });
      this.y -= 16;
    };
    drawHeader();
    rows.forEach((r, ri) => {
      const wrapped = r.cells.map((c, i) => this.wrap(c, size, cols[i] - 2 * pad, r.bold));
      const n = Math.max(1, ...wrapped.map((w) => w.length));
      const h = n * lh + 2 * pad - 3;
      if (this.y - h < BOTTOM) {
        this.newPage(true);
        drawHeader();
      }
      const fill = r.fill ?? (ri % 2 === 1 ? ZEBRA : undefined);
      if (fill) this.page.drawRectangle({ x: M, y: this.y - h + 8, width: W - 2 * M, height: h, color: fill });
      let x = M;
      wrapped.forEach((lines, i) => {
        lines.forEach((l, li) => {
          const ty = this.y - pad + 4 - li * lh;
          const tx = align[i] === 'r' ? x + cols[i] - pad - this.width(l, size, r.bold) : x + pad;
          this.text(l, tx, ty - 4, size, { bold: r.bold, color: r.color });
        });
        x += cols[i];
      });
      this.page.drawLine({
        start: { x: M, y: this.y - h + 8 },
        end: { x: W - M, y: this.y - h + 8 },
        thickness: 0.5,
        color: LINE,
      });
      this.y -= h;
    });
    this.y -= 8;
  }
}

export type ClientRow = { id: number; name: string; business_name: string | null; currency: string; country: string | null };
export type LedgerRow = { entry_date: string; kind: string; category: string | null; description: string | null; amount: string };
export type TaskRow = { title: string; details: string | null; due_date: string | null; done_day: string | null; status: string };

function dayLabel(d: string | null) {
  if (!d) return 'No date';
  const [y, m, dd] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, dd)).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** Build the monthly PDF report for a client. `period` is YYYY-MM. */
export async function buildMonthlyReport(clientId: number, period: string, notes?: string | null): Promise<Uint8Array> {
  if (!isPeriod(period)) throw new Error('Period must be YYYY-MM');
  const client = await q1<ClientRow>('SELECT id, name, business_name, currency, country FROM clients WHERE id = $1', [
    clientId,
  ]);
  if (!client) throw new Error('Client not found');
  const r = monthRange(period);

  let brand = 'ClearDesk';
  try {
    brand = (await getSettings()).business_name || brand;
  } catch {
    /* default */
  }

  const [ledger, done, upcoming] = await Promise.all([
    q<LedgerRow>(
      `SELECT to_char(entry_date, 'YYYY-MM-DD') AS entry_date, kind, category, description, amount::text AS amount
       FROM ledger WHERE client_id = $1 AND entry_date >= $2::date AND entry_date < $3::date
       ORDER BY entry_date, id`,
      [clientId, r.start, r.next],
    ),
    q<TaskRow>(
      `SELECT title, details, to_char(due_date, 'YYYY-MM-DD') AS due_date,
              to_char(done_at AT TIME ZONE 'Asia/Karachi', 'YYYY-MM-DD') AS done_day, status
       FROM tasks WHERE client_id = $1 AND status = 'done'
         AND (done_at AT TIME ZONE 'Asia/Karachi') >= $2::date AND (done_at AT TIME ZONE 'Asia/Karachi') < $3::date
       ORDER BY done_at`,
      [clientId, r.start, r.next],
    ),
    q<TaskRow>(
      `SELECT title, details, to_char(due_date, 'YYYY-MM-DD') AS due_date, NULL AS done_day, status
       FROM tasks WHERE client_id = $1 AND status <> 'done'
         AND (due_date IS NULL OR due_date <= ($2::date + 45))
       ORDER BY due_date ASC NULLS LAST, id LIMIT 60`,
      [clientId, r.end],
    ),
  ]);

  return renderMonthlyReport({ brand, client, period, notes: notes ?? null, ledger, done, upcoming });
}

export type ReportData = {
  brand: string;
  client: ClientRow;
  period: string;
  notes: string | null;
  ledger: LedgerRow[];
  done: TaskRow[];
  upcoming: TaskRow[];
};

/** Pure renderer (no database access) - draws the report from already-loaded data. */
export async function renderMonthlyReport(data: ReportData): Promise<Uint8Array> {
  const { brand, client, period, notes, ledger, done, upcoming } = data;
  const r = monthRange(period);
  const cur = client.currency || 'USD';
  const income = ledger.filter((l) => l.kind === 'income');
  const expense = ledger.filter((l) => l.kind === 'expense');
  const sum = (a: LedgerRow[]) => a.reduce((s, l) => s + Number(l.amount), 0);
  const totalIn = sum(income);
  const totalOut = sum(expense);
  const net = totalIn - totalOut;
  const fmt = (n: number) => money(n, cur);

  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const business = client.business_name || client.name;
  const title = `Monthly report - ${monthLabel(period)}`;
  doc.setTitle(`${brand} ${title} - ${business}`.replace(/[^\x20-\x7e]/g, ''));
  doc.setAuthor(brand.replace(/[^\x20-\x7e]/g, ''));
  doc.setCreator(brand.replace(/[^\x20-\x7e]/g, ''));

  const w = new Writer(doc, font, bold, `${brand}  |  ${business}  |  ${title}`);
  w.newPage(false);

  /* Header band */
  const p = w.page;
  p.drawRectangle({ x: 0, y: H - 118, width: W, height: 118, color: NAVY });
  p.drawRectangle({ x: 0, y: H - 124, width: W, height: 6, color: TEAL });
  const isCD = brand === 'ClearDesk';
  if (isCD) {
    w.text('Clear', M, H - 52, 24, { bold: true, color: WHITE });
    w.text('Desk', M + w.width('Clear', 24, true), H - 52, 24, { bold: true, color: TEAL_LIGHT });
  } else {
    w.text(brand, M, H - 52, 24, { bold: true, color: WHITE });
  }
  w.text('Bookkeeping, accounts & paperwork management', M, H - 70, 9.5, { color: rgb(0.81, 0.88, 0.93) });
  const t1 = 'Monthly report';
  w.text(t1, W - M - w.width(t1, 10), H - 44, 10, { color: TEAL_LIGHT });
  const t2 = monthLabel(period);
  w.text(t2, W - M - w.width(t2, 18, true), H - 64, 18, { bold: true, color: WHITE });
  const bizLine = w.wrap(business, 13, W - 2 * M, true)[0] ?? '';
  w.text(bizLine, M, H - 100, 13, { bold: true, color: WHITE });

  w.y = H - 152;
  w.text(`Prepared for ${client.name}`, M, w.y, 10, { color: MUTED });
  const range = `Period: ${dayLabel(r.start)} to ${dayLabel(r.end)}`;
  w.text(range, W - M - w.width(range, 10), w.y, 10, { color: MUTED });
  w.y -= 14;
  const gen = `Issued ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Karachi' })}`;
  w.text(gen, W - M - w.width(gen, 9), w.y, 9, { color: MUTED });
  w.y -= 22;

  /* Summary boxes */
  const boxes: { label: string; value: string; color: RGB }[] = [
    { label: 'Income', value: fmt(totalIn), color: NAVY },
    { label: 'Expenses', value: fmt(totalOut), color: NAVY },
    { label: 'Net', value: fmt(net), color: net < 0 ? RED : GREEN },
    { label: 'Tasks done', value: String(done.length), color: NAVY },
  ];
  const gap = 10;
  const bw = (W - 2 * M - gap * 3) / 4;
  const bh = 62;
  boxes.forEach((b, i) => {
    const x = M + i * (bw + gap);
    p.drawRectangle({ x, y: w.y - bh, width: bw, height: bh, color: TEAL_SOFT, borderColor: rgb(0.78, 0.9, 0.88), borderWidth: 0.8 });
    p.drawRectangle({ x, y: w.y - 3, width: bw, height: 3, color: TEAL });
    w.text(b.label.toUpperCase(), x + 10, w.y - 20, 8, { bold: true, color: MUTED });
    let size = 15;
    while (size > 8 && w.width(b.value, size, true) > bw - 20) size -= 0.5;
    w.text(b.value, x + 10, w.y - 44, size, { bold: true, color: b.color });
  });
  w.y -= bh + 18;

  if (!ledger.length) {
    w.heading('Income & expenses');
    w.para('No income or expense entries were recorded for this month.', 10, MUTED);
  }

  /* Ledger tables grouped by category */
  const ledgerTable = (heading: string, rows: LedgerRow[], total: number) => {
    if (!rows.length) return;
    w.heading(heading);
    const groups = new Map<string, LedgerRow[]>();
    for (const l of rows) {
      const k = l.category?.trim() || 'Uncategorised';
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(l);
    }
    const sorted = [...groups.entries()].sort((a, b) => sum(b[1]) - sum(a[1]));
    const out: Row[] = [];
    for (const [cat, items] of sorted) {
      out.push({ cells: [cat, '', '', fmt(sum(items))], bold: true, fill: TEAL_SOFT, color: NAVY });
      for (const l of items) out.push({ cells: ['', dayLabel(l.entry_date), l.description || '-', fmt(Number(l.amount))] });
    }
    out.push({ cells: [`Total ${heading.toLowerCase()}`, '', '', fmt(total)], bold: true, fill: rgb(0.93, 0.95, 0.96), color: NAVY });
    const cw = W - 2 * M;
    w.table(['Category', 'Date', 'Description', 'Amount'], [cw * 0.24, cw * 0.17, cw * 0.39, cw * 0.2], ['l', 'l', 'l', 'r'], out);
  };
  ledgerTable('Income', income, totalIn);
  ledgerTable('Expenses', expense, totalOut);

  /* Work done */
  w.heading('Work done this month');
  if (!done.length) w.para('No tasks were completed this month.', 10, MUTED);
  else {
    const cw = W - 2 * M;
    w.table(
      ['Completed', 'Task'],
      [cw * 0.2, cw * 0.8],
      ['l', 'l'],
      done.map((t) => ({ cells: [dayLabel(t.done_day), t.details ? `${t.title}\n${t.details}` : t.title] })),
    );
  }

  /* Coming up */
  w.heading('Coming up next');
  if (!upcoming.length) w.para('Nothing is scheduled for the coming weeks yet.', 10, MUTED);
  else {
    const today = new Date().toISOString().slice(0, 10);
    const cw = W - 2 * M;
    w.table(
      ['Due', 'Task', 'Status'],
      [cw * 0.2, cw * 0.6, cw * 0.2],
      ['l', 'l', 'l'],
      upcoming.map((t) => {
        const overdue = !!t.due_date && t.due_date < today;
        return {
          cells: [
            dayLabel(t.due_date),
            t.title,
            overdue ? 'Overdue' : t.status === 'in_progress' ? 'In progress' : 'Pending',
          ],
          color: overdue ? RED : undefined,
        };
      }),
    );
  }

  /* Notes */
  if (notes && notes.trim()) {
    w.heading('Notes');
    w.para(notes.trim(), 10);
  }

  w.y -= 6;
  w.para(
    'This report summarises the records kept for you this month. If anything looks wrong or is missing, just reply or send a WhatsApp message and it will be corrected.',
    8.5,
    MUTED,
  );

  /* Footer on every page */
  const pages = doc.getPages();
  pages.forEach((pg, i) => {
    pg.drawLine({ start: { x: M, y: 42 }, end: { x: W - M, y: 42 }, thickness: 0.6, color: LINE });
    const left = w.clean(`Prepared by ${brand}  |  ${business}`).slice(0, 90);
    pg.drawText(left, { x: M, y: 28, size: 8, font, color: MUTED });
    const right = `Page ${i + 1} of ${pages.length}`;
    pg.drawText(right, { x: W - M - font.widthOfTextAtSize(right, 8), y: 28, size: 8, font, color: MUTED });
  });

  return doc.save();
}
