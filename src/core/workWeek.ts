import { clockAt, dayAt, zoneLabel } from './tripTime';
import { unitsAreMiles } from './units';
import { onceMs } from './workClients';
import { A4, Pdf, ink, pdfCanShow, textWidth, wrap } from './pdf';
import { Report, both, clashWords, dist, dur, esc, payBig, payCols, payOf, payRows, payWords, toSortWords, travelNotes, waitWords, NOT_A, dayGap, gapNotes, jobLine, overlapWords, periodTitle, ruleWords, shortDay, timeAt, totalsOf } from './workReport';

/**
 * The week on one page, for payroll: each day's start, finish, hours, travel time and kilometres, then the same by
 * client, then the week. What was entered and what the phone recorded stay in their own columns. The screen, the PDF,
 * the page and the spreadsheet all print these same words. Pure.
 */
export interface WeekLine { who: string; hours: string; travel: string; km: string }
export interface WeekDay { key: string; day: string; /** one for each shift; empty when no hours were entered */ spans: { start: string; finish: string; hours: string }[]; hours: string; travel: string; km: string; clients: WeekLine[]; notes: string[] }
export interface Week {
  title: string; lines: string[]; big: { value: string; label: string }[]; days: WeekDay[];
  /** the week's total under the days */
  total: { hours: string; travel: string; km: string; /** under the hours when something goes on top of them: the overlap again, travel, and the hours to pay */ pay: [string, string][] };
  /** how the hours to pay are made up, in words */
  pay: string | null;
  clients: WeekLine[]; note: string; notes: string[]; missing: string[];
  /** the same in plain numbers, for adding up */
  sums: { /** driving nobody has said anything about, by day */ unsaid: number[]; hoursMs: number; /** hours to pay: the same as the hours when nothing goes on top */ payMs: number; travelMs: number; meters: number; days: { hoursMs: number; payMs: number; travelMs: number; meters: number }[] };
}
/** The kilometres of each client's drives, and of the drives that were for nobody named. A drive for two is under both. */
function byClient(trips: Report['trips']) {
  const who = new Map<string, number>(); let nobody = 0, two = 0, unsaid = 0;
  const totals = totalsOf(trips, (x, part) => {
    if (x.travel !== 'driver') return;
    if (!x.drives.length) { nobody += x.m.meters * part; unsaid += x.m.meters * part; }
    for (const d of x.drives) {
      const m = d.meters * part;
      for (const w of d.who) who.set(w, (who.get(w) ?? 0) + m);
      if (!d.who.length) nobody += m; else two += m * (d.who.length - 1);
      if (!d.sort) unsaid += m;
    }
  });
  return { who, nobody, two, unsaid, meters: totals.meters.driver };
}
export const UNSORTED = 'Not sorted yet';
const NONE = 'None', unit = () => (unitsAreMiles() ? 'miles' : 'km');
export const HEAD = () => ['Day', 'Start', 'Finish', 'Hours', 'Travel time', `Driven (${unit()})`];
const byHead = () => ['Client', 'Hours', 'Travel time', `Driven (${unit()})`];

export function weekOf(r: Report, madeAt: number): Week {
  const tz = r.tz, all = byClient(r.trips), hoursMs = r.shifts.reduce((t, x) => t + x.hoursMs, 0), pay = payOf(r), ask = r.days.filter((d) => !d.shifts.length && (d.trips.length || d.clients.length));
  const km = (m: number) => (m >= 50 ? dist(m) : NONE), kmFor = (m: number, unsaid: number) => (m < 50 && unsaid >= 50 ? UNSORTED : km(m)), long = (ms: number) => (ms ? dur(ms) : NONE);
  const days = r.days.map((d): WeekDay => {
    const own = byClient(d.trips), sum = d.shifts.reduce((t, x) => t + x.hoursMs, 0), paid = payOf(d), brk = d.shifts.reduce((t, x) => t + x.breakMs, 0), notes: string[] = [];
    if (!d.shifts.length) notes.push('Start and finish not entered.');
    if (dayGap(d)) notes.push(dayGap(d));
    if (brk) notes.push(`${dur(brk)} of unpaid break taken off.`);
    if (r.clash.hours.includes(d.day)) notes.push('These hours overlap, and both are counted.');
    if (paid) notes.push(payWords(paid));
    if (d.waitMs) notes.push(waitWords(d.waitMs));
    if (d.shifts.some((x) => x.holiday)) notes.push(d.shifts.every((x) => x.holiday) ? 'Public holiday.' : `Public holiday: ${dur(d.shifts.reduce((t, x) => t + (x.holiday ? x.hoursMs : 0), 0))} of it.`);
    if (d.shifts.some((x) => zoneLabel(tz, x.start) !== zoneLabel(tz, x.end))) notes.push('The clocks changed. These are the hours that really passed.');
    const names = [...new Set([...d.clients.map((c) => c.who), ...own.who.keys()])];
    return {
      key: d.day, day: shortDay(d.day), hours: d.shifts.length ? dur(sum) : 'Not entered', travel: long(d.travelMs), km: km(own.meters), notes,
      spans: d.shifts.map((x) => ({ start: timeAt(x.start, tz), finish: `${timeAt(x.end, tz)}${dayAt(x.end, tz) !== d.day ? `, ${shortDay(dayAt(x.end, tz)).split(' ')[0]}` : ''}`, hours: dur(x.hoursMs) })),
      clients: names.map((who) => { const mine = d.clients.filter((c) => c.who === who), ms = onceMs(mine); return { who, hours: long(ms), travel: d.travelBy[who] ? dur(d.travelBy[who]) : own.unsaid >= 50 && mine.some((c) => c.travel?.by === 'drove') ? UNSORTED : NONE, km: kmFor(own.who.get(who) ?? 0, own.unsaid) }; }),
    };
  });
  const clients = r.clients.map((c): WeekLine => ({ who: c.who, hours: long(c.ms), travel: long(c.travelMs), km: kmFor(all.who.get(c.who) ?? 0, days.some((d) => d.clients.some((x) => x.who === c.who && x.km === UNSORTED)) ? all.unsaid : 0) }));
  // driving nobody has spoken for yet isn't "no client": it has its own line until they say
  if (clients.length && all.nobody - all.unsaid >= 50) clients.push({ who: 'No client', hours: '', travel: '', km: km(all.nobody - all.unsaid) });
  if (clients.length && all.unsaid >= 50) clients.push({ who: UNSORTED, hours: '', travel: '', km: km(all.unsaid) });
  const missing = ask.length ? [`${both(ask.map((d) => shortDay(d.day)))} ${ask.length === 1 ? 'has' : 'have'} work but no start and finish, so ${ask.length === 1 ? 'it adds' : 'they add'} no hours here.`] : [];
  missing.push(...clashWords(r));
  if (r.unfinished) missing.push('A trip was still being recorded, so it isn’t here.');
  if (r.toSortM >= 50) missing.push(toSortWords(r.toSortM));
  const kilometres = unitsAreMiles() ? 'Miles' : 'Kilometres';
  return {
    title: 'Work week', days, clients, note: r.note, missing,
    lines: [periodTitle(r.kind, r, tz), ...(r.name ? [r.name] : []), ...jobLine(r)],
    big: [{ value: r.shifts.length ? dur(hoursMs) : 'Not entered', label: pay ? 'hours worked' : 'hours' }, ...(pay ? [payBig(pay)] : []), ...(r.travelMs ? [{ value: dur(r.travelMs), label: 'travel time' }] : []), { value: km(all.meters), label: 'driven' }],
    total: { hours: r.shifts.length ? dur(hoursMs) : 'Not entered', travel: long(r.travelMs), km: km(all.meters), pay: payRows(pay) },
    pay: pay && payWords(pay),
    notes: [
      !r.shifts.length ? `${clients.length ? 'Client times were entered by the worker. ' : ''}No start and finish of work was entered, so there are no hours here.` : `Start, finish, breaks${r.travelUsed.some((x) => x.way === 'old' || x.way.by === 'set') || !r.travelUsed.length ? ', client times and travel time' : ' and client times'} were entered by the worker. Hours run from start to finish, less any unpaid break.`,
      ...travelNotes(r, true),
      ...(r.extraMs || clients.filter((c) => c.hours).length > 1 ? [ruleWords(r.sharedRule)] : []),
      ...(r.trips.some((x) => x.travel === 'driver') ? [`${kilometres} recorded by the phone, not checked against a trip meter.${all.two >= 50 ? ` ${dist(all.two)} was for more than one client, so it’s under each, and once in the total.` : ''}${clients.length && all.unsaid >= 50 ? ` The worker hasn’t said what ${dist(all.unsaid)} was for.` : ''} Rounding can put a column 0.1 or so out.`] : []),
      ...(r.trips.some((x) => x.m.missingMs >= 60_000 && !x.m.restored) ? ['The phone lost its location for part of a trip. Nothing was added for it.'] : []),
      ...[overlapWords(r)].filter((x): x is string => !!x),
      ['A shift past midnight counts on the day it started.', ...gapNotes(r)].join(' '),
      `Times are ${both([...new Set([zoneLabel(tz, r.from), zoneLabel(tz, r.to)])])}. Checked by the worker ${timeAt(madeAt, tz)}, ${shortDay(dayAt(madeAt, tz))} ${dayAt(madeAt, tz).slice(0, 4)}. ${NOT_A}`,
    ],
    sums: { unsaid: r.days.map((d) => byClient(d.trips).unsaid), hoursMs, payMs: pay?.ms ?? hoursMs, travelMs: r.travelMs, meters: all.meters, days: r.days.map((d) => ({ hoursMs: d.shifts.reduce((t, x) => t + x.hoursMs, 0), payMs: payOf(d)?.ms ?? d.shifts.reduce((t, x) => t + x.hoursMs, 0), travelMs: d.travelMs, meters: byClient(d.trips).meters })) },
  };
}

const C = { ink: ink('#1D2B2A'), soft: ink('#5A6664'), line: ink('#D5DCDA'), wash: ink('#EDF4F3'), main: ink('#0B5A5E'), warn: ink('#9A3F10') };
export const weekFits = (w: Week) => pdfCanShow(JSON.stringify(w).replace(/\\n/g, ' '));

/** One A4 page. A very full week is set smaller, down to a size that can still be read, before it goes onto a second. */
export function weekPdf(w: Week): string {
  for (const size of [10.5, 9.5, 8.5, 7.6, 7.3, 7.1]) { const d = draw(w, size); if (d.count === 1 || size === 7.1) return finish(d, w); }
  return '';
}
function finish(d: Pdf, w: Week) {
  if (d.count > 1) for (let p = 0; p < d.count; p++) d.text(`Page ${p + 1} of ${d.count}`, A4.w - 42, A4.h - 22, 8, { ink: C.soft, page: p, right: true });
  return d.file(`${w.title}, ${w.lines[0]}`);
}
function draw(w: Week, S: number): Pdf {
  const d = new Pdf(), M = 42, W = A4.w - 2 * M, END = A4.h - 26, L = S * 1.36, R = (f: number) => M + W * f;
  let y = 30;
  const room = (h: number) => { if (y + h > END) { d.page(); y = M; } };
  const say = (t: string, size: number, o: { bold?: boolean; ink?: typeof C.ink } = {}) => { for (const l of wrap(t, size, W, o.bold)) { room(size * 1.36); y += size * 1.36; d.text(l, M, y - size * 0.34, size, o); } };
  const row = (cells: [string, number, boolean][], o: { bold?: boolean; ink?: typeof C.ink; size?: number; pad?: number } = {}) => {
    const size = o.size ?? S, pad = (o.pad ?? 2.5) * (S / 10.5) ** 2; room(size * 1.36 + pad * 2);
    for (const [t, x, right] of cells) if (t) d.text(t, R(x), y + pad + size, size, { bold: o.bold, ink: o.ink ?? C.ink, right });
    y += size * 1.36 + pad * 2;
  };
  const rule = (c = C.line) => d.line(M, y, M + W, c);
  // columns: the day, start, finish, then three figures to the right
  const at = { day: 0, start: 0.17, finish: 0.31, hours: 0.62, travel: 0.81, km: 1 };
  say(w.title, 10, { bold: true, ink: C.main }); say(w.lines[0], 19, { bold: true }); for (const l of w.lines.slice(1)) say(l, 10.5, { ink: C.soft });
  y += 8;
  const bw = (W - 10 * (w.big.length - 1)) / w.big.length;
  w.big.forEach((b, i) => { const x = M + i * (bw + 10); d.box(x, y, bw, 46, C.wash); d.text(b.value, x + 12, y + 23, textWidth(b.value, 18, true) > bw - 24 ? 13 : 18, { bold: true }); d.text(b.label, x + 12, y + 38, 9.5, { ink: C.soft }); });
  y += 54;
  if (w.pay) say(w.pay, S, { bold: true });
  for (const m of w.missing) say(m, S, { bold: true, ink: C.warn });
  const h = HEAD();
  row([[h[0], at.day, false], [h[1], at.start, false], [h[2], at.finish, false], [h[3], at.hours, true], [h[4], at.travel, true], [h[5], at.km, true]], { bold: true, ink: C.soft, size: S - 0.5 }); rule(C.soft);
  for (const x of w.days) {
    const notes = x.notes.length ? wrap(x.notes.join(' '), S - 1, W * 0.83) : [];
    room(L * (Math.max(1, x.spans.length) + x.clients.length + notes.length) + 14);
    y += 2;
    const first = x.spans[0];
    row([[x.day, at.day, false], [first?.start ?? '', at.start, false], [first?.finish ?? '', at.finish, false], [x.hours, at.hours, true], [x.travel, at.travel, true], [x.km, at.km, true]], { bold: true });
    for (const s of x.spans.slice(1)) row([[s.start, at.start, false], [s.finish, at.finish, false]], { bold: true, pad: 0.5 });
    for (const c of x.clients) row([[wrap(c.who, S - 0.5, W * 0.28)[0], at.start, false], [c.hours, at.hours, true], [c.travel, at.travel, true], [c.km, at.km, true]], { ink: C.soft, size: S - 0.5, pad: 0.5 });
    for (const n of notes) row([[n, at.start, false]], { ink: C.soft, size: S - 1, pad: 0.5 });
    y += S / 4; rule();
  }
  const k = (S / 10.5) ** 2, tall = L + 9 + w.total.pay.length * (L + 2 * k); if (w.total.pay.length) room(tall); d.box(M, y, W, tall, C.wash); row([['Week', at.day + 0.012, false], [w.total.hours, at.hours, true], [w.total.travel, at.travel, true], [w.total.km, at.km - 0.012, true]], { bold: true, pad: 4.5 });
  for (const [a, b] of w.total.pay) row([[a, at.day + 0.012, false], [b, at.hours, true]], { bold: true, pad: 1 });
  if (w.clients.length) {
    const b = byHead(); y += 10;
    row([[b[0], at.day, false], [b[1], at.hours, true], [b[2], at.travel, true], [b[3], at.km, true]], { bold: true, ink: C.soft, size: S - 0.5 }); rule(C.soft);
    for (const c of w.clients) { row([[c.who, at.day, false], [c.hours, at.hours, true], [c.travel, at.travel, true], [c.km, at.km, true]]); rule(); }
  }
  if (w.note) { y += 8; say('Note', S, { bold: true, ink: C.main }); say(w.note, S); }
  y += 10; for (const n of w.notes) say(n, Math.min(8.5, S - 0.5), { ink: C.soft });
  return d;
}

/** The same page for words the PDF's letters can't show. */
export function weekHtml(w: Week): string {
  const tr = (c: string[], tag = 'td', cls = '') => `<tr${cls ? ` class="${cls}"` : ''}>${c.map((x) => `<${tag}>${esc(x)}</${tag}>`).join('')}</tr>`;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(w.title)}</title><style>
body{margin:0;background:#fff;color:#1d2b2a;font:15px/1.4 system-ui,-apple-system,Roboto,sans-serif}main{max-width:760px;margin:0 auto;padding:20px 16px}h1{font-size:24px;margin:2px 0}p{margin:3px 0}.soft,.by td{color:#5a6664}.big{display:flex;gap:10px;margin:14px 0}.big div{flex:1;background:#edf4f3;padding:10px 12px;border-radius:10px}.big b{display:block;font-size:21px}
table{width:100%;border-collapse:collapse;margin:12px 0}th,td{text-align:right;padding:5px 0 5px 8px;vertical-align:top}th:first-child,td:first-child{text-align:left;padding-left:0}th{color:#5a6664;font-size:13px}.d td,.t td{font-weight:700;border-top:1px solid #d5dcda}.t td{background:#edf4f3}.soft{font-size:13px}@media print{@page{size:A4;margin:12mm}main{padding:0;max-width:none}body{font-size:9.5pt}}
</style></head><body><main><p><b>${esc(w.title)}</b></p><h1>${esc(w.lines[0])}</h1>${w.lines.slice(1).map((l) => `<p>${esc(l)}</p>`).join('')}
<div class="big">${w.big.map((b) => `<div><b>${esc(b.value)}</b>${esc(b.label)}</div>`).join('')}</div>${w.pay ? `<p><b>${esc(w.pay)}</b></p>` : ''}${w.missing.map((m) => `<p><b>${esc(m)}</b></p>`).join('')}
<table>${tr(HEAD(), 'th')}${w.days.map((d) => tr([d.day, d.spans[0]?.start ?? '', d.spans[0]?.finish ?? '', d.hours, d.travel, d.km], 'td', 'd') + d.spans.slice(1).map((s) => tr(['', s.start, s.finish, '', '', '', ''].slice(0, 6), 'td', 'd')).join('') + d.clients.map((c) => tr([c.who, '', '', c.hours, c.travel, c.km], 'td', 'by')).join('') + d.notes.map((n) => `<tr class="by"><td colspan="6">${esc(n)}</td></tr>`).join('')).join('')}${tr(['Week', '', '', w.total.hours, w.total.travel, w.total.km], 'td', 't')}${w.total.pay.map(([a, b]) => tr([a, '', '', b, '', ''], 'td', 't')).join('')}</table>
${w.clients.length ? `<table>${tr(byHead(), 'th')}${w.clients.map((c) => tr([c.who, c.hours, c.travel, c.km], 'td', 'd')).join('')}</table>` : ''}${w.note ? `<p><b>Note</b></p><p>${esc(w.note).replace(/\n/g, '<br>')}</p>` : ''}
${w.notes.map((n) => `<p class="soft">${esc(n)}</p>`).join('')}</main></body></html>
`;
}

/** The top of the week's spreadsheet: a row for each shift, then clients by day, then the week. Hours as a number too, for adding up. */
export function weekRows(r: Report, w: Week): string[][] {
  const h = (ms: number) => (ms / 3600_000).toFixed(2), n = (m: number) => (m / (unitsAreMiles() ? 1609.344 : 1000)).toFixed(1), z = r.tz, more = payCols(r), paid = (x: Parameters<typeof payOf>[0], ms: number) => { const p = payOf(x), any = !!x.shifts.length; return !more.length ? [] : [...more.map((c) => c.of(p) ?? (any ? NONE : '')), p?.total ?? (any ? dur(ms) : ''), any ? h(ms) : '']; };
  return [['The week, one row for each day'], ['Day', 'Start', 'Finish', 'Hours', 'Hours (number)', ...(more.length ? [...more.map((c) => c.head), 'Hours to pay', 'Hours to pay (number)'] : []), 'Travel time', 'Travel time (min)', `Driven (${unit()})`, 'Notes'],
    ...w.days.map((d, i) => { const s = r.days[i].shifts, x = w.sums.days[i]; return [d.key, s.map((y) => clockAt(y.start, z)).join(' and '), s.map((y) => clockAt(y.end, z)).join(' and '), d.hours, s.length ? h(x.hoursMs) : '', ...paid(r.days[i], x.payMs), d.travel, String(Math.round(x.travelMs / 60_000)), n(x.meters), d.notes.join(' ')]; }),
    ['Week', '', '', w.total.hours, r.shifts.length ? h(w.sums.hoursMs) : '', ...paid(r, w.sums.payMs), w.total.travel, String(Math.round(w.sums.travelMs / 60_000)), n(w.sums.meters), w.missing.join(' ')],
    ...(w.clients.length ? [[], ['By client', 'Day', 'Hours', 'Travel time', `Driven (${unit()})`], ...w.days.flatMap((d) => d.clients.map((c) => [c.who, d.key, c.hours, c.travel, c.km])), ...w.clients.map((c) => [c.who, 'Week', c.hours, c.travel, c.km])] : []), [], ...w.notes.map((x) => [x])];
}
