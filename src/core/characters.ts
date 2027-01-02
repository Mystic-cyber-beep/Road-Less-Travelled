import { NavView, RouteStep, Turn, turnWords } from './navigation';
import { spokenAway, warnAt } from './navVoice';
import { callWords } from './leftRight';

/**
 * A character: a voice, and a few words of its own (assets/voices/characters.json). Which there are, what they are called and what they say is
 * data. The directions themselves are everybody's: always the same plain words, always first. Pure; switched off (config/characters.ts).
 */
export const MOMENTS = ['setOff', 'wrongTurn', 'quiet', 'arrive'] as const;
export type Moment = (typeof MOMENTS)[number];
export interface Character { id: string; name: string; about: string; /** its made sounds, or null: then its words are said in the phone's own voice */ pack: string | null; /** what becomes of a line with a road name its voice never learnt */ unnamed: Unnamed; words: Record<Moment, string[]> }

// ——— what a character may never say, whoever wrote it

const NEVER: [RegExp, string][] = [
  [/\b(left|right|turn|turning|exit|u-turn|straight|stop|stopping|go back|pull over|overtake|roundabout|lane|merge)\b/i, 'sounds like a direction'],
  [/\b(speed\w*|fast\w*|slow\w*|hurry|quick\w*|limit|hoon\w*|floor it|foot down|gas|accelerat\w*|brak\w*|race|racing|late|catch up|k's|kilomet\w*|km)\b/i, 'speed'],
  [/\b(drink\w*|drunk|beers?|wine|pubs?|booze|boozy|grog|bar|cocktails?|hung ?over|high|stoned|weed|drugs?)\b/i, 'drinking or drugs'],
  [/\b(police|cops?|coppers?|fines?|tickets?|cameras?|radar|demerits?|licen[cs]e)\b/i, 'police'],
  [/\b(body|weight|fat|skinny|belly|bum|bladder|wee|toilet|hair|ugly|old|tired|asleep|sleep\w*|nap|yawn\w*|eyes?|face|hands?)\b/i, 'the driver’s body'],
  [/\b(crash\w*|accident|die|dying|dead|killed?|hospital|idiot|stupid|dumb|moron)\b/i, 'not funny in a car'],
  [/\b(text|phone call|photo|screen|scroll\w*|watch|look at|check)\b/i, 'sends them to the phone'],
];
/** About seven seconds: longer is a speech. */
export const LONGEST = 90;
/** Why a line can't be used, or null. "It's fine" is not a fine. */
export function unfit(line: string): string | null {
  if (!line.trim() || line.length > LONGEST) return 'too long';
  if (/\d/.test(line)) return 'a number sounds like a direction';
  const said = line.replace(/’/g, "'").replace(/\b(it's|that's|i'm|we're|all|is|be) fine\b/gi, '');
  return NEVER.find(([r]) => r.test(said))?.[1] ?? null;
}
/** The file, read. A character with anything missing is left out; a line that may not be said is left out of its character. */
export function readCharacters(file: unknown): Character[] {
  const all = (file as { characters?: unknown[] } | null)?.characters;
  return (Array.isArray(all) ? all : []).flatMap((x): Character[] => {
    const c = x as Partial<Character>;
    if (typeof c?.id !== 'string' || !/^[a-z0-9-]+$/.test(c.id) || typeof c.name !== 'string' || !c.name.trim()) return [];
    const words = Object.fromEntries(MOMENTS.map((m) => { const l = (c.words as Record<string, unknown> | undefined)?.[m]; return [m, [...new Set((Array.isArray(l) ? l : []).filter((s): s is string => typeof s === 'string' && !unfit(s)))]]; })) as Character['words'];
    return [{ id: c.id, name: c.name, about: typeof c.about === 'string' ? c.about : '', pack: typeof c.pack === 'string' ? c.pack : null, unnamed: c.unnamed === 'leave-out' ? 'leave-out' : 'phone', words }];
  });
}

// ——— when it may speak

/** Seconds to say it: about 14 letters a second, and a breath. */
export const secondsFor = (line: string): number => line.length / 14 + 0.6;
/** Kept clear between the end of its words and the next direction; the turn itself is never nearer than this; and nothing reported on the road ahead within. */
const CLEAR_S = 8, TURN_S = 30, AHEAD_M = 2000;
/** Quiet this long, with at least this long to the turn, and not again for a good while. */
const STRETCH_S = 5 * 60, STRETCH_LEFT_S = 90, AGAIN_S = 12 * 60;
const MOST: Record<Moment, number> = { setOff: 1, wrongTurn: 3, quiet: 4, arrive: 1 };
/** Seconds until the next direction is due, and until the turn itself. Sitting at lights is counted as driving: they go green. */
export function roomOn(v: NavView, speed: number | null, walk = false): { word: number; turn: number } {
  if (v.phase !== 'following' || v.gps !== 'good' || speed == null || v.toNext == null || v.ahead.some((n) => n.away < AHEAD_M)) return { word: 0, turn: 0 };
  // the warnings move further out as the car picks up speed, so the nearest of any of them counts
  const going = Math.max(speed, walk ? 1.2 : 17), next = [...(walk ? [] : [warnAt(17).far, warnAt(10).far]), warnAt(walk ? speed : going, walk).near, 0].find((m) => v.toNext! > m) ?? v.toNext;
  return { word: Math.max(0, v.toNext - next) / going, turn: v.toNext / going };
}

export interface Talk { /** everything said this drive, never said again in it */ used: string[]; owed: { what: Moment; at: number } | null; was: NavView['phase'] | null; /** when anybody last spoke, and when that ends */ spokeAt: number; until: number; lines: number; quietAt: number; n: Record<Moment, number> }
export const newTalk = (now: number, again = false): Talk => ({ used: [], owed: again ? null : { what: 'setOff', at: now }, was: null, spokeAt: now, until: now, lines: 0, quietAt: now, n: { setOff: 0, wrongTurn: 0, quiet: 0, arrive: 0 } });
/** A joke about something a minute and a half ago is not one. */
const STALE_S = 90;
/**
 * Once a second or so while directions run: what it says now, or nothing. The plain words come first, are heard to their end, and always have
 * the next ones clear ahead. `quiet`: muted, a question being asked, a screen reader: nothing is said and nothing is used up.
 */
export function talk(t: Talk, c: Character, x: { now: number; view: NavView; speed: number | null; /** the directions' own last line, and how many there have been */ line: string | null; lines: number; short: boolean; walk?: boolean; quiet?: boolean; /** lines heard in the last drives, used last */ recent?: readonly string[] }, pick: (n: number) => number): { talk: Talk; say: string | null } {
  const s: Talk = { ...t, was: x.view.phase }, secs = (ms: number) => ms / 1000, none = () => ({ talk: s, say: null });
  if (x.lines !== t.lines) { s.lines = x.lines; s.spokeAt = x.now; s.until = x.now + secondsFor(x.line ?? '') * 1000 + 1500; }
  if (x.view.phase === 'arrived' && t.was !== 'arrived') s.owed = x.short ? null : { what: 'arrive', at: x.now };
  else if (x.view.phase === 'following' && t.was === 'off') s.owed = { what: 'wrongTurn', at: x.now };
  else if (x.view.phase !== 'arrived' && s.owed?.what === 'arrive') s.owed = null; // it was only a queue, and they drive on
  if (s.owed && secs(x.now - s.owed.at) > STALE_S) s.owed = null;
  if (x.quiet || x.now < s.until) return none();
  const room = roomOn(x.view, x.speed, x.walk), fits = (l: string) => room.word >= secondsFor(l) + CLEAR_S && room.turn >= TURN_S;
  const what: Moment | null = s.owed?.what ?? (!x.walk && secs(x.now - s.spokeAt) >= STRETCH_S && secs(x.now - s.quietAt) >= AGAIN_S - (s.n.quiet ? 0 : AGAIN_S - STRETCH_S) && room.turn >= STRETCH_LEFT_S ? 'quiet' : null);
  if (!what || s.n[what] >= MOST[what]) return none();
  const left = c.words[what].filter((l) => !s.used.includes(l) && (what === 'arrive' || fits(l))), fresh = left.filter((l) => !x.recent?.includes(l)), from = fresh.length ? fresh : left;
  if (!from.length) return none();
  const say = from[Math.min(from.length - 1, Math.max(0, pick(from.length)))];
  return { say, talk: { ...s, used: [...s.used, say], owed: null, spokeAt: x.now, until: x.now + secondsFor(say) * 1000 + 1500, quietAt: what === 'quiet' ? x.now : s.quietAt, n: { ...s.n, [what]: s.n[what] + 1 } } };
}

// ——— lines made once and kept: which sounds make up a line

/** Only the words, so "Turn left onto" and "turn left onto" are one sound. */
export const wordsIn = (s: string): string[] => s.toLowerCase().replace(/’/g, "'").match(/[\p{L}\p{N}'&-]+(?:\.\p{N}+)?/gu) ?? [];
export const keyOf = (s: string): string => wordsIn(s).join(' ');
/** The place's own name is on the screen and in their head; a made voice can't know it. Nothing about the way is lost. */
export const placeless = (line: string): string => (/^You’re at /.test(line) ? 'You’re there' : line.replace(/\b(your stop): [^,]+?(?=, then |\.$|$)/i, '$1'));
/** The sounds that make up the whole line, in order, or null: then the phone's voice says all of it, never half. */
export function cover(line: string, has: (key: string) => boolean): string[] | null {
  const w = wordsIn(line), dead = new Set<number>();
  const from = (i: number): string[] | null => {
    if (i === w.length) return [];
    if (dead.has(i)) return null;
    for (let n = Math.min(w.length - i, 24); n > 0; n--) { const k = w.slice(i, i + n).join(' '); if (!has(k)) continue; const rest = from(i + n); if (rest) return [k, ...rest]; }
    dead.add(i);
    return null;
  };
  return w.length ? from(0) : null;
}

/** A road whose name was never made: the phone's own voice says the whole line, or this voice says it without the name, which is on the screen. */
export type Unnamed = 'phone' | 'leave-out';
/** The whole line in this voice, with as many of its names as were made. */
export function soundsIn(line: string, has: (key: string) => boolean, unnamed: Unnamed = 'phone'): string[] | null {
  const l = placeless(line), all = cover(l, has);
  if (all || unnamed === 'phone') return all;
  let n = 0; const names = l.match(NAME)?.length ?? 0, without = (drop: (i: number) => boolean) => { n = 0; return cover(l.replace(NAME, (x) => (drop(n++) ? '' : x)), has); };
  for (let i = names - 1; i >= 0; i--) { const r = without((k) => k === i); if (r) return r; }
  return names > 1 ? without(() => true) : null;
}
/** " onto Port Road", as far as the comma or the end. */
const NAME = / (?:onto|on) [^,]+?(?=, then |\.?$)/g;

export interface LineSet { id: string; title: string; lines: string[] }
const TURNS: Turn[] = ['start', 'straight', 'slight-left', 'left', 'sharp-left', 'slight-right', 'right', 'sharp-right', 'u-turn', 'merge', 'exit-left', 'exit-right', 'roundabout', 'ferry', 'stop'];
const NAMED = new Set<Turn>(['start', 'straight', 'slight-left', 'left', 'sharp-left', 'slight-right', 'right', 'sharp-right', 'merge', 'exit-left', 'exit-right', 'roundabout', 'ferry']), EXITS = 8, GAP = '~';
const low = (s: string) => s[0].toLowerCase() + s.slice(1);
const plainTurn = (s: Omit<RouteStep, 'at'>) => turnWords({ ...s, at: 0 });
/** Every plain thing said on a drive, in the pieces it is made of. Put together from the app's own words, so a change there changes this. In the units set now. */
export function plainSets(): LineSet[] {
  const away = new Set<string>();
  for (let m = 15; m <= 2000; m += 5) away.add(`In ${spokenAway(m)},`);
  const forms = TURNS.flatMap((turn) => [plainTurn({ turn }), ...(NAMED.has(turn) ? [plainTurn({ turn, road: GAP }).replace(GAP, '').trim()] : []), ...(turn === 'roundabout' ? Array.from({ length: EXITS }, (_, i) => i + 1).flatMap((exit) => [plainTurn({ turn, exit }), plainTurn({ turn, exit, road: GAP }).replace(GAP, '').trim()]) : [])]);
  const then = forms.filter((f) => !f.startsWith('Head off'));
  const pick = (['left', 'right', 'straight'] as const), sets = [['left', 'right'], ['left', 'straight'], ['right', 'straight'], ['left', 'right', 'straight']] as const;
  const game = (c: object) => callWords({ among: [], ...c } as any);
  return [
    { id: 'away', title: 'How far', lines: [...away] },
    { id: 'turns', title: 'What to do', lines: [...forms, 'you arrive.'] },
    { id: 'then', title: 'And what comes straight after', lines: then.map((f) => `then ${low(f)}`) },
    { id: 'words', title: 'Everything else', lines: ['Starting.', 'Carrying on.', 'Follow the line on the map.', 'You’re off the route.', 'Looking for a new way.', 'It’s still on the map.', 'New route.', 'Back on the route.', 'The GPS signal is weak. Follow the road and its signs.', 'GPS is back.',
      'The road map for here isn’t on the phone, so no new route yet. The one you had is still on the map.', 'No reception, so no new route yet. The one you had is still on the map.', 'No new route was found. The one you had is still on the map.', 'You’re there.'] },
    { id: 'game', title: 'The left or right game', lines: [...sets.map((among) => game({ dir: 'choose', among })), ...pick.map((dir) => game({ dir })), ...pick.slice(0, 2).map((dir) => game({ dir, name: GAP }).replace(/ ~.*$/, '')), 'if you like.', 'It’s a dirt road on the map.'] },
  ];
}
/** What is sent to be made, and paid for, is counted with its spaces and stops. */
export const lettersIn = (l: readonly string[]): number => l.reduce((n, s) => n + s.length, 0);
