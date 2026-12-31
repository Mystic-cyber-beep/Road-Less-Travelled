import { cleanJpeg, fromBase64, toBase64 } from './jpeg';

/**
 * A business's own work hours form: which lines, in what order, in whose words, for which days. It holds no figures and
 * no worker's details, only how to lay out what that worker's own report already shows. It arrives as a file from
 * somebody we don't know, so everything in it is checked here, and anything this app doesn't know is refused. Pure.
 */
export const FORM_RULES = {
  /** the whole file, in characters */
  file: 120_000,
  name: 60, word: 24, box: 60, boxes: 6,
  /** what is typed into a box */
  answer: 60, /** the note a worker writes for one */ note: 600,
  /** the logo: a JPEG, this many bytes and this many dots each way at most */
  logoBytes: 60_000, logoSide: 480,
  /** forms kept on one phone */
  kept: 10,
};

export type LineKey = 'hours' | 'breaks' | 'overlap' | 'travel' | 'km' | 'clients' | 'notes' | 'sign' | 'checked';
/** `usual`: what it is called unless the business says. `what`: what it really is, said to both of them */
export const LINES: { key: LineKey; usual: string; what: string }[] = [
  { key: 'hours', usual: 'Hours', what: 'Start, finish and hours, less any unpaid break' },
  { key: 'breaks', usual: 'Unpaid break', what: 'Breaks already taken off the hours' },
  { key: 'overlap', usual: 'Overlap, paid again', what: 'Time with two clients at once, once more, if their work pays for both' },
  { key: 'travel', usual: 'Travel time', what: 'Paid travel, however their work counts it' },
  { key: 'km', usual: 'Driven', what: 'Distance driven for work, recorded by the phone' },
  { key: 'clients', usual: 'By client', what: 'The same figures for each client, by initials or a number' },
  { key: 'notes', usual: 'Notes', what: 'A note the worker writes for this form, if they want to' },
  { key: 'sign', usual: 'Signature', what: 'A line to sign on paper' },
  { key: 'checked', usual: 'Checked by', what: 'A second line, for whoever checks it' },
];
/** The ones that are columns of the days. */
export const COLUMNS: LineKey[] = ['hours', 'breaks', 'overlap', 'travel', 'km'];
export interface FormLine { key: LineKey; /** their own word for it */ word?: string }
export interface FormBox { label: string; kind: 'text' | 'tick' }
export interface FormWords { client?: string; visit?: string }
export interface WorkForm {
  id: string; business: string; /** a small JPEG, base64 */ logo?: string;
  lines: FormLine[]; words: FormWords; boxes: FormBox[];
  /** `first`: a day a pay period starts on. The others are counted from it, back and forward */
  period: { weeks: 1 | 2; first: string };
}
export const USUAL = { client: 'Client', visit: 'Shift' };
export const wordOf = (f: WorkForm, k: LineKey) => {
  const own = f.lines.find((l) => l.key === k)?.word;
  return own ?? (k === 'clients' ? `By ${low(f.words.client ?? USUAL.client)}` : LINES.find((l) => l.key === k)!.usual);
};
/** "Participant" inside a sentence; "NSW Team" stays as it is. */
export const low = (s: string) => (/^\p{Lu}[^\p{Lu}]*$/u.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

// ───────────────────────────── what a business may write

// Each is looked for in `flat` words, where dots, dashes and any number of spaces are one space.
const PEOPLE = '(service user|client|customer|participant|patient|resident|consumer|member|guest|passenger|student|tenant|person|people|kid|child|children|baby|boy|girl|family|parent|mum|mom|dad|mother|father|son|daughter|brother|sister|husband|wife|partner|friend|carer)';
/** Things a form must never ask a worker for: the report doesn't show them, so neither can a form. */
const ASKS = new RegExp(`\\b(address(es)?|homes?|houses?|streets?|suburbs?|towns?|city|post ?codes?|routes?|maps?|gps|locations?|where|places?|destinations?|live|lives|who|whom|whose|surnames?|initials?|nick ?names?|kin|relatives?|relationship|contacts?|names? of|${PEOPLE}\\P{L}{0,3}s?\\P{L}{0,3}names?|born|birth|dob|birthday|age|medicare|passport|licen[cs]e|bank|bsb|account (number|name|details)|(credit|debit|id) card|card number|tfn|password|passcode|pin|diagnos\\p{L}*|disabilit\\p{L}*|medication|medical|health|phone|mobile|e ?mail)\\b|^((the|your|full|first|last|given|family|middle|other) )*names?$|\\b(full|first|last|given|family|middle|preferred) names?\\b`, 'iu');
/** And in a box to type in: who it was, where they were taken, or how they were. As a word for a client or a visit these are fine. */
const BOX_ASKS = new RegExp(`\\b(seen|visited|(pick|drop)(ped|ed)? ?(ups?|offs?)|(collected|dropped|picked|taken|drove|driven|trip|travel|travelled|went|moved|delivered|brought) (from|to|at)|(collection|start|starting|end|finish|finishing|meeting) point|collection from|venues?|${PEOPLE}( ?s)? (details?|info|information|ids?|numbers?|no|ref|reference|code)|cared for|looked after|telephone|tel)\\b|^(from|to)$|^((the|your|my|new|main|which) )*${PEOPLE}( ?s)?( \\d+)?$`, 'iu');
/** How somebody is. A van's is fine. */
const CONDITION = /\bconditions?\b/iu, OF_THINGS = /\b(van|car|ute|truck|vehicle|trailer|tools?|equipment|machine|road|weather|site) conditions?\b/giu;
/** About somebody's health: not even as a yes or no. It's a form for work hours, not a care record. */
const HEALTH = /\b(seizures?|symptoms?|disabilit\p{L}*|disabled|diagnos\p{L}*|behaviou?rs?|behaviou?ral|violen(t|ce)|medications?|medicines?|meds)\b/iu;
/** Somewhere to visit, as the business's word for a visit. */
const VISIT = /\b(home|house) (visit|call)s?\b/giu;
/** It says what was worked, never what is owed, and is nothing official. */
const RECORD = /\b(time ?(sheet|card)s?|pay ?(slip|stub|advice|statement|record|sheet)s?|pay ?roll (record|report)s?|(wage|salary) slips?|remittance advices?|tax invoices?|payment summar(y|ies)|statements? of earnings|earnings statements?|official (record|document|form)s?|certified (hours?|records?|copy|true)|hours certified)\b/iu;
/** What a business's own name can't say either. By the phrase: "Tax", "Award" or "Proof" may be in a real one. */
const NAMED = /\b(pay ?roll|(ndis )?claims? (forms?|numbers?|records?)|ndis (claim|invoice|record)s?|proofs? of (hours?|work|working|employment|attendance|pay))\b/iu;
/** What a box to tick can't say, besides health. Nothing is typed in one, so the rest is fine. */
const TICK = /\b(claim(s|ed|ing)?|proofs? of (hours?|work|working|employment|attendance|pay))\b/iu;
const PAY = /\b(claim(s|ed|ing)?|bonus(es)?|allowances?|penalt(y|ies)|fees?|prices?|pay(?! (roll|number|no|id|period|week)\b)|proofs?|rates?|wages?|salary|earnings|award|tax|taxes|paye|payg|super|superannuation|gst|vat|ndis|invoices?|amount|owed|owing|payable|(total|amount|balance) due|pay ?roll(?! (number|no|id)\b))\b|[$€£¥]/iu;
/** Refused words run together ("homeaddress") are taken apart where the whole of it is made of these. */
const PARTS = 'home|house|street|address|client|customer|participant|patient|person|people|kids?|child|names?|full|first|last|next|of|kin|date|birth|phone|mobile|telephone|email|number|details?|info|id|drop|pick|off|up|point|from|to|at|collected|collection|taken|start|end|who|you|saw|with|where|bank|account|card|health|medical|condition|ndis|claims?|claimed|proof|payroll|pay|roll|records?|slips?|stubs?|advice|statement|summary|payment|remittance|earnings|wages?|salary|tax|invoices?|official|certified|hours?|hourly|rate|total|amount|due|owed|time|sheets?';
const TOGETHER = new RegExp(`^(?:${PARTS}){2,}$`, 'i'), PART = new RegExp(`(${PARTS})(?=(?:${PARTS})*$)`, 'gi');
const apart = (w: string) => (w.length > 5 && TOGETHER.test(w) ? (w.match(PART) ?? [w]).join(' ') : w);
/** Written another way it is still the same word: "Pay.slip", "PaySlip", "P a y s l i p", "N.D.I.S.". */
const flat = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').replace(/(\p{L})(\p{N})/gu, '$1 $2').replace(/(\p{N})(\p{L})/gu, '$1 $2')
  .replace(/[^\p{L}\p{N}$€£¥]+/gu, ' ').trim().split(' ').reduce<string[]>((all, w, i, ws) => { const one = (x?: string) => !!x && /^\p{L}$/u.test(x); if (one(w) && one(ws[i - 1]) && all.length) all[all.length - 1] += w; else all.push(w); return all; }, []).map(apart).join(' ');
const LINK = /:\/\/|\bwww\.|\bjavascript:|\bdata:|@|\b[\p{L}\p{N}-]+\.(com|net|org|au|nz|uk|us|ca|io|co|app|info|biz|ly|me|link|xyz|top|site|online|dev|gov|edu)\b/iu;
/** letters, numbers and ordinary punctuation: nothing invisible, nothing that turns the writing around, no code */
const PLAIN = /^[\p{L}\p{M}\p{N}\p{Zs}.,'’‘“”"!?&()+/#:;–—_-]+$/u;

/** Why these words can't go on a form, in plain words, or null when they can. */
export function wrongWords(s: string, max: number, part: 'name' | 'word' | 'box' | 'tick' = 'word'): string | null {
  const x = s.trim();
  if (!x) return 'It’s empty.';
  if (x.length > max) return `Keep it to ${max} letters.`;
  if (LINK.test(x)) return 'No links, websites or email addresses.';
  if (!PLAIN.test(x)) return 'Only letters, numbers and ordinary punctuation.';
  const y = flat(x);
  if (RECORD.test(y.replace(/\btime (?=sheet metal\b)/gi, '')) || /time(?=sheet(?!s?metal))|payslip/i.test(y.replace(/ /g, '')) || (part === 'name' && NAMED.test(y))) return 'It can’t be called that. It’s a form for work hours, and nothing more official.';
  if (part === 'name') return null;
  const ASK = 'A form can’t ask for this. It isn’t on the worker’s own report.';
  if (part === 'tick') return TICK.test(y) ? 'It shows what was worked, not claims or proof.' : HEALTH.test(y) ? ASK : null;
  if (PAY.test(y)) return 'It shows what was worked, not pay, rates, tax or claims.';
  const z = part === 'word' ? y.replace(VISIT, '') : y;
  return ASKS.test(z) || (part === 'box' && (HEALTH.test(z) || BOX_ASKS.test(z) || CONDITION.test(z.replace(OF_THINGS, '')))) ? ASK : null;
}

const isDay = (s: unknown): s is string => { if (typeof s !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(s)) return false; const d = new Date(`${s}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; };
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
/** Only these names, nothing else beside them. */
const only = (o: Obj, names: string[]) => Object.keys(o).every((k) => names.includes(k));

const MARK = 'road-less-travelled-work-hours-form';
export const formText = (f: WorkForm) => JSON.stringify({ what: MARK, version: 1, ...f });
export const formFile = (f: WorkForm) => formText(tidy(f));
/** Made of its known parts only, so what is shared is never more than a form. */
export const tidy = (f: WorkForm): WorkForm => ({
  id: f.id, business: f.business.trim(), ...(f.logo ? { logo: f.logo } : {}), lines: f.lines.map((l) => ({ key: l.key, ...(l.word?.trim() ? { word: l.word.trim() } : {}) })),
  words: { ...(f.words.client?.trim() ? { client: f.words.client.trim() } : {}), ...(f.words.visit?.trim() ? { visit: f.words.visit.trim() } : {}) },
  boxes: f.boxes.map((b) => ({ label: b.label.trim(), kind: b.kind })), period: { weeks: f.period.weeks, first: f.period.first },
});

export type Opened = { ok: true; form: WorkForm } | { ok: false; why: string };
const NOT = 'This isn’t a work hours form from this app.', MORE = 'This form has something in it this app doesn’t know, so it wasn’t opened.';
/** The one way in, for a file, a backup and what is stored alike. */
export function openForm(text: string): Opened {
  const no = (why: string): Opened => ({ ok: false, why });
  if (text.length > FORM_RULES.file) return no('This file is too big to be a work hours form.');
  let d: unknown;
  try { d = JSON.parse(text.replace(/^\ufeff/, '')); } catch { return no(NOT); }
  if (!isObj(d) || d.what !== MARK) return no(NOT);
  if (d.version !== 1) return no('This form was made with a newer version of the app. Update yours, then try again.');
  if (!only(d, ['what', 'version', 'id', 'business', 'logo', 'lines', 'words', 'boxes', 'period'])) return no(MORE);
  if (typeof d.id !== 'string' || !/^[A-Za-z0-9-]{8,40}$/.test(d.id)) return no(NOT);
  const bad = (what: string, why: string) => no(`This form wasn’t opened. ${what}: ${why}`);
  if (typeof d.business !== 'string') return no(NOT);
  const name = wrongWords(d.business, FORM_RULES.name, 'name');
  if (name) return bad('The business’s name', name);

  if (!Array.isArray(d.lines) || !d.lines.length || d.lines.length > LINES.length) return no(MORE);
  const lines: FormLine[] = [];
  for (const l of d.lines as unknown[]) {
    if (!isObj(l) || !only(l, ['key', 'word']) || !LINES.some((x) => x.key === l.key) || lines.some((x) => x.key === l.key) || !['string', 'undefined'].includes(typeof l.word)) return no(MORE);
    const why = l.word == null ? null : wrongWords(l.word as string, FORM_RULES.word);
    if (why) return bad(`“${short(l.word as string)}”`, why);
    lines.push({ key: l.key as LineKey, ...(l.word ? { word: (l.word as string).trim() } : {}) });
  }
  if (!lines.some((l) => l.key === 'hours')) return no('This form has no hours on it, so it wasn’t opened.');

  if (!isObj(d.words) || !only(d.words, ['client', 'visit'])) return no(MORE);
  const words: FormWords = {};
  for (const k of ['client', 'visit'] as const) {
    const v = d.words[k];
    if (v === undefined) continue;
    if (typeof v !== 'string') return no(MORE);
    const why = wrongWords(v, FORM_RULES.word);
    if (why) return bad(`“${short(v)}”`, why);
    words[k] = v.trim();
  }

  if (!Array.isArray(d.boxes) || d.boxes.length > FORM_RULES.boxes) return no(MORE);
  const boxes: FormBox[] = [];
  for (const b of d.boxes as unknown[]) {
    if (!isObj(b) || !only(b, ['label', 'kind']) || typeof b.label !== 'string' || (b.kind !== 'text' && b.kind !== 'tick')) return no(MORE);
    const why = wrongWords(b.label, FORM_RULES.box, b.kind === 'tick' ? 'tick' : 'box');
    if (why) return bad(`“${short(b.label)}”`, why);
    if (boxes.some((x) => same(x.label, b.label as string))) return bad(`“${short(b.label)}”`, 'It’s there twice.');
    boxes.push({ label: b.label.trim(), kind: b.kind });
  }

  const p = d.period;
  if (!isObj(p) || !only(p, ['weeks', 'first']) || (p.weeks !== 1 && p.weeks !== 2) || !isDay(p.first)) return no(MORE);

  let logo: string | undefined;
  if (d.logo !== undefined) {
    const j = typeof d.logo === 'string' && d.logo.length <= Math.ceil(FORM_RULES.logoBytes / 3) * 4 ? fromBase64(d.logo) : null, clean = j && cleanJpeg(j, FORM_RULES.logoSide);
    if (!clean) return no('The logo in this form isn’t a small picture, so the form wasn’t opened.');
    logo = toBase64(clean.bytes);
  }
  return { ok: true, form: tidy({ id: d.id, business: d.business, logo, lines, words, boxes, period: { weeks: p.weeks, first: p.first } }) };
}
const short = (s: string) => (s.length > 40 ? `${s.slice(0, 40)}…` : s).replace(/[^\p{L}\p{N}\p{P}\p{Zs}]/gu, '');
export const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** What still stops it being shared, or null. The same rules the other phone will use. */
export const formProblem = (f: WorkForm): string | null => { const r = openForm(formFile(f)); return r.ok ? null : !f.business.trim() ? 'Put in the business’s name first.' : r.why.replace('This form wasn’t opened. ', '').replace(/, so (it|the form) wasn’t opened/, ''); };

// ───────────────────────────── the pay period

const DAY = 86_400_000, day0 = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const addDays = (d: string, n: number) => new Date(day0(d) + n * DAY).toISOString().slice(0, 10);
export const startOf = (p: WorkForm['period'], day: string) => { const n = p.weeks * 7; return addDays(p.first, Math.floor((day0(day) - day0(p.first)) / DAY / n) * n); };
/** A fortnight, or a week that doesn't start on a Monday, keeps its notes apart from the ordinary week's. */
export const payKey = (p: WorkForm['period']) => (day: string) => `week:${startOf(p, day)}${p.weeks === 2 ? '+14' : ''}`;
export const payDays = (key: string): [string, string] => { const a = key.slice(5, 15); return [a, addDays(a, key.endsWith('+14') ? 13 : 6)]; };

// ───────────────────────────── three to start from

export type StartKey = 'support' | 'trade' | 'round';
export const STARTS: { key: StartKey; label: string; make: () => Omit<WorkForm, 'id' | 'business' | 'period'> & { weeks: 1 | 2 } }[] = [
  { key: 'support', label: 'Support work', make: () => ({ weeks: 2, words: { client: 'Participant', visit: 'Shift' }, boxes: [{ label: 'Employee number', kind: 'text' }, { label: 'Shift notes are done', kind: 'tick' }], lines: [{ key: 'hours' }, { key: 'breaks' }, { key: 'overlap' }, { key: 'travel' }, { key: 'km' }, { key: 'clients' }, { key: 'sign' }, { key: 'checked' }] }) },
  { key: 'trade', label: 'Tradesperson', make: () => ({ weeks: 1, words: { client: 'Customer', visit: 'Job' }, boxes: [{ label: 'Job number', kind: 'text' }, { label: 'Cost code', kind: 'text' }], lines: [{ key: 'hours', word: 'On the tools' }, { key: 'breaks', word: 'Smoko and lunch' }, { key: 'km' }, { key: 'clients' }, { key: 'sign' }] }) },
  { key: 'round', label: 'Cleaner or delivery', make: () => ({ weeks: 1, words: { client: 'Customer', visit: 'Run' }, boxes: [{ label: 'Employee number', kind: 'text' }, { label: 'Vehicle checked', kind: 'tick' }], lines: [{ key: 'km' }, { key: 'hours' }, { key: 'breaks' }, { key: 'sign' }] }) },
];
export function newForm(start: StartKey, id: string, monday: string): WorkForm {
  const { weeks, ...rest } = STARTS.find((x) => x.key === start)!.make();
  return { id, business: '', ...rest, period: { weeks, first: monday } };
}
