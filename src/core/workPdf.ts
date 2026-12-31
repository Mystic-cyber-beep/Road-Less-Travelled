import { A4, Pdf, ink, pdfCanShow, textWidth, wrap } from './pdf';
import type { Sheet } from './workReport';

/** The work report as an A4 PDF: the same words as the page and the screen, nothing more. */
const C = { ink: ink('#1D2B2A'), soft: ink('#5A6664'), line: ink('#D5DCDA'), wash: ink('#EDF4F3'), main: ink('#0B5A5E'), warn: ink('#9A3F10'), warnWash: ink('#FCF1EA') };
const M = 42, W = A4.w - 2 * M, FOOT = A4.h - 44;

export const pdfFits = (s: Sheet) => pdfCanShow(JSON.stringify(s).replace(/\\n/g, ' '));

export function pdfOf(s: Sheet): string {
  const d = new Pdf();
  let y = M;
  const room = (h: number) => { if (y + h > FOOT - 8) { d.page(); y = M; } };
  type Say = { bold?: boolean; ink?: typeof C.ink; x?: number; w?: number };
  const lead = (size: number) => size * 1.36;
  const say = (text: string, size: number, { bold, ink: colour = C.ink, x = M, w = W }: Say = {}) => {
    for (const l of wrap(text, size, w, bold)) { room(lead(size)); y += lead(size); d.text(l, x, y - size * 0.34, size, { bold, ink: colour }); }
  };
  const height = (text: string, size: number, w = W, bold = false) => wrap(text, size, w, bold).length * lead(size);
  const heading = (text: string, need = 40) => { room(34 + need); y += 16; say(text, 13, { bold: true, ink: C.main }); y += 3; };
  /** a name on the left, a value on the right, and a hairline under them */
  const pair = ([a, b]: [string, string], size = 10) => {
    const half = W / 2 - 8, la = wrap(a, size, half), lb = wrap(b, size, half, true), h = Math.max(la.length, lb.length) * lead(size) + 5;
    room(h);
    la.forEach((l, i) => d.text(l, M, y + 3 + lead(size) * (i + 0.75), size, { ink: C.soft }));
    lb.forEach((l, i) => d.text(l, M + W, y + 3 + lead(size) * (i + 0.75), size, { bold: true, right: true, ink: C.ink }));
    y += h; d.line(M, y, M + W, C.line);
  };

  // the top: what it is, whose, and when
  const [when, ...rest] = s.lines;
  say(s.title, 10, { bold: true, ink: C.main });
  y += 2; say(when, 20, { bold: true });
  y += 3; for (const l of rest) say(l, 9.5, { ink: C.soft });
  y += 12;
  const gap = 10, across = s.big.length > 4 ? 3 : s.big.length, bw = Math.min(W / 2, (W - gap * (across - 1)) / across);
  s.big.forEach((b, i) => {
    const x = M + (i % across) * (bw + gap);
    if (i && !(i % across)) y += 50 + gap;
    d.box(x, y, bw, 50, C.wash);
    d.text(b.value, x + 12, y + 24, textWidth(b.value, 17, true) > bw - 24 ? 13 : 17, { bold: true });
    d.text(b.label, x + 12, y + 40, 9.5, { ink: C.soft });
  });
  y += 50;

  if (s.warnings.length) {
    const w = W - 24, h = 14 + lead(10) + s.warnings.reduce((t, x) => t + height(x, 10, w), 0);
    y += 12; room(h);
    d.box(M, y, W, h, C.warnWash); d.box(M, y, 3, h, C.warn);
    y += 6; say('Please note', 10, { bold: true, ink: C.warn, x: M + 14, w });
    for (const x of s.warnings) say(x, 10, { x: M + 14, w });
    y += 8;
  }
  for (const p of s.parts) { heading(p.title); p.rows.forEach((x) => pair(x)); if (p.notes.length) y += 4; for (const n of p.notes) say(n, 9, { ink: C.soft }); }

  if (s.table) {
    heading('Day by day', 50);
    const narrow = s.table.head.map((h, i) => (i ? /^(Trips|Stops)/.test(h) ? 0.7 : 1.1 : 1.1)), cols = narrow.map((f) => (f / narrow.reduce((a, b) => a + b, 0)) * W), size = 9.5;
    const row = (cells: string[], bold: boolean) => {
      const lines = cells.map((c, i) => wrap(c, size, cols[i] - 8, bold)), h = Math.max(...lines.map((l) => l.length)) * 12 + 6;
      room(h); let x = M;
      lines.forEach((l, i) => { x += cols[i]; l.forEach((c, k) => d.text(c, i ? x : M, y + h - 5.5 - (l.length - 1 - k) * 12, size, { bold, right: i > 0, ink: bold ? C.soft : C.ink })); });
      y += h; d.line(M, y, M + W, C.line);
    };
    row(s.table.head, true);
    for (const r of s.table.rows) { if (y + 18 > FOOT - 8) { d.page(); y = M; row(s.table.head, true); } row(r, false); }
  }
  if (s.note) { heading('Note from the person who recorded it'); say(s.note, 10); }

  for (const day of s.days) {
    heading(day.heading, day.shifts.length ? 180 : 70); // a day's name stays with its first shift
    if (day.sum) { say(day.sum, 9.5, { ink: C.soft }); y += 4; }
    for (const x of day.shifts) {
      // what was entered on the left, what was recorded on the right: side by side, never mixed
      const half = (W - 14) / 2 - 24, size = 9.5, L = M + 12, R = M + (W + 14) / 2 + 12, side = (f: [string, string][]) => f.map(([a, b]) => { const v = wrap(b, size, half * 0.6, true); return { a: wrap(a, size, half - 10 - Math.max(...v.map((l) => textWidth(l, size, true)))), v }; });
      const lines = (f: ReturnType<typeof side>) => f.reduce((h, r) => h + Math.max(r.a.length, r.v.length) * 12.5 + 4, 0), a = side(x.entered), b = side(x.phone), h = Math.max(lines(a), lines(b)) + 30;
      room(h + 46);
      y += 4; say(x.head, 12, { bold: true }); y += 4;
      d.box(M, y, (W - 14) / 2, h, C.wash); if (x.phone.length) d.box(M + (W + 14) / 2, y, (W - 14) / 2, h, C.wash);
      for (const [f, at, title] of [[a, L, 'Entered by the worker'], [b, R, 'Recorded by the phone in that time']] as const) {
        if (!f.length) continue;
        let k = y + 17; d.text(title, at, k, size, { bold: true, ink: C.main }); k += 6;
        for (const r of f) { r.a.forEach((l, i) => d.text(l, at, k + 10 + i * 12.5, size, { ink: C.soft })); r.v.forEach((l, i) => d.text(l, at + half, k + 10 + i * 12.5, size, { bold: true, right: true })); k += Math.max(r.a.length, r.v.length) * 12.5 + 4; }
      }
      y += h + 3; say(x.when, 9, { ink: C.soft }); y += 6;
    }
    if (day.clients.length) {
      room(60); y += 4; say('Clients, entered by the worker', 10.5, { bold: true, ink: C.main }); day.clients.forEach((p) => pair(p));
      for (const n of day.shared) { y += 3; say(n, 9.5, { ink: C.warn }); }
      y += 6;
    }
    for (const t of day.trips) {
      const facts = t.facts.map(([a, b]) => `${a} ${b}`).join('  ·  '), notes = [...t.sorted, ...t.notes, ...(t.note ? [`Note: ${t.note}`] : [])];
      const beside = textWidth(t.head, 10.5, true) + textWidth(t.where, 10) + 16 <= W; // where it went shares the first line when there is room
      const h = height(t.head, 10.5, W, true) + (beside ? 0 : height(t.where, 10)) + height(facts, 9.5) + notes.reduce((a, x) => a + height(x, 9.5), 0) + 14;
      room(Math.min(h, 220)); // a trip stays on one page unless its notes are very long
      y += 6; say(t.head, 10.5, { bold: true });
      if (beside) d.text(t.where, M + W, y - 10.5 * 0.34, 10, { right: true }); else say(t.where, 10);
      say(facts, 9.5, { ink: C.soft });
      for (const x of t.sorted) say(x, 9.5);
      for (const x of t.notes) say(x, 9.5, { ink: C.warn });
      if (t.note) say(`Note: ${t.note}`, 9.5);
      y += 6; d.line(M, y, M + W, C.line);
    }
  }
  const about = 30 + s.about.reduce((a, x) => a + height(x, 9), 0);
  room(about); y += 14; say('What this is', 10, { bold: true }); for (const a of s.about) say(a, 9, { ink: C.soft });

  for (let p = 0; p < d.count; p++) {
    d.text(`${s.title} · ${when}`, M, A4.h - 26, 8, { ink: C.soft, page: p });
    d.text(`Page ${p + 1} of ${d.count}`, M + W, A4.h - 26, 8, { ink: C.soft, page: p, right: true });
  }
  return d.file(`${s.title}, ${when}`);
}
