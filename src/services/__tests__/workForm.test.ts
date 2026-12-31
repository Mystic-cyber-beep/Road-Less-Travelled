import fs from 'node:fs';
import path from 'node:path';
import { cleanJpeg, fromBase64, toBase64 } from '../../core/jpeg';
import { FORM_RULES, LINES, STARTS, WorkForm, formFile, formText, low, newForm, openForm, payDays, payKey, startOf, wrongWords } from '../../core/workForm';
import { onWhite } from '../../core/pngWhite';
import { FormPage, NOT_THIS, askedFor, boxKey, formCsv, formFits, formHtml, formPage, formPdf, initialsFor, noteBox, oldNotes, payTitle } from '../../core/workFormPage';
import { sampleReport } from '../../core/workFormSample';
import { NOT_A, Report } from '../../core/workReport';
import { weekOf } from '../../core/workWeek';
import { PLACE, Trip, trip } from './workDays';

/** A business's own work hours form. Made-up people and businesses only. */
jest.mock('../../core/units', () => { const u = jest.requireActual('../../core/units'); u.setUnits('km'); return { ...u, deviceLocale: () => 'en-AU' }; });
const shared: { path: string; text: string }[] = [];
jest.mock('expo-sharing', () => ({ isAvailableAsync: async () => true, shareAsync: async (p: string) => { shared.push({ path: p, text: require('node:fs').readFileSync(p.replace('file://', ''), 'utf8') }); } }));
const TZ = 'Australia/Adelaide', NOW = Date.parse('2027-02-15T09:00:00+10:30'), ID = 'form-made-up-1';
/** A real 8 by 8 grey JPEG would do; this one has the shape of one: a table, a frame, a scan. */
const seg = (m: number, body: number[]) => [0xff, m, (body.length + 2) >> 8, (body.length + 2) & 255, ...body];
const jpeg = (o: { w?: number; h?: number; extra?: number[]; tail?: number[]; parts?: number } = {}) => { const n = o.parts ?? 1; return Uint8Array.from([0xff, 0xd8, ...seg(0xe0, [74, 70, 73, 70, 0]), ...(o.extra ?? []), ...seg(0xdb, [0, 1]), ...seg(0xc0, [8, 0, o.h ?? 8, (o.w ?? 8) >> 8, (o.w ?? 8) & 255, n, ...Array(n * 3).fill(1)]), ...seg(0xc4, [0, 1]), ...seg(0xda, [1, 1, 0, 0, 63, 0]), 1, 2, 0xff, 0, 3, 0xff, 0xd9, ...(o.tail ?? [])]); };
const form = (o: Partial<WorkForm> = {}): WorkForm => ({ ...newForm('support', ID, '2027-02-01'), business: 'Bluegum Support', ...o });
/** With the note line, which none of the three to start from has. */
const noted = (o: Partial<WorkForm> = {}) => { const f = form(o); return { ...f, lines: [...f.lines, { key: 'notes' as const }] }; };
const why = (text: string) => { const r = openForm(text); return r.ok ? null : r.why; };
const words = (p: FormPage) => [p.title, p.business, ...p.lines, p.not, ...p.boxes.flat(), ...p.missing, ...(p.pay ? [p.pay] : []), ...p.blocks.flatMap((b) => (b.key === 'days' || b.key === 'clients' ? [b.heading, ...b.head, ...b.rows.flatMap((r) => r.cells)] : b.key === 'notes' ? [b.heading, b.text] : [b.heading, b.name])), ...p.about];
const made = (f = form(), change: (r: Report) => Report = (r) => r) => { const s = sampleReport(f, '2027-02-03', TZ), r = change(s.report); return { r, p: formPage(r, f, s.answers, NOW, s.names) }; };
const days = (p: FormPage) => p.blocks.find((b) => b.key === 'days') as Extract<FormPage['blocks'][number], { key: 'days' }>;

describe('what may come in', () => {
  test('a form goes out as a file and comes back the same; each of the three to start from is allowed', () => {
    for (const s of STARTS) { const f = { ...newForm(s.key, ID, '2027-02-01'), business: 'Ridge & Sons (SA)' }; expect(openForm(formFile(f))).toEqual({ ok: true, form: f }); }
    const full = form({ logo: toBase64(jpeg()), words: { client: 'Resident', visit: 'Visit' } }), r = openForm(formFile(full));
    expect(r.ok && r.form.words).toEqual({ client: 'Resident', visit: 'Visit' });
    // only the form's own parts ever leave, whatever else is on the object
    expect(formFile({ ...form(), secret: 'x', forms: [] } as never)).not.toContain('secret');
  });

  test('anything this app doesn’t know is refused, wherever it hides', () => {
    const raw = () => JSON.parse(formFile(form())), odd: [string, (d: any) => void][] = [
      ['top', (d) => { d.script = 'x'; }], ['top', (d) => { d.server = 'x'; }], ['line', (d) => { d.lines[0].from = 'trips'; }], ['line key', (d) => { d.lines.push({ key: 'places' }); }], ['line key', (d) => { d.lines[1].key = 'route'; }], ['twice', (d) => { d.lines.push({ key: 'hours' }); }],
      ['word key', (d) => { d.words.home = 'x'; }], ['word type', (d) => { d.words.client = { a: 1 }; }], ['line word type', (d) => { d.lines[0].word = 7; }], ['box key', (d) => { d.boxes[0].value = '1'; }], ['box kind', (d) => { d.boxes[0].kind = 'photo'; }], ['too many', (d) => { d.boxes = Array.from({ length: 7 }, (_, i) => ({ label: `Box ${i}`, kind: 'text' })); }],
      ['weeks', (d) => { d.period.weeks = 52; }], ['first', (d) => { d.period.first = '2027-02-31'; }], ['first', (d) => { d.period.first = 'today'; }], ['no lines', (d) => { d.lines = []; }], ['lines', (d) => { d.lines = { length: 1 }; }], ['boxes', (d) => { d.boxes = null; }], ['id', (d) => { d.id = '../../etc'; }], ['name', (d) => { d.business = ['a']; }], ['no hours', (d) => { d.lines = [{ key: 'km' }]; }], ['version', (d) => { d.version = 2; }], ['mark', (d) => { d.what = 'other'; }],
    ];
    for (const [name, f] of odd) { const d = raw(); f(d); expect([name, why(JSON.stringify(d))]).toEqual([name, expect.any(String)]); }
    for (const t of ['', 'null', '[]', '7', '{', '<html>', '['.repeat(100_000), formFile(form()).replace('{', '{"__proto__":{"a":1},')]) expect([t.slice(0, 20), why(t)]).toEqual([t.slice(0, 20), expect.any(String)]);
    expect(why(' '.repeat(FORM_RULES.file) + formFile(form()))).toMatch(/too big/);
  });

  test('no links, no code, nothing hidden in the letters, and nothing too long', () => {
    for (const bad of ['see https://a.example', 'www.example.net', 'example.com', 'me@example.org', '<b>Hi</b>', '<script>', 'a\u202eb', 'a\u200bb', 'a\nb', '=SUM(A1)', '{x}', 'Total $5', 'a`b', 'a\\b', 'data:text', 'javascript:x', '😀'])
      for (const [o, part] of [[{ business: bad }, 'name'], [{ words: { client: bad } }, 'word'], [{ boxes: [{ label: bad, kind: 'text' as const }] }, 'box'], [{ lines: [{ key: 'hours' as const, word: bad }] }, 'line']] as [Partial<WorkForm>, string][]) expect([bad, part, why(formText(form(o)))]).toEqual([bad, part, expect.any(String)]);
    expect(why(formText(form({ business: 'a'.repeat(61) })))).toMatch(/60 letters/);
    expect(why(formText(form({ words: { client: 'a'.repeat(25) } })))).toMatch(/24 letters/);
    for (const ok of ['Nguyễn & Co', 'Smith’s Cleaning (SA)', 'Ωmega', '小林']) expect([ok, wrongWords(ok, 60, 'name')]).toEqual([ok, null]);
  });

  test('a form can’t ask for what the report doesn’t show, nor speak of pay', () => {
    for (const x of ['Home address', 'Client’s full name', 'Participant name', 'Clients names', 'Where did you go', 'Route taken', 'GPS location', 'Suburb', 'Date of birth', 'Medicare number', 'Bank details', 'Phone', 'Your email', 'Diagnosis', 'Password', 'Names of people seen', 'Places visited']) expect([x, wrongWords(x, 60)]).toEqual([x, expect.stringMatching(/can’t ask/)]);
    for (const x of ['Hourly rate', 'Award level', 'Tax', 'Super', 'NDIS claim', 'Claim number', 'Proof of hours', 'GST', 'Wages', 'Amount owed']) expect([x, wrongWords(x, 60)]).toEqual([x, expect.stringMatching(/not pay/)]);
    for (const x of ['Employee number', 'Cost code', 'Payroll number', 'Participant', 'Customer', 'Site', 'Van checked', 'Supervisor', 'Job number', 'Shift', 'Smoko', 'Overtime agreed', 'Tools returned']) expect([x, wrongWords(x, 60)]).toEqual([x, null]);
    for (const x of ['Best Payslips', 'Pay slip', 'Timesheet', 'Weekly time sheet', 'Payroll record']) for (const part of ['name', 'word'] as const) expect([x, wrongWords(x, 60, part)]).toEqual([x, expect.stringMatching(/can’t be called that/)]);
    // what this app writes itself passes the same rules
    for (const l of LINES) expect([l.usual, wrongWords(l.usual, FORM_RULES.word)]).toEqual([l.usual, null]);
  });

  test('a refused word is refused however it is spaced, dotted or dashed, and the business’s name can’t say it is official', () => {
    const REC = ['Time.sheet', 'T imesheet', 'Times-heet', 'TIME--SHEET', 'Time - sheet', 'Time_sheets', 'TimeSheet', 'T i m e s h e e t', 'T.I.M.E.S.H.E.E.T', 'Timesheet2027', 'Pay . slip', 'Pay-advice', 'Pay advice', 'Pay  statement', 'Official record', 'Certified-hours', 'Payroll.record', 'Ｔimesheet', 'Tímesheet'];
    for (const x of REC) for (const part of ['name', 'word', 'box'] as const) expect([x, part, wrongWords(x, 60, part)]).toEqual([x, part, expect.stringMatching(/can’t be called that/)]);
    for (const x of ['Bluegum NDIS claims', 'N.D.I.S. claim', 'N-D-I-S-claims', 'Claim form', 'Proof of hours', 'Bluegum Payroll', 'Pay-roll']) expect([x, wrongWords(x, 60, 'name')]).toEqual([x, expect.stringMatching(/can’t be called that/)]);
    for (const x of ['Hourly pay', 'Hourly-pay', 'Total due', 'Total.due', 'N.D.I.S', 'n d i s number', 'Hourly.rate', 'G.S.T.', 'Payroll', 'Payroll claim']) for (const part of ['word', 'box'] as const) expect([x, wrongWords(x, 60, part)]).toEqual([x, expect.stringMatching(/not pay/)]);
    // a real business can be called these
    for (const x of ['Tax & Award Painters', 'Waterproof Roofing', 'Superior Cleaning', 'Acclaim Care', 'Rate Street Electrical', 'St. John’s Home Care', 'Certified Cleaning', 'Proof Bakery', 'Real Time Sheet Metal', 'Official Copy Centre', 'Homeaway Care', 'A. B. & C. Smith', 'Timely Sheets & Linen', 'O’Neill-Jones', 'McDonald Bros']) expect([x, wrongWords(x, 60, 'name')]).toEqual([x, null]);
  });

  test('a paper of another kind by any name, and refused words run together', () => {
    for (const x of ['Wage slip', 'Salary slips', 'Remittance advice', 'Tax invoice', 'Payment summary', 'Statement of earnings', 'Earnings statement', 'payrollrecord', 'WAGESLIP', 'taxinvoice', 'officialrecord', 'certifiedhours']) for (const part of ['name', 'word', 'box', 'tick'] as const) expect([x, part, wrongWords(x, 60, part)]).toEqual([x, part, expect.stringMatching(/can’t be called that/)]);
    for (const x of ['ndisclaims', 'NDISclaim', 'proofofhours']) for (const part of ['name', 'word', 'box', 'tick'] as const) expect([x, part, wrongWords(x, 60, part)]).toEqual([x, part, expect.any(String)]);
    for (const x of ['homeaddress', 'clientname', 'dateofbirth', 'nextofkin', 'phonenumber', 'dropoffpoint']) expect([x, wrongWords(x, 60, 'box')]).toEqual([x, expect.stringMatching(/can’t ask for this/)]);
  });

  test('a box to tick holds no words, so only official or claim words are refused', () => {
    const ok = ['Home visit done', 'House keys returned', 'Parcels dropped off', 'Phone charged', 'Health and safety check done', 'Route number', 'Client signed', 'Proof of delivery taken', 'Van condition checked'];
    for (const x of ok) { expect([x, wrongWords(x, 60, 'tick')]).toEqual([x, null]); expect(openForm(formFile(form({ boxes: [{ label: x, kind: 'tick' }] }))).ok).toBe(true); }
    for (const x of ['Timesheet done', 'Kms claimed', 'NDIS claim sent', 'Payroll record checked', 'Certified hours', 'Proof of hours', 'www.a.com']) expect([x, wrongWords(x, 60, 'tick')]).toEqual([x, expect.any(String)]);
    // a tick still says yes or no about somebody's health
    for (const x of ['Seizure today', 'Any seizures', 'Symptoms', 'Disability', 'Diagnosis known', 'Behaviour incident', 'Behavior', 'Was violent', 'Violence', 'Medication given', 'Medicine taken', 'Meds given']) for (const part of ['tick', 'box'] as const) expect([x, part, wrongWords(x, 60, part)]).toEqual([x, part, expect.stringMatching(/can’t ask for this/)]);
    expect(why(formText(form({ boxes: [{ label: 'Medication given', kind: 'tick' }] })))).toMatch(/can’t ask/);
    expect(why(formText(form({ boxes: [{ label: 'Home address', kind: 'text' }] })))).toMatch(/can’t ask/);
    for (const x of ['Home visit', 'House call', 'Home visits']) expect([x, wrongWords(x, 24)]).toEqual([x, null]); expect(wrongWords('Home address', 24)).toMatch(/can’t ask/);
  });

  test('a box to type in: nowhere, nobody, no health and no money', () => {
    for (const x of ['Collected from', 'Collection point', 'Dropped at', 'Taken to', 'Drove to', 'Trip from', 'From', 'To', 'Start point', 'End point', 'Venue', 'Client details', 'Client info', 'Service user name', 'Service user', 'Person cared for', 'Telephone', 'Tel', 'Client ID', 'Client number', 'Customer no.', 'Condition', 'Symptoms', 'Seizures', 'Behaviour', 'Behaviors'])
      expect([x, wrongWords(x, 60, 'box')]).toEqual([x, expect.stringMatching(/can’t ask for this/)]);
    for (const x of ['Pay', 'Bonus', 'Allowance', 'Allowances', 'Penalty', 'Fee', 'Price', 'Kms claimed']) for (const part of ['box', 'word'] as const) expect([x, wrongWords(x, 60, part)]).toEqual([x, expect.stringMatching(/not pay/)]);
    for (const x of ['Van condition', 'Start time agreed', 'Job number', 'Employee ID', 'Total loads', 'Keys returned', 'Telehandler hours']) expect([x, wrongWords(x, 60, 'box')]).toEqual([x, null]);
    const src = fs.readFileSync(path.join(__dirname, '../../app/work-report/form.tsx'), 'utf8'); expect(src).toContain('Don’t put names, addresses or health details here.'); expect(src).toMatch(/title="Remove it"[^\n]*Alert\.alert\('Remove this note\?'/);
  });

  test('a box can’t ask who somebody was, or where they were picked up, and says so kindly', () => {
    for (const x of ['Who you saw', 'Who with', 'Who-with', 'Whom', 'Kid name', 'Kids’ names', 'Child’s name', 'Name', 'Name of child', 'First name', 'Nickname', 'Next of kin', 'Next-of-kin', 'Relatives', 'Emergency contact', 'Initials', 'Drop off point', 'Drop-off', 'Dropped off at', 'Pick up from', 'Pickup', 'Pick.up from', 'Picked up', 'Addresses', 'Suburbs', 'HomeAddress', 'Home.address', 'Client', 'Participants', 'Child 1', 'The kids', 'Clients seen', 'People visited', 'Towns'])
      expect([x, wrongWords(x, 60, 'box')]).toEqual([x, 'A form can’t ask for this. It isn’t on the worker’s own report.']);
    for (const x of ['Drop off point', 'Kid name', 'Who with']) expect(why(formText(form({ boxes: [{ label: x, kind: 'text' }] })))).toMatch(/can’t ask for this/);
    for (const x of ['Employee number', 'Payroll number', 'Payroll no.', 'Job name', 'Supervisor name', 'Site', 'Van checked', 'Shift notes are done', 'Vehicle checked', 'Cost code', 'Client notes done', 'Tools returned', 'Whole shift worked']) expect([x, wrongWords(x, 60, 'box')]).toEqual([x, null]);
    // what a business calls a visit or a client is not a question
    for (const x of ['Pick up', 'Drop-off', 'Child', 'Participant']) expect([x, wrongWords(x, 24)]).toEqual([x, null]);
    for (const s of STARTS) for (const b of s.make().boxes) expect([b.label, wrongWords(b.label, FORM_RULES.box, 'box')]).toEqual([b.label, null]);
  });

  test('a logo is a small JPEG by its bytes, and only the picture is kept', () => {
    const where = seg(0xe1, [...'Exif GPS -34.9'].map((c) => c.charCodeAt(0))), note = seg(0xfe, [...'made by somebody'].map((c) => c.charCodeAt(0)));
    const r = openForm(formFile(form({ logo: toBase64(jpeg({ extra: [...where, ...note], tail: [...'<script>'].map((c) => c.charCodeAt(0)) })) })));
    if (!r.ok) throw new Error(r.why);
    const kept = String.fromCharCode(...fromBase64(r.form.logo!)!);
    expect(kept).not.toMatch(/Exif|GPS|made by|script/); expect(cleanJpeg(fromBase64(r.form.logo!)!, 480)).toMatchObject({ w: 8, h: 8, parts: 1 });
    const png = Uint8Array.from([0x89, 80, 78, 71, 13, 10, 26, 10, 0, 0]), svg = Uint8Array.from([...'<svg onload="x">'].map((c) => c.charCodeAt(0)));
    for (const b of [png, svg, jpeg({ w: 9000 }), jpeg({ w: 481 }), jpeg().slice(0, -2), jpeg().slice(0, 20), jpeg({ parts: 4 }), new Uint8Array(0)]) expect(why(formFile(form({ logo: toBase64(b) || 'AA' })))).toMatch(/logo/);
    for (const s of ['https://a.example/logo.jpg', 'data:image/jpeg;base64,AAAA', 'file:///x', 'not base64!']) expect(why(formText(form({ logo: s })))).toMatch(/logo/);
    const big = [...jpeg()]; big.splice(-2, 0, ...Array(FORM_RULES.logoBytes).fill(1)); expect(why(formFile(form({ logo: toBase64(Uint8Array.from(big)) })))).toMatch(/logo/);
  });

  test('a see-through logo is put on white, whichever way the phone wrote it', () => {
    const { PNG } = require('pngjs');
    const px = [[0, 0, 0, 0], [200, 100, 0, 255], [0, 0, 0, 128], [255, 255, 255, 0]], png = new PNG({ width: 2, height: 2 }); png.data = Buffer.from(px.flat());
    const want = [255, 255, 255, 255, 200, 100, 0, 255, 127, 127, 127, 255, 255, 255, 255, 255], seen = (b: Uint8Array | null) => [...PNG.sync.read(Buffer.from(b!)).data];
    for (const filterType of [0, 1, 2, 3, 4]) expect(seen(onWhite(PNG.sync.write(png, { filterType }), 480))).toEqual(want);
    expect(seen(onWhite(PNG.sync.write({ width: 2, height: 2, data: Buffer.from(Uint16Array.from(px.flat(), (x) => x * 257).buffer) }, { bitDepth: 16 }), 480)).slice(0, 8)).toEqual(want.slice(0, 8));
    const flat = PNG.sync.write(png, { colorType: 2 }); expect(PNG.sync.read(Buffer.from(onWhite(flat, 480)!)).width).toBe(2);
    // a bigger one with every kind of row
    const big = new PNG({ width: 90, height: 70 }); for (let i = 0; i < big.data.length; i++) big.data[i] = (i * 37 + (i >> 5)) % 256; const src = [...big.data];
    seen(onWhite(PNG.sync.write(big), 480)).forEach((v, i) => { const al = src[(i >> 2) * 4 + 3] / 255; expect(Math.abs(v - (i % 4 === 3 ? 255 : src[i] * al + 255 * (1 - al)))).toBeLessThanOrEqual(1); });
    for (const b of [jpeg(), new Uint8Array(0), PNG.sync.write(big).subarray(0, 60)]) expect(onWhite(b, 480)).toBe(null); expect(onWhite(PNG.sync.write(big), 80)).toBe(null);
  });

  test('bytes at random never get in, and never crash it', () => {
    let s = 7; const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647, good = formFile(form({ logo: toBase64(jpeg()) }));
    for (let i = 0; i < 2000; i++) { const at = Math.floor(rnd() * good.length), n = Math.floor(rnd() * 6), t = good.slice(0, at) + String.fromCharCode(...Array.from({ length: n }, () => 32 + Math.floor(rnd() * 95))) + good.slice(at + Math.floor(rnd() * 6)), r = openForm(t); if (r.ok) expect(openForm(formFile(r.form))).toEqual(r); }
    const j = jpeg(); for (let i = 0; i < 3000; i++) { const b = Uint8Array.from(j); for (let k = 0; k < 3; k++) b[Math.floor(rnd() * b.length)] = Math.floor(rnd() * 256); cleanJpeg(b.slice(0, Math.floor(rnd() * (b.length + 1))), 480); }
  });
});

describe('the pay period', () => {
  test('weekly or fortnightly, from any day, back and forward', () => {
    const wed = { weeks: 1 as const, first: '2027-02-03' }, two = { weeks: 2 as const, first: '2027-02-01' };
    expect(['2027-02-02', '2027-02-03', '2027-02-09', '2027-02-10', '2026-12-31'].map((d) => startOf(wed, d))).toEqual(['2027-01-27', '2027-02-03', '2027-02-03', '2027-02-10', '2026-12-30']);
    expect(['2027-01-31', '2027-02-01', '2027-02-14', '2027-02-15'].map((d) => startOf(two, d))).toEqual(['2027-01-18', '2027-02-01', '2027-02-01', '2027-02-15']);
    expect(payDays(payKey(two)('2027-02-09'))).toEqual(['2027-02-01', '2027-02-14']); expect(payDays(payKey(wed)('2027-02-09'))).toEqual(['2027-02-03', '2027-02-09']);
    expect(payTitle(['2026-12-28', '2027-01-10'])).toBe('Mon 28 Dec 2026 to Sun 10 Jan 2027'); expect(payTitle(['2027-02-01', '2027-02-14'])).toBe('Mon 1 Feb to Sun 14 Feb 2027');
  });
});

describe('what goes on the paper', () => {
  test('every figure is the report’s own, under the business’s words, in its order', () => {
    const { r, p } = made(), w = weekOf(r, NOW), t = days(p);
    expect(t.head).toEqual(['Day', 'Start', 'Finish', 'Hours', 'Unpaid break', 'Overlap, paid again', 'Travel time', 'Driven (km)']);
    expect(t.rows.filter((x) => x.kind === 'day').map((x) => [x.cells[0], x.cells[1], x.cells[2], x.cells[3], x.cells[6], x.cells[7]])).toEqual(w.days.map((d) => [d.day, d.spans[0].start, d.spans[0].finish, d.hours, d.travel, d.km]));
    expect(t.rows.filter((x) => x.kind === 'client').map((x) => [x.cells[0], x.cells[3], x.cells[6], x.cells[7]])).toEqual(w.days.flatMap((d) => d.clients.map((c) => [c.who, c.hours, c.travel, c.km])));
    const totals = t.rows.filter((x) => x.kind === 'total'); expect([totals[0].cells[3], totals[0].cells[6], totals[0].cells[7]]).toEqual([w.total.hours, w.total.travel, w.total.km]);
    // overlapping clients both paid: the same bigger figure, with how it is made up, as the ordinary report
    expect(p.pay).toBe(w.pay); expect(totals.slice(1).map((x) => [x.cells[0], x.cells[3]])).toEqual(w.total.pay.slice(1)); expect(w.total.pay.map(([x]) => x)).toEqual(['Overlap, paid again', 'Travel, on top of the hours', 'Hours to pay']); expect(totals[0].cells[5]).toBe(w.total.pay[0][1]);
    expect(p.blocks.map((b) => b.key)).toEqual(['days', 'clients', 'sign', 'checked']); expect(p.blocks[1].heading).toBe('By participant');
    const f = form({ lines: [{ key: 'sign' }, { key: 'notes', word: 'Remarks' }, { key: 'km', word: 'Trip km' }, { key: 'hours', word: 'On site' }] }), q = made(f).p;
    expect(q.blocks.map((b) => b.heading)).toEqual(['Signature', 'Remarks', 'Each shift']); expect(days(q).head.slice(3)).toEqual(['Trip km (km)', 'On site']);
    expect(q.about[0]).toBe('In this form’s words, “Trip km” is distance driven, “On site” is hours.');
    // the overlap has no column here, but it is still said: a form can't make somebody's hours look smaller
    expect(q.pay).toBe(null); // this sample counts it once
  });

  test('a form with no line for overlap or travel still says when they are paid on top', () => {
    const r = made().r, f = form({ lines: [{ key: 'hours' }] }), p = formPage(r, f, {}, NOW), w = weekOf(r, NOW);
    expect(p.pay).toBe(w.pay); expect(days(p).rows.filter((x) => x.kind === 'total').map((x) => [x.cells[0], x.cells[3]])).toEqual([['Total', w.total.hours], ...w.total.pay]);
  });

  test('the PDF, the page and the spreadsheet say what the screen says, and nothing else', () => {
    for (const s of STARTS) {
      const { p } = made({ ...newForm(s.key, ID, '2027-02-01'), business: 'Bluegum', logo: toBase64(jpeg()) }), pdf = formPdf(p), html = formHtml(p), csv = formCsv(p);
      const said = [...pdf.matchAll(/\((.*?[^\\])\) Tj/g)].map((m) => m[1].replace(/\\(\d{3})/g, (_, o) => new TextDecoder('windows-1252').decode(Uint8Array.of(parseInt(o, 8)))).replace(/\\([()\\])/g, '$1')).join(' ');
      const bare = (x: string) => x.replace(/\s+/g, ''), all = words(p).join(' ');
      for (const x of words(p)) { for (const one of x.split(/\s+/)) expect(bare(said)).toContain(bare(one)); expect(html.replace(/&amp;/g, '&')).toContain(x); }
      for (const one of said.split(/\s+/)) expect(`${all} Date`).toContain(one.replace(/^Signature,$/, 'Signature'));
      for (const b of p.blocks) expect(csv).toContain(b.heading);
      expect(pdf.match(/\/Type \/Page /g)).toHaveLength(1); expect(pdf).toMatch(/\/Subtype \/Image \/Width 8 \/Height 8 \/ColorSpace \/DeviceGray/); expect(/^[\x00-\x7f]*$/.test(pdf)).toBe(true);
      expect(html).not.toMatch(/https?:|<script|src="(?!data:image\/jpeg;base64,)/); expect(html).toContain("default-src 'none'");
      for (const x of [pdf, html, csv]) expect(x).not.toMatch(/pay ?slip/i);
    }
  });

  test('no place, trip name, trip note or full name gets on it, whatever the worker’s own report shows', () => {
    const { r } = made(form(), (x) => ({ ...x, places: 'names', trips: x.trips.map((y) => ({ ...y, from: 'SECRETFROM', to: 'SECRETTO', title: 'SECRETTITLE', note: 'SECRETNOTE' })), days: x.days.map((d) => ({ ...d, trips: d.trips.map((y) => ({ ...y, from: 'SECRETFROM', to: 'SECRETTO', title: 'SECRETTITLE', note: 'SECRETNOTE' })), clients: d.clients.map((c) => (c.who === 'Client 1' ? { ...c, who: 'Jordan Example' } : c)) })), clients: x.clients.map((c) => (c.who === 'Client 1' ? { ...c, who: 'Jordan Example', times: c.times.map((y) => ({ ...y, who: 'Jordan Example' })) } : c)) }));
    const all = LINES.map((l) => ({ key: l.key })), p = formPage(r, form({ lines: all }), {}, NOW, ['Jack Edwards', 'Jordan Example']);
    for (const x of [JSON.stringify(p), formPdf(p), formHtml(p), formCsv(p)]) { expect(x).not.toMatch(/SECRET|Jordan|Example Jordan|Jack/); expect(x).toContain('JE 2'); }
    // nor through how each client's travel is paid, or a part added to the report later
    const lean = askedFor({ ...r, travelUsed: [{ way: { by: 'none' }, who: ['Jordan Example'] }], later: { who: ['Jordan Example'] }, days: r.days.map((d) => ({ ...d, travelBy: { 'Jordan Example': 1 } })) } as Report, form({ lines: all }), []); expect(JSON.stringify(lean)).not.toMatch(/Jordan/);
    expect([...initialsFor(['AB', 'Jo Example', 'Jordan Example', 'JE'])]).toEqual([['AB', 'AB'], ['Jo Example', 'JE'], ['Jordan Example', 'JE 2'], ['JE', 'JE 3']]);
  });

  test('what a form leaves off isn’t in the copy anywhere, and clients the worker keeps off stay off', () => {
    const f = form({ lines: [{ key: 'hours' }], boxes: [] }), { r, p } = made(f), lean = askedFor(r, f, []);
    expect([lean.trips, lean.clients, lean.travelMs, lean.note]).toEqual([[], [], 0, '']);
    for (const x of [JSON.stringify(p), formCsv(p)]) { expect(x).not.toMatch(/\bkm\b|Kilometres|Travel time|\bAB\b|\bCD\b|workmate|Signature/); }
    // somebody who keeps clients off has none to give, and the form can't bring them back
    const none = formPage({ ...made().r, clients: [], days: made().r.days.map((d) => ({ ...d, clients: [] })) }, form(), {}, NOW);
    expect(none.blocks.map((b) => b.key)).toEqual(['days', 'sign', 'checked']); expect(JSON.stringify(none)).not.toMatch(/"AB"|"CD"/);
  });

  test('every copy says what it is not, and the signature lines are only lines', () => {
    expect(NOT_THIS).toBe('Not a timesheet, payroll record, NDIS claim or proof of working hours.');
    for (const s of STARTS) { const { p } = made({ ...newForm(s.key, ID, '2027-02-01'), business: 'Bluegum' }); expect([p.title, p.not]).toEqual(['Work hours', NOT_THIS]); for (const x of [formPdf(p), formHtml(p), formCsv(p)]) expect(x.split(NOT_THIS)).toHaveLength(2); }
    const { p } = made(); expect(p.blocks.filter((b) => b.key === 'sign' || b.key === 'checked').map((b) => b.heading)).toEqual(['Signature', 'Checked by']);
    // and nowhere else in the app is it called one
    const root = path.join(__dirname, '../..'), files = (fs.readdirSync(root, { recursive: true }) as string[]).filter((f) => /\.(tsx?|json)$/.test(f) && !f.includes('__tests__'));
    expect(files.filter((f) => /time[ _-]?sheet/i.test(f) || /time[ _-]?sheet/i.test(fs.readFileSync(path.join(root, f), 'utf8').replace(NOT_A, '')))).toEqual([]);
    expect(NOT_A).toBe('This is not a timesheet, payroll record, NDIS claim or proof of working hours.');
  });

  test('the sample a business looks at says what it will get: numbers, not initials', () => {
    for (const s of STARTS) { const { p } = made({ ...newForm(s.key, ID, '2027-02-01'), business: 'Bluegum' }), all = JSON.stringify(p.blocks); expect(all).not.toMatch(/"(AB|CD)"/); if (p.blocks.some((b) => b.key === 'clients')) expect(all).toMatch(/"Client 1".*"Client 2"/); }
  });

  test('a worker whose own copy names nobody gets numbers on the form too, and the overlap is only said where distance is asked for', () => {
    const r = made(form(), (x) => ({ ...x, places: 'stops', job: 'Job 1', totals: { ...x.totals, overlapMs: 90_000, overlapping: 2 }, clients: [{ ...x.clients[0], who: 'Client 1' }, { ...x.clients[1], who: 'Jordan Example' }] })).r, p = formPage(r, form(), {}, NOW), block = p.blocks.find((b) => b.key === 'clients') as { rows: { cells: string[] }[] };
    expect(block.rows.map((x) => x.cells[0])).toEqual(expect.arrayContaining(['Client 1', 'JE'])); expect(JSON.stringify(p)).not.toContain('Jordan'); expect(p.lines).toContain('Job 1 only'); expect(p.about.join()).toMatch(/2 trips overlap\. Totals count that time once/);
    expect(formPage(r, form({ lines: [{ key: 'hours' }] }), {}, NOW).about.join()).not.toMatch(/trips overlap/);
  });

  test('a note is written for the form, or there is none: the one on the worker’s report is never carried over', () => {
    for (const s of STARTS) expect(s.make().lines.map((l) => l.key)).not.toContain('notes');
    const r = made(form(), (x) => ({ ...x, note: 'DIARY' })).r, at = (a: Record<string, string>, f = noted()) => formPage(r, f, a, NOW);
    for (const p of [at({}), at({ [noteBox('week:2027-02-15+14')]: 'OTHERWEEK' }), at({ [noteBox(r.key)]: 'MINE' }, form())]) { for (const x of [JSON.stringify(p), formCsv(p), formPdf(p)]) expect(x).not.toMatch(/DIARY|OTHERWEEK|MINE/); expect(p.blocks.some((b) => b.key === 'notes')).toBe(false); }
    expect(at({ [noteBox(r.key)]: ' MINE ' }).blocks.find((b) => b.key === 'notes')).toEqual({ key: 'notes', heading: 'Notes', text: 'MINE' });
  });

  test('a day of work with no hours entered is said, even when the form has no line for it', () => {
    const f = form({ lines: [{ key: 'hours' }], boxes: [] }), { p, r } = made(f, (x) => ({ ...x, shifts: x.shifts.slice(1), days: x.days.map((d, i) => (i ? d : { ...d, shifts: [] })) }));
    expect(p.missing).toEqual(weekOf(r, NOW).missing); expect(p.missing[0]).toMatch(/Mon 1 Feb has work but no start and finish/);
  });

  test('boxes hold only what the worker put in; a box that says something new starts empty', () => {
    const f = form(), [num, tick] = f.boxes, r = made(f).r, at = (a: Record<string, string | boolean>, g = f) => formPage(r, g, a, NOW).boxes;
    expect(at({})).toEqual([['Employee number', 'Left empty'], ['Shift notes are done', 'Not ticked']]);
    const a = { [boxKey(num)]: '  0417 ', [boxKey(tick)]: true }; expect(at(a).map((x) => x[1])).toEqual(['0417', 'Ticked']);
    expect(at(a, form({ boxes: [{ label: 'Cost code', kind: 'text' }, { label: 'Employee number', kind: 'tick' }] })).map((x) => x[1])).toEqual(['Left empty', 'Not ticked']);
  });

  test('what anybody types can’t become code or a formula, and long words and long periods still fit', () => {
    const f = noted({ boxes: [{ label: 'Cost code', kind: 'text' }] }), r = made(f, (x) => ({ ...x, name: '<img src=x>', note: 'DIARY' })).r, p = formPage(r, f, { 'text:cost code': '=1+1', [noteBox(r.key)]: '=HYPERLINK("http://x")' }, NOW);
    expect(formHtml(p)).toContain('&lt;img src=x&gt;'); expect(formCsv(p)).toContain("'=1+1"); expect(formCsv(p)).toContain(`"'=HYPERLINK(""http://x"")"`);
    const W = 'W'.repeat(24), wide = form({ business: 'W'.repeat(60), words: { client: W, visit: W }, lines: LINES.map((l) => ({ key: l.key, word: W })), boxes: Array.from({ length: 6 }, (_, i) => ({ label: `${'W'.repeat(58)}${i}`, kind: 'text' as const })), logo: toBase64(jpeg({ parts: 3 })) });
    const big = made(wide, (x) => ({ ...x, days: [...x.days, ...x.days.map((d) => ({ ...d, day: '2027-02-12' })), ...x.days, ...x.days] })).p, pdf = formPdf(big);
    // everything stays on the paper
    for (const m of pdf.matchAll(/ ([\d.-]+) ([\d.-]+) Td/g)) { expect(Number(m[1])).toBeGreaterThanOrEqual(40); expect(Number(m[1])).toBeLessThan(556); expect(Number(m[2])).toBeGreaterThan(14); expect(Number(m[2])).toBeLessThan(842); }
    expect(formFits(made(form({ business: 'Nguyễn' })).p)).toBe(false);
  });

  test('sentence words: a capital goes inside a sentence, initials don’t', () => expect(['Participant', 'NSW team', 'Job', 'iCare'].map(low)).toEqual(['participant', 'NSW team', 'job', 'iCare']));
});

describe('on the phone', () => {
  let s: typeof import('../workForms'), w: typeof import('../workReport'), db: any;
  const at = (x: string) => Date.parse(`2027-02-${x}:00+10:30`);
  async function phone(trips: Trip[] = []) {
    jest.resetModules(); require('expo-sqlite').__resetAll(); shared.length = 0;
    db = await require('../../data/db').getDb(); w = require('../workReport'); s = require('../workForms');
    const { store } = require('../../state/store'); store.set({ purposePrefs: { work: true, ways: ['drive', 'people'] } });
    await w.changePrefs((p) => ({ ...p, tz: TZ, name: 'Pat Example' }));
    for (const x of trips) {
      await db.runAsync("INSERT INTO journeys (id, user_id, started_at, ended_at, status, role, activity, distance_m, purpose, updated_at) VALUES (?, ?, ?, ?, 'complete', 'driver', 'drive', 99, 'work', 0)", x.id, store.get().me.id, x.start, x.end);
      for (const p of x.fixes) await db.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon, acc, speed) VALUES (?, ?, ?, ?, ?, ?, ?)', x.id, p.seg, p.t, p.lat, p.lon, p.acc, p.speed);
    }
  }
  const two = [trip('a', '2027-02-03T10:00:00+10:30', PLACE.unley, [{ to: PLACE.norwood, mins: 14 }]), trip('b', '2027-02-10T10:00:00+10:30', PLACE.norwood, [{ to: PLACE.unley, mins: 14 }])];

  test('a fortnight is its two weeks added together, with the same days, and its note is its own', async () => {
    await phone(two);
    for (const d of ['03', '10']) await w.saveShift({ start: at(`${d}T09:00`), end: at(`${d}T15:00`), breakMs: 30 * 60_000 }, NOW);
    await w.changePrefs((p) => ({ ...p, notes: { 'week:2027-02-01': 'FIRSTWEEK' } }));
    const a = (await w.review('week', 'week:2027-02-01'))!.report, b = (await w.review('week', 'week:2027-02-08'))!.report, f = form(), r = (await s.payReview(f))!;
    expect(r.periods.map((p) => p.key)).toEqual(['week:2027-02-01+14']);
    expect(r.report.days.map((d) => d.day)).toEqual([...a.days, ...b.days].map((d) => d.day));
    const [x, y, z] = [r.report, a, b].map((q) => weekOf(q, NOW).sums); expect(x.hoursMs).toBe(y.hoursMs + z.hoursMs); expect(x.meters).toBeCloseTo(y.meters + z.meters, 6);
    expect(r.report.note).toBe('');
    // a week that starts on a Wednesday
    const wed = (await s.payReview(form({ period: { weeks: 1, first: '2027-02-03' } }), 'week:2027-02-03'))!; expect(wed.report.days.map((d) => d.day)).toEqual(['2027-02-03']); expect(wed.periods).toHaveLength(2);
    // the ordinary week is as it was
    expect((await w.review('week', 'week:2027-02-01'))!.report).toEqual(a);
  });

  test('opened, filled in and sent: exactly what was read, and not if anything changed since', async () => {
    await phone(two); await w.saveShift({ start: at('03T09:00'), end: at('03T15:00'), breakMs: 0 }, NOW);
    expect((await s.addForm('junk')).ok).toBe(false); expect((await s.keptForms()).forms).toEqual([]);
    const got = await s.addForm(formFile(form())); if (!got.ok) throw new Error(got.why);
    await s.saveAnswers(ID, { 'text:employee number': '0417' });
    const f = (await s.keptForm(ID))!.form, r = (await s.payReview(f))!, page = formPage(r.report, f, (await s.keptForms()).answers[ID], NOW, []), seen = { r, form: f, page };
    expect(await s.sharePage(seen, 'page')).toBe('shared'); expect(shared[0].path).toMatch(/work-hours-form-2027-02-01-pat-example\.pdf$/); expect(shared[0].text).toBe(formPdf(page));
    expect(await s.sharePage(seen, 'csv')).toBe('shared'); expect(shared[1].text).toBe(formCsv(page)); expect(fs.readdirSync(path.dirname(shared[1].path.replace('file://', '')))).toHaveLength(1);
    await w.saveShift({ start: at('04T09:00'), end: at('04T10:00'), breakMs: 0 }, NOW); expect(await s.sharePage(seen, 'csv')).toBe('changed');
    const again = { ...seen, r: (await s.payReview(f))! }; await s.addForm(formFile(form({ words: { client: 'Guest' } }))); expect(await s.sharePage(again, 'csv')).toBe('changed'); expect(shared).toHaveLength(2);
    // the newer form took the old one's place, and what was typed stayed
    expect((await s.keptForms()).forms).toHaveLength(1); expect((await s.keptForms()).answers[ID]).toEqual({ 'text:employee number': '0417' });
    await s.removeForm(ID); expect(await s.keptForms()).toEqual({ forms: [], answers: {} });
  });

  test('a form set up here is never written over by a file, and a shared form says nothing about the worker', async () => {
    await phone(); const f = await s.startForm('trade', TZ); await s.saveForm({ ...f, business: 'Ridge' });
    await s.saveAnswers(f.id, { 'text:job number': 'MINE' });
    await s.shareForm((await s.keptForm(f.id))!.form); expect(shared[0].path).toMatch(/work-hours-form-ridge\.json$/); expect(shared[0].text).not.toMatch(/MINE|Pat/);
    const r = await s.addForm(shared[0].text.replace('Ridge', 'Changed')); expect(r.ok).toBe(false); expect((await s.keptForm(f.id))!.form.business).toBe('Ridge');
    for (let i = 0; i < 12; i++) await s.addForm(formFile(form({ id: `another-form-${i}` }))); expect((await s.keptForms()).forms).toHaveLength(FORM_RULES.kept);
  });

  test('a client given another name, or spelt two ways, is one person on the form with one number', async () => {
    await phone(); const at = (t: string) => Date.parse(`2027-02-03T${t}:00+10:30`), f = noted(), H = (r: Report) => { const b = formPage(r, f, {}, NOW).blocks.find((x) => x.key === 'clients') as { rows: { cells: string[] }[] }; return b.rows.filter((x) => !/^No /.test(x.cells[0])).map((x) => x.cells.slice(0, 2)); }, get = async () => (await s.payReview(f))!;
    await w.changePrefs((p) => ({ ...p, shared: 'each' })); await w.saveShift({ start: at('09:00'), end: at('15:00'), breakMs: 0 }, NOW);
    await w.saveClient({ id: 'a', who: 'AB', start: at('09:00'), end: at('11:00') }, undefined, NOW); await w.saveClient({ id: 'b', who: ' ab', start: at('12:00'), end: at('13:00') }, undefined, NOW);
    expect(H((await get()).report)).toEqual([['Client 1', '3 h']]);
    await w.saveClient({ id: 'a', who: 'QZ', start: at('09:00'), end: at('11:00') }, undefined, NOW, true); let r = await get(); expect(H(r.report)).toEqual([['Client 1', '3 h']]); expect([...r.numbers!]).toEqual([['QZ', 'Client 1']]);
    await w.changePrefs((p) => ({ ...p, initials: true })); expect(H((await get()).report)).toEqual([['QZ', '3 h']]);
    // two spellings from before: the form screen asks, and until they answer the time they share isn't paid twice
    await w.changePrefs((p) => ({ ...p, initials: undefined, clients: p.clients!.map((c) => (c.id === 'b' ? { ...c, who: 'qz', start: at('10:00') } : c)) })); r = await get(); expect(r.twins).toEqual([['QZ', 'qz']]); expect(r.report.extraMs).toBe(0); expect(JSON.stringify(formPage(r.report, f, {}, NOW))).not.toMatch(/QZ/i);
    await w.samePerson(['QZ', 'qz']); expect(H((await get()).report)).toEqual([['Client 1', '4 h']]);
  });

  test('deleting all journeys keeps a form’s note where there are typed hours; deleting the hours clears what was typed on every form', async () => {
    await phone(two); const f = noted(); await s.saveForm(f); const typed = { [boxKey(f.boxes[0])]: '0417', [noteBox('week:2027-02-01+14')]: 'KEEP', [noteBox('week:2027-01-04+14')]: 'ONLY TRIPS' }; await s.saveAnswers(f.id, typed);
    await w.saveShift({ start: Date.parse('2027-02-10T09:00:00+10:30'), end: Date.parse('2027-02-10T15:00:00+10:30'), breakMs: 0 }, NOW);
    await require('../dataExport').deleteAllJourneys(); const { [noteBox('week:2027-01-04+14')]: _, ...left } = typed; expect((await s.keptForms()).answers[f.id]).toEqual(left); expect((await s.payReview(f))!.report.shifts).toHaveLength(1);
    await w.forgetWorkHours(); const k = await s.keptForms(); expect([k.forms.length, k.answers]).toEqual([1, {}]);
  });

  test('opening the file of a form set up here says it is here, and makes no second one', async () => {
    await phone(); const f = form({ business: 'Mine' }); await s.saveForm(f);
    for (const x of [f, { ...f, business: 'An older copy' }]) expect(await s.addForm(formFile(x))).toEqual({ ok: false, why: expect.stringMatching(/It’s here already/) });
    expect((await s.keptForms()).forms).toEqual([{ form: f, mine: true }]);
  });

  test('a backup fills in what was typed on a form that is here, only where there is nothing', async () => {
    await phone(); const f = noted(), num = boxKey(f.boxes[0]), tick = boxKey(f.boxes[1]), n1 = noteBox('week:2027-02-01+14'), n2 = noteBox('week:2027-02-15+14'); await s.saveForm(f); await s.saveAnswers(f.id, { [num]: '0417', [tick]: true, [n1]: 'First', [n2]: 'Second' });
    const file = JSON.parse(JSON.stringify(await s.formsForExport()));
    await w.forgetWorkHours(); expect((await s.keptForms()).answers).toEqual({}); await s.restoreForms(file); expect(await s.keptForms()).toEqual(file);
    await s.saveAnswers(f.id, { [num]: '', [tick]: false, [n1]: 'Mine' }); await s.restoreForms(file); expect((await s.keptForms()).answers[f.id]).toEqual({ [num]: '', [tick]: false, [n1]: 'Mine', [n2]: 'Second' });
    await s.restoreForms({ ...file, answers: { [f.id]: { [num]: { a: 1 }, x: 'y'.repeat(5000) } } }); expect((await s.keptForms()).answers[f.id][num]).toBe(''); expect((await s.keptForms()).forms).toHaveLength(1);
  });

  test('a note written before the pay period’s first day changed can still be found, isn’t printed by itself, and lasts as long as the hours', async () => {
    const was = noteBox('week:2027-02-01+14'), a = { [was]: 'OLD NOTE', 'text:employee number': '1', [noteBox('week:2027-01-18+14')]: ' ' }, now = { weeks: 2 as const, first: '2027-02-08' }, at = (k: string) => payKey(now)(k);
    const all = [at('2027-01-30'), at('2027-02-10'), at('2027-02-24')];
    expect(oldNotes(a, { weeks: 2, first: '2027-02-01' }, 'week:2027-02-01+14', ['week:2027-02-01+14'])).toEqual([]); // nothing changed: it is simply there
    for (const k of all.slice(0, 2)) expect(oldNotes(a, now, k, all)).toEqual([{ box: was, days: ['2027-02-01', '2027-02-14'], text: 'OLD NOTE' }]);
    expect(oldNotes(a, now, all[2], all)).toEqual([]); expect(oldNotes(a, now, all[2], [all[2]])).toHaveLength(1); // no period left that touches it: it's on every one
    expect(oldNotes(a, { weeks: 1, first: '2027-02-01' }, 'week:2027-02-08', ['week:2027-02-08'])).toHaveLength(1); // a week in place of a fortnight
    await phone(two); const f = noted({ period: now }); await s.saveForm(f); await s.saveAnswers(f.id, a); await w.saveShift({ start: Date.parse('2027-02-03T09:00:00+10:30'), end: Date.parse('2027-02-03T15:00:00+10:30'), breakMs: 0 }, NOW);
    expect(JSON.stringify(formPage((await s.payReview(f))!.report, f, a, NOW))).not.toContain('OLD NOTE');
    await require('../dataExport').deleteAllJourneys(); expect((await s.keptForms()).answers[f.id][was]).toBe('OLD NOTE');
  });

  test('choosing a logo: its clear parts are white before it is a JPEG, and no copy of it is left behind', async () => {
    const { PNG } = require('pngjs'), clear = new PNG({ width: 2, height: 1 }), saved: string[] = [], cache = require('expo-file-system/legacy').cacheDirectory as string, gone = (u: string) => !fs.existsSync(u.replace('file://', '')); clear.data = Buffer.from([0, 0, 0, 0, 9, 9, 9, 255]);
    fs.mkdirSync(cache.replace('file://', ''), { recursive: true }); fs.writeFileSync(`${cache.replace('file://', '')}picked.png`, 'x');
    let turned: number[] = [];
    jest.doMock('expo-image-picker', () => ({ launchImageLibraryAsync: async () => ({ canceled: false, assets: [{ uri: `${cache}picked.png` }] }) }), { virtual: true });
    jest.doMock('expo-image-manipulator', () => ({ SaveFormat: { PNG: 'png', JPEG: 'jpeg' }, ImageManipulator: { manipulate: (uri: string) => ({ resize() {}, renderAsync: async () => ({ width: 2, height: 1, saveAsync: async ({ format }: { format: string }) => {
      if (format === 'jpeg') turned = [...PNG.sync.read(fs.readFileSync(uri.replace('file://', ''))).data];
      const to = `${cache}made-${saved.length}`; fs.writeFileSync(to.replace('file://', ''), 'x'); saved.push(uri, to); return { uri: to, base64: format === 'png' ? PNG.sync.write(clear).toString('base64') : toBase64(jpeg()) };
    } }) }) } }), { virtual: true });
    await phone(); const l = await s.pickLogo(); expect(turned).toEqual([255, 255, 255, 255, 9, 9, 9, 255]); expect(cleanJpeg(fromBase64(l!)!, 480)).toMatchObject({ w: 8, h: 8 }); expect(saved).toHaveLength(4); expect(saved.every(gone)).toBe(true);
    jest.dontMock('expo-image-picker'); jest.dontMock('expo-image-manipulator');
  });

  test('forms come back from a backup through the same door, and never over one that is here', async () => {
    await phone(); const f = await s.startForm('round', TZ); await s.addForm(formFile(form())); await s.saveAnswers(ID, { 'text:employee number': '0417' });
    const file = JSON.parse(JSON.stringify(await s.formsForExport())); await phone(); await s.restoreForms(file);
    const k = await s.keptForms(); expect(k.forms.map((x) => [x.form.id, x.form.business, !!x.mine]).sort()).toEqual([[f.id, '', true], [ID, 'Bluegum Support', false]].sort()); expect(k.answers[ID]).toEqual({ 'text:employee number': '0417' });
    await s.restoreForms({ forms: [{ form: { ...form(), business: 'Other' } }, { form: { ...form({ id: 'bad-form-000' }), script: 'x' } }, null, 7] }); expect(await s.keptForms()).toEqual(k);
    for (const x of [null, 7, 'x', [], {}, { forms: 'x' }]) await s.restoreForms(x); expect(await s.keptForms()).toEqual(k);
  });
});

describe('switched off', () => {
  const root = path.join(__dirname, '../../..'), read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
  const load = (env: Record<string, string>) => { const was = { ...process.env }; delete process.env.EXPO_PUBLIC_STORE; delete process.env.EXPO_PUBLIC_WORK_FORMS; Object.assign(process.env, env); let on = false; jest.isolateModules(() => { on = require('../../config/release').WORK_FORMS; }); process.env = was; return on; };
  test('off unless a test build asks for it, never in the stores, with no way in and no build that turns it on', () => {
    expect([load({}), load({ EXPO_PUBLIC_WORK_FORMS: '1' }), load({ EXPO_PUBLIC_WORK_FORMS: '1', EXPO_PUBLIC_STORE: '1' })]).toEqual([false, true, false]);
    expect(read('src/app/_layout.tsx')).toMatch(/guard=\{WORK_FORMS\}>\s*<Stack\.Screen name="work-report\/forms"[^\n]*\n\s*<Stack\.Screen name="work-report\/form-setup"[^\n]*\n\s*<Stack\.Screen name="work-report\/form"[^\n]*\n\s*<\/Stack\.Protected>/);
    expect(read('src/components/WorkFormPage.tsx')).toContain('FormsRow = () => (WORK_FORMS ? <BigRow');
    const all = (fs.readdirSync(path.join(root, 'src'), { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !f.includes('__tests__')); expect(all.filter((f) => read(`src/${f}`).includes("'/work-report/forms'"))).toEqual(['components/WorkFormPage.tsx']);
    for (const f of fs.readdirSync(path.join(root, '.github/workflows'))) expect(read(`.github/workflows/${f}`)).not.toContain('WORK_FORMS');
  });
  test('it never talks to a server, and never says payslip, price or buy', () => {
    const files = ['src/core/workForm.ts', 'src/core/workFormPage.ts', 'src/core/workFormSample.ts', 'src/core/jpeg.ts', 'src/services/workForms.ts', 'src/components/WorkFormPage.tsx', 'src/app/work-report/forms.tsx', 'src/app/work-report/form-setup.tsx', 'src/app/work-report/form.tsx'];
    for (const f of files) { expect(read(f)).not.toMatch(/\bfetch\(|supabase|services\/cloud|XMLHttp|WebSocket|console\./); if (!f.endsWith('workForm.ts')) expect([f, /[Pp]ay ?slip|\bbuy\b|purchase|subscri|\bprice|\bA\$|NDIS/.exec(read(f).replace(NOT_THIS, ''))?.[0]]).toEqual([f, undefined]); }
  });
});
