import { FORM_RULES, FormLine, COLUMNS, LineKey, USUAL, WorkForm, LINES, low, payDays, payKey, wordOf } from './workForm';
import { fromBase64, cleanJpeg } from './jpeg';
import { calendarName } from './workCalendar';
import { A4, Pdf, ink, pdfCanShow, textWidth, wrap } from './pdf';
import { clockAt } from './tripTime';
import { unitsAreMiles } from './units';
import { NOT_A, Report, cell, dur, esc, jobLine, shortDay } from './workReport';
import { weekOf } from './workWeek';

/**
 * A worker's own report laid out on a business's form. Every figure comes from the report as it stands (workReport.ts
 * and workWeek.ts); nothing is worked out again here. What the form doesn't ask for is taken out of the report before
 * anything is laid out, and places, trips and full names are never laid out at all. The screen, the PDF, the page and
 * the spreadsheet all print this one `FormPage`. Pure.
 */
export interface FormRow { kind: 'day' | 'more' | 'client' | 'note' | 'total'; cells: string[] }
export type FormBlock =
  | { key: 'days'; heading: string; head: string[]; rows: FormRow[] }
  | { key: 'clients'; heading: string; head: string[]; rows: FormRow[] }
  | { key: 'notes'; heading: string; text: string }
  | { key: 'sign'; heading: string; name: string }
  | { key: 'checked'; heading: string; name: string };
export interface FormPage {
  title: string; /** what it is not, on every copy */ not: string; business: string; logo?: string; lines: string[]; boxes: [string, string][]; missing: string[]; /** how the hours to pay are made up, when overlap is paid again */ pay: string | null; blocks: FormBlock[]; about: string[];
  /** for the spreadsheet: the days again, in numbers */
  numbers: string[][];
}
/** The one place the app uses these words: to say that a form isn't any of them. */
export const NOT_THIS = NOT_A.replace('This is not', 'Not');
/** The note written for one period of one form. The person's own notes on their report never come here. */
export const noteBox = (period: string) => `note:${period}`;
/**
 * Notes for a pay period this form no longer has, because its first day or its length was changed. Each is shown with the
 * period that touches its days, or with every one when none does, so what was written is never lost. Never printed as it is.
 */
export function oldNotes(answers: Answers, p: WorkForm['period'], key: string, all: string[]): { box: string; days: [string, string]; text: string }[] {
  const meets = (a: [string, string], b: string) => { const [x, y] = payDays(b); return a[0] <= y && a[1] >= x; };
  return Object.entries(answers).filter(([k, v]) => /^note:week:\d{4}-\d\d-\d\d(\+14)?$/.test(k) && typeof v === 'string' && v.trim()).map(([box, v]) => ({ box, days: payDays(box.slice(5)), text: String(v).trim() }))
    .filter((n) => noteBox(payKey(p)(n.days[0])) !== n.box && (meets(n.days, key) || !all.some((x) => meets(n.days, x)))).sort((a, b) => a.days[0].localeCompare(b.days[0]));
}
export type Answers = Record<string, string | boolean>;
/** Kept by its words and its kind: a box that says something new starts empty. */
export const boxKey = (b: { label: string; kind: string }) => `${b.kind}:${b.label.trim().toLowerCase()}`;

/** Initials for everybody, however they were typed. Two with the same get a number, in the order they were first entered. */
export function initialsFor(names: string[]): Map<string, string> {
  const out = new Map<string, string>(), used = new Map<string, number>();
  for (const who of names) {
    if (out.has(who)) continue;
    const i = calendarName(who), n = (used.get(i) ?? 0) + 1;
    used.set(i, n); out.set(who, n > 1 ? `${i} ${n}` : i);
  }
  return out;
}

/** Every name in the report made short, wherever the report keeps one, so a part added to it later can't bring a full name back. */
function shorten<T>(v: T, init: (n: string) => string): T {
  if (Array.isArray(v)) return v.map((x) => shorten(x, init)) as T;
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'who' ? (typeof x === 'string' ? init(x) : Array.isArray(x) ? x.map((n) => init(String(n))) : x)
    : k === 'travelBy' && x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([n, y]) => [init(n), y])) : shorten(x, init)])) as T;
}

/** The report with everything this form doesn't ask for taken out of it, and nobody's name longer than initials. */
export function askedFor(was: Report, f: WorkForm, names: string[]): Report {
  const on = (k: LineKey) => f.lines.some((l) => l.key === k), who = initialsFor([...names, ...was.clients.map((c) => c.who), ...was.days.flatMap((d) => d.clients.map((c) => c.who))]), 
    // the report has numbers until the worker chooses to show initials; anything else in it is still made short
    init = (n: string) => (/^(Client \d+|A client)$/.test(n) ? n : who.get(n) ?? calendarName(n)), r = shorten(was, init);
  const travel = on('travel'), clients = on('clients'), trips = (all: Report['trips']) => (on('km') ? all.map((x) => ({ ...x, from: '', to: '', title: null, note: null, drives: x.drives.map((d) => ({ ...d, who: clients ? d.who.filter((n) => r.clients.some((c) => c.who === n)) : [] })) })) : []);
  const time = <T extends { who: string; there?: number; home?: number }>(c: T): T => ({ ...c, ...(travel ? {} : { there: undefined, home: undefined }) });
  // breaks in a column of their own aren't said again under the day
  const shifts = (all: Report['shifts']) => (on('breaks') ? all.map((x) => ({ ...x, breakMs: 0 })) : all);
  return {
    ...r, places: 'none', note: '', totals: { ...r.totals, overlapMs: on('km') ? r.totals.overlapMs : 0 }, trips: trips(r.trips), shifts: shifts(r.shifts), travelMs: travel ? r.travelMs : 0,
    // travel that is part of the hours to pay keeps the words for how it's paid, whatever the form asks for
    travelUsed: travel || r.topMs ? r.travelUsed.map((x) => ({ ...x, who: clients ? x.who : [] })) : [], toSortM: travel || on('km') ? r.toSortM : 0,
    clients: clients ? r.clients.map((c) => ({ ...c, times: c.times.map(time), travelMs: travel ? c.travelMs : 0 })) : [],
    days: r.days.map((d) => ({ ...d, trips: trips(d.trips), shifts: shifts(d.shifts), clients: clients ? d.clients.map(time) : [], travelMs: travel ? d.travelMs : 0, travelBy: travel && clients ? d.travelBy : {} })).filter((d) => d.waitMs || d.shifts.length || d.trips.length || d.clients.length || d.travelMs),
  };
}

const unit = () => (unitsAreMiles() ? 'miles' : 'km'), h = (ms: number) => (ms / 3600_000).toFixed(2), n = (m: number) => (m / (unitsAreMiles() ? 1609.344 : 1000)).toFixed(1);
const NONE = 'None', OVERLAP = LINES.find((l) => l.key === 'overlap')!.usual;
/** "Mon 1 Feb to Sun 14 Feb 2027" */
export const payTitle = ([a, b]: [string, string]) => `${shortDay(a)}${a.slice(0, 4) === b.slice(0, 4) ? '' : ` ${a.slice(0, 4)}`} to ${shortDay(b)} ${b.slice(0, 4)}`;

export function formPage(r: Report, f: WorkForm, answers: Answers, madeAt: number, names: string[] = []): FormPage {
  const lean = askedFor(r, f, names), w = weekOf(lean, madeAt), missing = weekOf({ ...r, toSortM: lean.toSortM, clash: { ...r.clash, clients: f.lines.some((l) => l.key === 'clients') ? r.clash.clients : [] } }, madeAt).missing, cols = f.lines.map((l) => l.key).filter((k) => COLUMNS.includes(k)), on = (k: LineKey) => f.lines.some((l) => l.key === k);
  const word = (k: LineKey) => wordOf(f, k), visit = f.words.visit ?? USUAL.visit, client = f.words.client ?? USUAL.client, head = (k: LineKey) => (k === 'km' ? `${word(k)} (${unit()})` : word(k));
  // each day's own figures, from the report as it was
  const days = lean.days.map((d) => { const was = r.days.find((x) => x.day === d.day)!; return { breaks: was.shifts.reduce((t, x) => t + x.breakMs, 0), extra: was.extraMs, entered: was.shifts.length > 0 }; });
  const long = (ms: number) => (ms ? dur(ms) : NONE);
  const figures = (k: LineKey, v: { hours: string; travel: string; km: string }, brk: string, extra: string) => (k === 'hours' ? v.hours : k === 'travel' ? v.travel : k === 'km' ? v.km : k === 'breaks' ? brk : extra);
  const rows: FormRow[] = w.days.flatMap((d, i): FormRow[] => [
    { kind: 'day', cells: [d.day, d.spans[0]?.start ?? '', d.spans[0]?.finish ?? '', ...cols.map((k) => figures(k, d, days[i].entered ? long(days[i].breaks) : '', days[i].entered ? long(days[i].extra) : ''))] },
    ...d.spans.slice(1).map((s): FormRow => ({ kind: 'more', cells: ['', s.start, s.finish, ...cols.map(() => '')] })),
    ...d.clients.map((c): FormRow => ({ kind: 'client', cells: [c.who, '', '', ...cols.map((k) => figures(k, c, '', ''))] })),
    ...d.notes.map((x): FormRow => ({ kind: 'note', cells: [x] })),
  ]);
  const breaks = r.shifts.reduce((t, x) => t + x.breakMs, 0);
  rows.push({ kind: 'total', cells: ['Total', '', '', ...cols.map((k) => figures(k, w.total, r.shifts.length ? long(breaks) : '', r.shifts.length ? long(r.extraMs) : ''))] });
  // what goes on top of the hours, and the hours to pay, stand under them as they do on the ordinary report; the overlap only where it has no column
  const paid = w.total.pay.filter(([a]) => !(on('overlap') && a === OVERLAP));
  for (const [a, b] of paid) rows.push({ kind: 'total', cells: [a, '', '', ...cols.map((k) => (k === 'hours' ? b : ''))] });
  const each = cols.filter((k) => k === 'hours' || k === 'travel' || k === 'km');
  const blocks: FormBlock[] = [];
  for (const { key } of f.lines) {
    if (COLUMNS.includes(key)) { if (!blocks.some((b) => b.key === 'days')) blocks.push({ key: 'days', heading: `Each ${low(visit)}`, head: ['Day', 'Start', 'Finish', ...cols.map(head)], rows }); }
    else if (key === 'clients') { if (w.clients.length) blocks.push({ key, heading: word(key), head: [client, ...each.map(head)], rows: w.clients.map((c) => ({ kind: 'day', cells: [c.who === 'No client' ? `No ${low(client)}` : c.who, ...each.map((k) => figures(k, c, '', ''))] })) }); }
    else if (key === 'notes') { const a = answers[noteBox(r.key)], text = typeof a === 'string' ? a.trim().slice(0, FORM_RULES.note) : ''; if (text) blocks.push({ key, heading: word(key), text }); }
    else blocks.push({ key: key as 'sign', heading: word(key), name: key === 'sign' ? r.name : '' });
  }
  const mean: Partial<Record<LineKey, string>> = { hours: 'hours', breaks: 'unpaid break', overlap: 'overlap paid again', travel: 'travel time', km: 'distance driven' };
  const own = [...(f.words.client && client !== USUAL.client && on('clients') ? [`“${client}” is a client`] : []), ...f.lines.filter((l) => l.word && mean[l.key] && !sameWord(l)).map((l) => `“${l.word}” is ${mean[l.key]}`)];
  return {
    title: 'Work hours', not: NOT_THIS, business: f.business, ...(f.logo ? { logo: f.logo } : {}), missing, pay: w.pay,
    lines: [payTitle(payDays(r.key)), ...(r.name ? [r.name] : []), ...jobLine(r)],
    boxes: f.boxes.map((b): [string, string] => { const a = answers[boxKey(b)]; return [b.label, b.kind === 'tick' ? (a === true ? 'Ticked' : 'Not ticked') : (typeof a === 'string' && a.trim().slice(0, FORM_RULES.answer)) || 'Left empty']; }),
    blocks,
    about: [...(own.length ? [`In this form’s words, ${own.join(', ')}.`] : []), ...w.notes.map((x) => x.replace(` ${NOT_A}`, ''))], // said at the top
    numbers: [['Day', 'Start', 'Finish', ...cols.flatMap((k) => [head(k), k === 'km' ? '' : `${word(k)} (${k === 'travel' || k === 'breaks' ? 'min' : 'number'})`].filter(Boolean)), 'Notes'],
      ...w.days.map((d, i) => { const s = lean.days[i].shifts, x = w.sums.days[i]; return [d.key, s.map((y) => clockAt(y.start, r.tz)).join(' and '), s.map((y) => clockAt(y.end, r.tz)).join(' and '), ...cols.flatMap((k) => nums(k, d, x, days[i].breaks, days[i].extra, days[i].entered)), d.notes.join(' ')]; }),
      ['Total', '', '', ...cols.flatMap((k) => nums(k, w.total, w.sums, breaks, r.extraMs, r.shifts.length > 0)), missing.join(' ')],
      ...(w.pay ? [['Hours to pay', '', '', ...cols.flatMap((k) => (k === 'hours' ? [w.total.pay[w.total.pay.length - 1][1], h(w.sums.payMs)] : k === 'km' ? [''] : ['', ''])), w.pay]] : [])],
  };
  function nums(k: LineKey, v: { hours: string; travel: string; km: string }, x: { hoursMs: number; travelMs: number; meters: number }, brk: number, extra: number, entered: boolean): string[] {
    const min = (ms: number) => String(Math.round(ms / 60_000));
    return k === 'km' ? [n(x.meters)] : k === 'travel' ? [v.travel, min(x.travelMs)] : k === 'hours' ? [v.hours, entered ? h(x.hoursMs) : ''] : k === 'breaks' ? (entered ? [long(brk), min(brk)] : ['', '']) : entered ? [long(extra), h(extra)] : ['', ''];
  }
}
const sameWord = (l: FormLine) => LINES.some((x) => x.key === l.key && x.usual.toLowerCase() === l.word!.trim().toLowerCase());

// ───────────────────────────── on paper

const C = { ink: ink('#1D2B2A'), soft: ink('#5A6664'), line: ink('#D5DCDA'), wash: ink('#EDF4F3'), main: ink('#0B5A5E'), warn: ink('#9A3F10') };
export const formFits = (p: FormPage) => pdfCanShow(JSON.stringify({ ...p, logo: '' }).replace(/\\n/g, ' '));

/** One A4 page while it can still be read, then as many as it takes. */
export function formPdf(p: FormPage): string {
  for (const size of [10, 9, 8.2, 7.5]) {
    const d = draw(p, size);
    if (d.count > 1 && size !== 7.5) continue;
    if (d.count > 1) { const long = draw(p, 9); for (let i = 0; i < long.count; i++) long.text(`Page ${i + 1} of ${long.count}`, A4.w - 42, A4.h - 20, 8, { ink: C.soft, page: i, right: true }); return long.file(name(p)); }
    return d.file(name(p));
  }
  return '';
}
const name = (p: FormPage) => `${p.title}, ${p.lines[0]}, ${p.business}`;

function draw(p: FormPage, S: number): Pdf {
  const d = new Pdf(), M = 42, W = A4.w - 2 * M, END = A4.h - 34, R = (f: number) => M + W * f, tight = (S / 10) ** 2;
  let y = 34;
  const room = (x: number) => { if (y + x > END) { d.page(); y = M; } };
  const say = (t: string, size: number, o: { bold?: boolean; ink?: typeof C.ink; width?: number } = {}) => { for (const l of wrap(t, size, o.width ?? W, o.bold)) { room(size * 1.36); y += size * 1.36; d.text(l, M, y - size * 0.34, size, o); } };
  const rule = (c = C.line) => d.line(M, y, M + W, c);

  const j = p.logo ? cleanJpeg(fromBase64(p.logo) ?? new Uint8Array(), FORM_RULES.logoSide) : null, top = y;
  let foot = y, beside = W;
  if (j) { const k = Math.min(130 / j.w, 56 / j.h), w = j.w * k, x = j.h * k; d.jpeg(j, M + W - w, top, w, x); foot = top + x; beside = W - w - 16; }
  say(p.business, 15, { bold: true, width: beside }); y += 2; say(p.title, 11, { bold: true, ink: C.main, width: beside }); y = Math.max(y, foot) + 8;
  say(p.lines[0], 14, { bold: true }); for (const l of p.lines.slice(1)) say(l, 10.5, { ink: C.soft });
  y += 2; say(p.not, 9.5, { bold: true });
  if (p.boxes.length) {
    y += 8;
    for (let i = 0; i < p.boxes.length; i += 2) {
      const pair = p.boxes.slice(i, i + 2), w = (W - 10) / 2, lines = pair.map(([, v]) => wrap(v, S + 0.5, w - 20, true)), labels = pair.map(([l]) => wrap(l, S - 1, w - 20)), tall = Math.max(...pair.map((_, k) => labels[k].length * (S - 1) * 1.3 + lines[k].length * (S + 0.5) * 1.3)) + 10;
      room(tall + 6);
      pair.forEach((_, k) => { const x = M + k * (w + 10); d.box(x, y, w, tall, C.wash); let at = y + 4; for (const l of labels[k]) { at += (S - 1) * 1.3; d.text(l, x + 10, at - 2, S - 1, { ink: C.soft }); } for (const l of lines[k]) { at += (S + 0.5) * 1.3; d.text(l, x + 10, at - 2, S + 0.5, { bold: true }); } });
      y += tall + 6;
    }
  }
  if (p.missing.length) y += 4;
  for (const m of p.missing) say(m, S, { bold: true, ink: C.warn });
  if (p.pay) { y += 4; say(p.pay, S, { bold: true }); }

  const table = (head: string[], rows: FormRow[], clock: boolean) => {
    const fixed = clock ? 3 : 1, k = head.length - fixed, from = clock ? 0.37 : 0.3, step = (1 - from) / Math.max(1, k), right = (i: number) => R(from + step * (i + 1)) - (i === k - 1 ? 6 : 0), left = clock ? [R(0) + 6, R(0.15), R(0.265)] : [R(0) + 6];
    const heads = () => {
      const size = S - 0.8, cells = head.map((t, i) => wrap(t, size, i < fixed ? W * 0.13 : W * step - 8, true)), deep = Math.max(...cells.map((c) => c.length));
      room(deep * size * 1.25 + 26 * tight + 14);
      cells.forEach((c, i) => c.forEach((t, l) => d.text(t, i < fixed ? left[i] : right(i - fixed), y + 3 + (deep - c.length + l + 1) * size * 1.25 - 2, size, { bold: true, ink: C.soft, right: i >= fixed })));
      y += deep * size * 1.25 + 6; rule(C.soft);
    };
    heads();
    rows.forEach((r, i) => {
      const small = r.kind === 'client' || r.kind === 'note', size = small ? S - 0.6 : S, bold = r.kind === 'day' && clock || r.kind === 'total', pad = (r.kind === 'total' ? 4.5 : small || r.kind === 'more' ? 1.2 : 3) * tight;
      const words = r.kind === 'note' ? wrap(r.cells[0], size, W * 0.84 - 6) : null, tall = (words?.length ?? 1) * size * 1.3 + pad * 2;
      if (y + tall > END) { d.page(); y = M; heads(); }
      if (r.kind === 'total') d.box(M, y, W, tall, C.wash); else if (i && (r.kind === 'day')) rule();
      if (words) words.forEach((t, l) => d.text(t, R(0.15), y + pad + size + l * size * 1.3, size, { ink: C.soft }));
      else r.cells.forEach((t, c) => { if (t) d.text(t, c < fixed ? (r.kind === 'client' && !c ? R(0.15) : left[c]) : right(c - fixed), y + pad + size, textWidth(t, size, bold) > (c < fixed ? W * 0.3 : W * step - 4) ? size * 0.8 : size, { bold, ink: small ? C.soft : C.ink, right: c >= fixed }); });
      y += tall;
    });
    rule();
  };
  for (const b of p.blocks) {
    if (b.key === 'days' || b.key === 'clients') { y += 12 * tight; room(60); say(b.heading, S + 1.5, { bold: true, ink: C.main }); y += 2; table(b.head, b.rows, b.key === 'days'); }
    else if (b.key === 'notes') { y += 12 * tight; room(40); say(b.heading, S + 1.5, { bold: true, ink: C.main }); say(b.text, S); }
    else {
      const deep = 52; room(deep); y += 36;
      d.line(M, y, R(0.62), C.ink, 0.8); d.line(R(0.7), y, R(1), C.ink, 0.8);
      d.text(`${b.heading}${b.name ? `, ${b.name}` : ''}`, M, y + 12, S - 0.5, { ink: C.soft }); d.text('Date', R(0.7), y + 12, S - 0.5, { ink: C.soft });
      y += 16;
    }
  }
  y += 12 * tight; for (const x of p.about) say(x, Math.min(8, S - 0.6), { ink: C.soft });
  return d;
}

// ───────────────────────────── for words the PDF's letters can't show, and for a spreadsheet

export function formHtml(p: FormPage): string {
  const tr = (r: FormRow, wide: number) => (r.kind === 'note' ? `<tr class="soft"><td colspan="${wide}">${esc(r.cells[0])}</td></tr>` : `<tr class="${r.kind}">${r.cells.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`);
  const block = (b: FormBlock) => (b.key === 'days' || b.key === 'clients' ? `<h2>${esc(b.heading)}</h2><table class="${b.key}"><tr>${b.head.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr>${b.rows.map((r) => tr(r, b.head.length)).join('')}</table>`
    : b.key === 'notes' ? `<h2>${esc(b.heading)}</h2><p>${esc(b.text).replace(/\n/g, '<br>')}</p>` : `<div class="sign"><span>${esc(b.heading)}${b.name ? `, ${esc(b.name)}` : ''}</span><span>Date</span></div>`);
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(name(p))}</title><style>
body{margin:0;background:#fff;color:#1d2b2a;font:15px/1.4 system-ui,-apple-system,Roboto,sans-serif}main{max-width:760px;margin:0 auto;padding:20px 16px}h1{font-size:21px;margin:2px 0}h2{font-size:16px;color:#0b5a5e;margin:18px 0 2px}p{margin:3px 0}img{float:right;max-width:170px;max-height:76px}.box{display:inline-block;background:#edf4f3;border-radius:8px;padding:6px 12px;margin:6px 8px 0 0}.box b{display:block}
table{width:100%;border-collapse:collapse}th,td{text-align:right;padding:5px 0 5px 8px;vertical-align:top}th:first-child,td:first-child,.days th:nth-child(-n+3),.days td:nth-child(-n+3){text-align:left;padding-left:0}th{color:#5a6664;font-size:13px}.day td{border-top:1px solid #d5dcda;font-weight:700}.total td{background:#edf4f3;font-weight:700}.client td,.soft,.soft td{color:#5a6664;font-size:13px}.sign{display:flex;gap:40px;margin-top:52px}.sign span{flex:2;border-top:1px solid #1d2b2a;color:#5a6664;font-size:13px}.sign span+span{flex:1}@media print{@page{size:A4;margin:12mm}main{padding:0;max-width:none}body{font-size:9.5pt}}
</style></head><body><main>${p.logo ? `<img alt="" src="data:image/jpeg;base64,${p.logo}">` : ''}<p><b>${esc(p.business)}</b></p><p><b>${esc(p.title)}</b></p><h1>${esc(p.lines[0])}</h1>${p.lines.slice(1).map((l) => `<p>${esc(l)}</p>`).join('')}<p><b>${esc(p.not)}</b></p>
${p.boxes.map(([a, b]) => `<div class="box">${esc(a)}<b>${esc(b)}</b></div>`).join('')}${p.missing.map((m) => `<p><b>${esc(m)}</b></p>`).join('')}${p.pay ? `<p><b>${esc(p.pay)}</b></p>` : ''}
${p.blocks.map(block).join('\n')}
<div style="margin-top:20px">${p.about.map((x) => `<p class="soft">${esc(x)}</p>`).join('')}</div></main></body></html>
`;
}

/** The same page as rows, with each figure as a number too. */
export function formCsv(p: FormPage): string {
  const rows: string[][] = [[p.title], [p.business], ...p.lines.map((l) => [l]), [p.not], ...(p.boxes.length ? [[], ...p.boxes] : []), ...(p.missing.length ? [[], ...p.missing.map((m) => [m])] : []), ...(p.pay ? [[], [p.pay]] : [])];
  for (const b of p.blocks) {
    rows.push([], [b.heading]);
    if (b.key === 'days') {
      rows.push(...p.numbers);
      // each client's figures under the day they are for, in the same columns as the total by client
      const by = p.blocks.find((x) => x.key === 'clients'), at = by?.key === 'clients' ? by.head.slice(1).map((c) => b.head.indexOf(c)) : [];
      if (by?.key === 'clients') { rows.push([], ['Day', ...by.head]); let day = ''; for (const r of b.rows) { if (r.kind === 'day') day = r.cells[0]; if (r.kind === 'client') rows.push([day, r.cells[0], ...at.map((i) => r.cells[i])]); } }
    }
    else if (b.key === 'clients') rows.push(b.head, ...b.rows.map((r) => r.cells));
    else if (b.key === 'notes') rows.push([b.text]);
  }
  rows.push([], ...p.about.map((x) => [x]));
  return `\ufeff${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}
export const formName = (p: FormPage, first: string) => ['work-hours-form', first, p.lines.length > 1 ? p.lines[1] : ''].filter(Boolean).join('-').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
