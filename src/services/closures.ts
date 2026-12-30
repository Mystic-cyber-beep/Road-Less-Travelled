import { LonLat, haversine } from '../core/geo';
import { idsOf, normName } from '../core/canonical';
import { Place } from '../core/places';

/**
 * What official pages say is closed (src/data/closures.json, read by a person; the app never changes it).
 * A closed place keeps its photo and its place on the map, in search and in My Pins, with a plain mark.
 * It is never offered to anyone. The two questions to ask: `closureFor(place)` for what to show,
 * `isShut(place)` for whether to hold it back.
 */
export interface Closure {
  id: string; name: string; ids: string[];
  /** everywhere inside [w, s, e, n], except names matching `open` */
  box?: [number, number, number, number]; open?: string;
  /** closed: all of it. part: some of it (`hold`: still not suggested). times: only at set hours */
  state: 'closed' | 'part' | 'times'; hold?: boolean; label?: string;
  reason: string; openNow?: string;
  /** days (YYYY-MM-DD) the page gives. Past `until`, the place stays held and says to check */
  from?: string; until?: string;
  /** the same months every year, MM-DD to MM-DD */
  yearly?: [string, string];
  times?: { dates: [string, string]; days?: number[]; hours: [number, number] }[]; tz?: string;
  page: string; checked: string;
}
export interface ClosedInfo {
  id: string; name: string; state: Closure['state'];
  /** not to be suggested, and no way there is offered */
  hold: boolean;
  /** "Closed for now" */
  label: string;
  reason: string; openNow?: string;
  /** "Until 28 February 2027, by its page." */
  when?: string;
  /** "Last checked 30 December 2026" */
  read: string; page?: string;
}
type Who = Pick<Place, 'id' | 'name' | 'lonlat'> & Partial<Pick<Place, 'aliases' | 'kind' | 'wikidata'>>;

/** After this long without anyone reading its official page, a place says to check first. */
export const STALE_DAYS = 60;
const DAY = 86_400_000;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const plus = (day: string, n: number) => iso(new Date(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10) + n));
/** "30 December 2026" */
export const dayWords = (day: string) => `${+day.slice(8, 10)} ${MONTHS[+day.slice(5, 7) - 1]} ${day.slice(0, 4)}`;
const monthDay = (md: string) => `${+md.slice(3)} ${MONTHS[+md.slice(0, 2) - 1]}`;
export const isStale = (checked: string, at = new Date()) => at.getTime() - new Date(`${checked.slice(0, 10)}T00:00:00`).getTime() > STALE_DAYS * DAY;
export const checkedWords = (checked: string, at = new Date()) => (isStale(checked, at)
  ? `Check it’s open before you go. We last read its page on ${dayWords(checked)}.` : `Last checked ${dayWords(checked)}`);

const data = () => require('../data/closures.json') as { closures: Closure[]; care: { ids: string[]; note: string; page: string; checked: string }[] };
export const closures = (): Closure[] => data().closures;
let byId: Map<string, Closure> | null = null;
let named: { name: string; at: LonLat; c: Closure }[] | null = null;
const cat = () => require('./catalogue') as typeof import('./catalogue');
/** Each closed place's own names and position, for a place reached another way (a post, a link, a search result, an old pin). */
function names() {
  if (named) return named;
  const cur = require('./curation') as typeof import('./curation');
  const out: { name: string; at: LonLat; c: Closure }[] = [];
  for (const c of closures()) for (const id of c.ids) {
    const e = cat().catalogueEntryFor({ id }), k = e ? null : cur.curatedDestinations().find((x) => `curated:${x.id}` === id);
    const at = e?.lonlat ?? (k ? ((k.curation?.lonlat ?? k.near) as LonLat) : null);
    if (at) for (const n of [e?.name ?? k?.title, c.ids.length === 1 || c.state !== 'times' ? c.name : null]) if (n) out.push({ name: normName(n), at, c });
  }
  return (named = out);
}

function entryFor(p: Who): Closure | null {
  byId ??= new Map(closures().flatMap((c) => c.ids.map((id) => [id, c] as const)));
  for (const id of idsOf(p)) { const c = byId.get(id); if (c) return c; }
  if (!p.lonlat || !Number.isFinite(p.lonlat[0]) || !Number.isFinite(p.lonlat[1])) return null;
  const n = normName(p.name);
  const same = n && names().find((x) => x.name === n && haversine(x.at, p.lonlat) < 8000);
  if (same) return same.c;
  return closures().find((c) => {
    if (!c.box || (c.open && new RegExp(c.open, 'i').test(p.name ?? ''))) return false;
    const [w, s, e, no] = c.box, [x, y] = p.lonlat;
    return x >= w && x <= e && y >= s && y <= no;
  }) ?? null;
}

/** The time on the clock where the place is. */
function thereNow(at: Date, tz?: string): Date {
  if (!tz) return at;
  try {
    const f: Record<string, string> = {};
    for (const x of new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(at)) f[x.type] = x.value;
    const d = new Date(+f.year, +f.month - 1, +f.day, +f.hour, +f.minute);
    return Number.isNaN(d.getTime()) ? at : d;
  } catch { return at; }
}
const clock = (h: number) => { const x = ((h % 24) + 24) % 24, m = Math.round((x % 1) * 60), n = Math.floor(x); return n === 0 && !m ? 'midnight' : `${n % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${n < 12 ? 'am' : 'pm'}`; };
/** Shut now or within a few hours: when from and to. Otherwise null: a night closure is no reason to mention it at breakfast. */
function hoursNow(c: Closure, at: Date): { start: number; end: number; away: number } | null {
  const now = thereNow(at, c.tz), h = now.getHours() + now.getMinutes() / 60;
  for (const back of [0, 1]) { // last night's closure runs into this morning
    const day = plus(iso(now), -back), week = new Date(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)).getDay();
    for (const t of c.times ?? []) {
      if (day < t.dates[0] || day > t.dates[1] || (t.days && !t.days.includes(week))) continue;
      const [a, b] = t.hours, end = b <= a ? b + 24 : b, x = h + back * 24;
      if (x < end && x >= a - 4) return { start: a, end, away: Math.max(0, a - x) };
    }
  }
  return null;
}

/** What to say about this place being closed, or null when there's nothing to say today. */
export function closureFor(p: Who, at = new Date()): ClosedInfo | null {
  const c = entryFor(p);
  if (!c) return outOfSeason(p, at);
  const base = { id: c.id, name: c.name, state: c.state, reason: c.reason, ...(c.openNow ? { openNow: c.openNow } : {}), read: checkedWords(c.checked, at), page: c.page };
  if (c.state === 'times') {
    const t = hoursNow(c, at);
    return t && { ...base, hold: t.away < 2, label: t.away ? `Closes at ${clock(t.start)}` : `Closed until ${clock(t.end)}`, when: `This time: ${clock(t.start)} to ${clock(t.end)}.` };
  }
  const today = iso(at), md = today.slice(5);
  if (c.yearly) {
    const [f, u] = c.yearly;
    if (!(f <= u ? md >= f && md <= u : md >= f || md <= u)) return null;
    return { ...base, hold: c.state === 'closed' || !!c.hold, label: c.label ?? (c.state === 'part' ? 'Partly closed' : 'Closed for the season'), when: `${monthDay(f)} to ${monthDay(u)}, every year.` };
  }
  if (c.from && today < plus(c.from, -14)) return null;
  const soon = !!c.from && today < c.from, over = !!c.until && today > c.until;
  return {
    ...base, hold: !soon && (c.state === 'closed' || !!c.hold),
    label: over ? 'It may be open again' : soon ? `${c.state === 'part' ? 'Partly closes' : 'Closes'} on ${monthDay(c.from!.slice(5))}` : c.label ?? (c.state === 'part' ? 'Partly closed' : 'Closed for now'),
    ...(c.until ? { when: over ? `The notice ran to ${dayWords(c.until)}. We haven’t read since whether it opened, so check first.` : `Until ${dayWords(c.until)}, by its page.` } : {}),
  };
}

/** Somewhere that opens for part of each year (its `open` months, from its own page), outside them. */
function outOfSeason(p: Who, at: Date): ClosedInfo | null {
  const e = cat().catalogueEntryFor(p), o = e?.evidence?.pick?.open;
  if (!e || !o || cat().inSeason(e, at)) return null;
  const k = e.evidence.pick!;
  return { id: `season:${e.id}`, name: e.name ?? 'This place', state: 'closed', hold: true, label: 'Closed for the season', reason: 'It’s closed or can’t be reached at this time of year.',
    when: `Usually open ${monthDay(o.from)} to ${monthDay(o.to)}. The dates move with the weather.`, read: checkedWords(k.at, at), ...(k.page ? { page: k.page } : {}) };
}

/** Not somewhere to send anyone now. Every list that suggests places goes through this (services/recommend.ts). */
export const isShut = (p: Who, at = new Date()): boolean => !!closureFor(p, at)?.hold;

/** Open, with something to take care about by its page (worn tracks after rain). */
export const careFor = (p: Who): string | null => { const ids = idsOf(p); return data().care.find((c) => c.ids.some((x) => ids.includes(x)))?.note ?? null; };

/** In one line, for lists and for reading aloud. */
export const closedLine = (c: ClosedInfo): string => [`${c.label}.`, c.reason, c.when, c.openNow].filter(Boolean).join(' ');

/** Pages whose day-to-day alerts we can't read: they load separately from the page itself. */
const ALERTS_APART = /nationalparks\.nsw\.gov\.au|doc\.govt\.nz|nasjonaleturistveger\.no/;
const SA_PARK = /(National|Conservation|Recreation|Regional) (Park|Reserve)\b/;
const SA_ALERTS = 'https://www.parks.sa.gov.au/know-before-you-go/closures-and-alerts';

/** When its official page was last read, and what can close it at short notice. Nothing here says a place is open today. */
export function openCheck(p: Who, at = new Date()): { text: string; page?: string }[] {
  const e = cat().catalogueSameAs(p as any), k = e?.evidence?.pick, out: { text: string; page?: string }[] = [];
  if (k?.page) out.push({ text: `${checkedWords(k.at, at)}${isStale(k.at, at) ? '' : ALERTS_APART.test(k.page) ? '. Its alerts change daily, so look at its page before you go.' : ' on its official page.'}`, page: k.page });
  const m = at.getMonth() + 1, [x, y] = p.lonlat ?? [0, 0];
  const sa = x > 129 && x < 141.01 && y < -26 && y > -38.2 && ((k?.page ?? '').includes('parks.sa.gov.au') || (p.kind === 'reserve' && SA_PARK.test(p.name ?? '')));
  if (sa && (m >= 11 || m <= 4)) out.push({ text: 'It’s fire season. South Australia’s parks close on catastrophic fire danger days, and can close on extreme ones. Check today’s rating before you go.', page: k?.page?.includes('parks.sa') ? k.page : SA_ALERTS });
  else if ((k?.page ?? '').includes('nationalparks.nsw.gov.au') && (m >= 10 || m <= 3)) out.push({ text: 'It’s fire season. Parks can close for fire danger or bad weather at short notice.', page: k!.page! });
  return out;
}

/** Test helper: the list was changed. */
export function __resetClosures() { byId = null; named = null; }
