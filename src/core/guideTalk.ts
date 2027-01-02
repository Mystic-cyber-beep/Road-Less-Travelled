import { aloud, type Topic } from './ask';
import { type Cares, missing, split, warningsIn } from './careWords';
import { type MapThing, type NearOnMap, mapSays } from './mapFacts';

/**
 * A little travel guide, out loud: what there is to do at one of the app's checked places, in the words that were written down when
 * its page was read. Sentences are only ever chosen here, never made up, so nothing is said that nobody checked. What can change from
 * day to day (gates, closures, fire danger) is said with the day it was read, and sends them to the page.
 */
export interface Known { name: string; /** why go, in a line */ why?: string | null; /** the sentences kept with it */ access?: string | null; walk?: { km?: number; min?: number; grade?: string; note?: string } | null; /** the day it was read, in words */ read?: string | null; /** closed, or partly, today */ closed?: string | null; care?: string[]; /** warnings written down for it anywhere else the app keeps words about it */ alerts?: string[]; /** said with any talk of the water there (services/seaNote.ts) */ sea?: string | null; /** what the map shows near it, which nobody checked */ map?: { near: NearOnMap; /** in words */ date: string } | null }
type Kind = Topic | 'other';
const KINDS: [Kind, RegExp][] = [
  ['fire', /fire (danger|season|ban)|catastrophic/i], ['closed', /\bclosed:|trails? (is|are) closed|track closures|being upgraded|closures\b/i],
  ['hours', /\b(gates?|open(s|ed)?( daily)?|clos(es|ed)|last (entry|tickets?))\b.*(\d|daily|christmas|season|hours?|year)|\b\d{1,2}(:\d\d)? ?(am|pm)\b|24 hours/i],
  ['walk', /\b(walks?|walking|hikes?|trails?|tracks?|path|boardwalk|loop|steps|climb|stairs|\d+ ?k?m return)\b/i], ['play', /\b(playgrounds?|playspace|play area|flying fox)\b/i],
  ['water', /\b(swim|swimming|surf|snorkel\w*|rock pools?|patrolled|paddl\w+|rips?|currents?|depth)\b/i], ['picnic', /\b(barbecues?|picnic|kiosk|café|cafe|restaurant)\b/i],
  ['season', /\b(best (in|after|at|from|on|for)|run best|after rain|winter and spring|sunset|sunrise|whales?)\b/i], ['view', /\b(view|views|lookout|viewing)\b/i],
  ['dogs', /\bdogs?\b/i], ['toilets', /\btoilets?\b/i], ['parking', /\b(parking|car park|park on|parked)\b/i], ['cost', /(^|\b)(free|fee|paid|\$\d|entry|tickets?|charges?)\b/i],
];
/** Said only with the day it was read. */
const CHANGES: Kind[] = ['fire', 'hours', 'closed'];
/** Nothing in it to hear: a gap in a page, said of the page. */
const EMPTY = /^(the|its) page (gives|lists|does|doesn|has no|says nothing)/i;
const sentences = (s: string | null | undefined): string[] => (s ?? '').replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+(?=[A-Z0-9$“‘])/).map((x) => x.trim()).filter((x) => x && !EMPTY.test(x)).map((x) => (/[.!?]$/.test(x) ? x : `${x}.`)).map((x) => (x === 'Free.' ? 'It’s free.' : /^No dogs\.$/.test(x) ? 'No dogs there.' : x));
const kindsOf = (s: string): Kind[] => { const k = KINDS.filter(([, r]) => r.test(s)).map(([x]) => x); return k.length ? k : ['other']; };
/** "national park in Australia": what it is filed under, not what it's like. */
const filed = (s: string | null | undefined) => !s || /^[a-z]/.test(s) || /^\S+( \S+){0,4} (in|of) (South |Western |New |North)?[A-Z]\w+( \w+)?\.?$/.test(s);

function read(k: Known) {
  const w = k.walk, said = /\bkm\b|\bm\b/.test(k.access ?? '') || !w?.km ? null : `There’s a walk of ${w.km} km${w.min ? `, about ${w.min < 90 ? `${w.min} minutes` : `${Math.round(w.min / 30) / 2} hours`}` : ''}${w.grade ? `, ${w.grade}` : ''}${w.note ? `: ${w.note}` : ''}.`;
  const all = [...new Set([...(said ? [said] : []), ...sentences(k.access)])].map((s) => ({ s, k: kindsOf(s) }));
  const order: Kind[] = ['walk', 'water', 'play', 'view', 'season', 'picnic', 'other', 'dogs', 'toilets', 'parking', 'cost'];
  const calm = all.filter((x) => !x.k.some((y) => CHANGES.includes(y)) || (x.k.includes('walk') && !x.k.includes('closed') && !x.k.includes('fire') && !x.k.includes('hours')));
  const rank = (x: { k: Kind[] }) => Math.min(...x.k.map((y) => { const i = order.indexOf(y); return i < 0 ? 99 : i; }));
  return { why: filed(k.why) ? null : k.why!.replace(/([^.!?])$/, '$1.'), all, calm: calm.map((x, i) => ({ ...x, i })).sort((a, b) => rank(a) - rank(b) || a.i - b.i), changes: all.filter((x) => !calm.includes(x)) };
}
/** Every warning we have for it, and what may not be said without one (core/careWords.ts). */
const caresOf = (k: Known): Cares => ({ closed: k.closed && split(k.closed).slice(0, 2).join(' ') /* what is shut and why; what is still open is said the first time */, today: (k.care ?? []).flatMap(sentences), written: [...new Set([...warningsIn(k.why), ...sentences(k.access).flatMap(warningsIn), ...warningsIn(k.walk?.note), ...(k.alerts ?? [])])], sea: k.sea });
/** These words, with the warning that belongs to them after them. */
export const withWarnings = (k: Known, said: string): string => aloud([said, ...missing(said, caresOf(k))].join(' '));
/** The map's own word, after everything checked and never against it. */
function fromMap(k: Known, only?: MapThing[] | 'paths'): string | null {
  const shut = !!k.closed || (k.care ?? []).length > 0 || sentences(k.access).some((s) => kindsOf(s).includes('closed'));
  return k.map ? mapSays(k.map.near, k.map.date, [k.why, k.access, k.walk?.note, k.closed, ...(k.care ?? [])].filter(Boolean).join(' '), shut, only) : null;
}
const ON_MAP: Partial<Record<Topic, MapThing[] | 'paths'>> = { toilets: ['toilets'], play: ['playground'], picnic: ['tables', 'barbecues'], water: ['water'], walk: 'paths' };
/** Read on an earlier day than the rest, and said with that day (knownOfTown). */
export const asOf = (day: string, fact: string) => `As of ${day}, ${fact}`;
const dated = (k: Known, l: string[]) => {
  const older = l.filter((x) => /^As of \d/.test(x)), rest = l.filter((x) => !older.includes(x));
  return l.length ? [...older, rest.length ? `${k.read ? `When we read its page on ${k.read}, it said: ` : ''}${rest.join(' ')}` : '', 'Check its page before you go.'].filter(Boolean).join(' ') : '';
};

/**
 * Two or three sentences, short enough to take in at the wheel: the best of it first, then one warning when there is one. Everything else,
 * any other warning at the front of it, is left for "anything else?", a breath at a time. Null: nothing is known but its name.
 */
export function aboutIt(k: Known): { first: string; more: string[] } | null {
  const { why, calm, changes } = read(k), care = (k.care ?? []).flatMap(sentences), shut = changes.filter((x) => x.k.includes('closed')).map((x) => x.s);
  // today's own word on it before what its page said the day it was read
  const warnings = [...(k.closed ? [k.closed] : []), ...care, ...shut], warn = warnings[0], map = fromMap(k);
  if (!why && !calm.length && !changes.length && !warn) return map ? { first: withWarnings(k, `${k.name}. I haven’t anything checked about it. ${map}`), more: [] } : null;
  const cares = caresOf(k), lead = calm.slice(0, warn ? (why ? 0 : 1) : why ? 1 : 2), told = new Set<string>();
  const safe = (said: string[]): string[] => { const l = [...said, ...missing(said.join(' '), cares)]; l.forEach((x) => told.add(x)); return l; };
  const first = [`${k.name}.`, ...safe([...(why ? [why] : []), ...lead.map((x) => x.s), ...(warn ? [warn] : [])])];
  first.push(...missing(first.join(' '), cares)); first.forEach((x) => told.add(x)); // "Henley Beach" is itself a beach to swim at
  // a warning goes with what it is about, so only those that go with nothing are left to be said by themselves
  const isWarning = (x: string) => warnings.includes(x) || cares.written.includes(x), loose = calm.slice(lead.length).map((x) => x.s).filter((x) => !isWarning(x)), dry: string[] = [], more: string[] = [];
  // what needs the same warning is said together, so it isn't heard more often than it has to be
  const needs = loose.map((x) => missing(x, cares).join()), kinds = [...new Set(needs)], rest = kinds.map((n) => loose.filter((_, i) => needs[i] === n)).flatMap((l) => (l.length % 2 && kinds.length > 1 ? [...l, ''] : l));
  for (let i = 0; i < rest.length; i += 2) more.push(aloud(safe(rest.slice(i, i + 2).filter(Boolean)).join(' ')));
  if (map) more.push(aloud(safe([map]).join(' ')));
  const late = changes.map((x) => x.s).filter((s) => !isWarning(s));
  for (let i = 0; i < late.length; i += 2) more.push(aloud(dated(k, safe(late.slice(i, i + 2)))));
  for (const x of [...warnings, ...cares.written]) if (!told.has(x)) { told.add(x); dry.push(x); }
  const own = dry.filter((x) => warnings.includes(x)), other = dry.filter((x) => !warnings.includes(x)), two = (l: string[]) => l.flatMap((_, i) => (i % 2 ? [] : [l.slice(i, i + 2)]));
  // today's first; then what there is to do; last the ones about nothing already said
  return { first: aloud(first.join(' ')), more: [...two(own).map((l) => aloud(safe(l).join(' '))), ...more, ...two(other).map((l) => aloud(changes.some((c) => l.includes(c.s)) ? dated(k, safe(l)) : safe(l).join(' ')))] };
}
const TOPIC_WORDS: Record<Topic, string> = { walk: 'walks', play: 'a playground', toilets: 'toilets', picnic: 'picnic spots or food', dogs: 'dogs', parking: 'parking', cost: 'what it costs', hours: 'opening hours', season: 'the best time to go', water: 'swimming', view: 'the view', fire: 'fire danger', closed: 'closures' };
/** One thing asked about it. What we don't know is said, never filled in. */
export function aboutTopic(k: Known, topic: Topic): string {
  const { why, all } = read(k), hit = all.filter((x) => x.k.includes(topic)), yes = hit.map((x) => x.s);
  if (!yes.length && why && KINDS.find(([t]) => t === topic)![1].test(why)) yes.push(why);
  if (!yes.length) {
    const on = ON_MAP[topic], map = on ? fromMap(k, on) : null, none = `I don’t have anything about ${TOPIC_WORDS[topic]} at ${k.name}.`, warn = missing(`${map ?? ''} ${TOPIC_WORDS[topic]}`, caresOf(k));
    return aloud([map && topic !== 'water' ? map : none, ...(topic === 'water' && map ? [map] : []), ...warn, ...(map || warn.length ? [] : ['Check its page before you go.'])].join(' '));
  }
  const some = yes.slice(0, 2), l = [...some, ...missing(`${some.join(' ')} ${topic === 'water' || topic === 'walk' ? TOPIC_WORDS[topic] : ''}`, caresOf(k))];
  const turns = hit.some((x) => x.k.some((y) => CHANGES.includes(y)));
  return aloud(turns ? dated(k, l) : l.join(' '));
}
/** How much of an answer there is: for counting what still needs reading up on. */
export function howWell(k: Known): 'well' | 'some' | 'hardly' {
  const { why, all } = read(k), kinds = new Set(all.flatMap((x) => x.k).filter((x) => x !== 'other' && x !== 'fire'));
  return why && kinds.size >= 3 ? 'well' : why || all.length ? 'some' : 'hardly';
}
