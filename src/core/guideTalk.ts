import { aloud, type Topic } from './ask';

/**
 * A little travel guide, out loud: what there is to do at one of the app's checked places, in the words that were written down when
 * its page was read. Sentences are only ever chosen here, never made up, so nothing is said that nobody checked. What can change from
 * day to day (gates, closures, fire danger) is said with the day it was read, and sends them to the page.
 */
export interface Known { name: string; /** why go, in a line */ why?: string | null; /** the sentences kept with it */ access?: string | null; walk?: { km?: number; min?: number; grade?: string; note?: string } | null; /** the day it was read, in words */ read?: string | null; /** closed, or partly, today */ closed?: string | null; care?: string[] }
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
const dated = (k: Known, l: string[]) => (l.length ? `${k.read ? `When we read its page on ${k.read}, it said: ` : ''}${l.join(' ')} Check its page before you go.` : '');

/** What to say first, and what is left for "anything else?", a breath at a time. Null: nothing is known but its name. */
export function aboutIt(k: Known): { first: string; more: string[] } | null {
  const { why, calm, changes } = read(k), warn = k.closed ?? changes.find((x) => x.k.includes('closed'))?.s ?? null;
  if (!why && !calm.length && !changes.length) return null;
  // mud, a track washed away: the gist straight away, the rest of it first thing after
  const [mind, ...minded] = (k.care ?? []).flatMap(sentences);
  const lead = calm.slice(0, warn || mind || !why ? 1 : 2), rest = [...minded, ...calm.slice(lead.length).map((x) => x.s)], more: string[] = [];
  for (let i = 0; i < rest.length; i += 3) more.push(aloud(rest.slice(i, i + 3).join(' ')));
  const late = changes.map((x) => x.s).filter((s) => s !== warn);
  if (late.length) more.push(aloud(dated(k, late)));
  return { first: aloud([`${k.name}.`, why, ...lead.map((x) => x.s), warn, mind].filter(Boolean).join(' ')), more };
}
const TOPIC_WORDS: Record<Topic, string> = { walk: 'walks', play: 'a playground', toilets: 'toilets', picnic: 'picnic spots or food', dogs: 'dogs', parking: 'parking', cost: 'what it costs', hours: 'opening hours', season: 'the best time to go', water: 'swimming', view: 'the view', fire: 'fire danger', closed: 'closures' };
/** One thing asked about it. What we don't know is said, never filled in. */
export function aboutTopic(k: Known, topic: Topic): string {
  const { why, all } = read(k), hit = all.filter((x) => x.k.includes(topic)), yes = hit.map((x) => x.s);
  if (!yes.length && why && KINDS.find(([t]) => t === topic)![1].test(why)) yes.push(why);
  if (!yes.length) return `I don’t have anything about ${TOPIC_WORDS[topic]} at ${k.name}. Check its page before you go.`;
  const turns = hit.some((x) => x.k.some((y) => CHANGES.includes(y)));
  return aloud(turns ? dated(k, yes.slice(0, 3)) : yes.slice(0, 2).join(' '));
}
/** How much of an answer there is: for counting what still needs reading up on. */
export function howWell(k: Known): 'well' | 'some' | 'hardly' {
  const { why, all } = read(k), kinds = new Set(all.flatMap((x) => x.k).filter((x) => x !== 'other' && x !== 'fire'));
  return why && kinds.size >= 3 ? 'well' : why || all.length ? 'some' : 'hardly';
}
