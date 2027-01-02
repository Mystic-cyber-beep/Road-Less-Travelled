/**
 * Finding a place by a name that isn't typed quite right: accents, apostrophes, British and American
 * spellings, missing spaces, swapped or missing letters, and words spelt the way they sound.
 *
 * It only ever suggests. A match is either sure (what was typed is the name, starts it, or is words of
 * it) or `close` (a similar name), and a close one must be shown as such for the person to choose.
 * Works on the phone, over names already in the app; nothing here talks to a server.
 */
import { Steps, straight } from './bySteps';

const SPECIAL: Record<string, string> = { đ: 'd', ł: 'l', ø: 'o', ß: 'ss', æ: 'ae', œ: 'oe', ı: 'i', þ: 'th', ð: 'd', ħ: 'h' };

/** A name as people type it: "Šibenik" and "sibenik", "Victor Harbour" and "victor harbor", "Mt. Lofty" and "mount lofty" are one. */
export function foldName(name: string | null | undefined): string {
  let s = (name ?? '').toLowerCase();
  // most names are plain letters already: asking the phone to take them apart is slow, and there are thousands
  if (/[^\x00-\x7f]/.test(s)) s = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[đłøßæœıþðħ]/g, (c) => SPECIAL[c]);
  return s
    .replace(/['’‘`´ʻʼʾʿ]/g, '')
    .replace(/&/g, ' and ')
    // letters of other alphabets are kept; punctuation and symbols become spaces
    .replace(/[^a-z0-9\u0370-\u1fff\u2c00-\ud7ff\uf900-\uffef]+/g, ' ')
    .replace(/\bharbour/g, 'harbor')
    .replace(/\bcentre\b/g, 'center')
    .replace(/\bmt\b/g, 'mount')
    .replace(/^pt (?=[a-z])/, 'port ')
    .replace(/\bst (?=[a-z])/g, 'saint ')
    .trim()
    .replace(/^the (?=.)/, '');
}

/** How a word sounds, roughly, in Latin letters: Marrakesh and Marrakech, Hahndorph and Handorf come out the same. */
export function soundOf(word: string): string {
  const s = word
    .replace(/ph/g, 'f').replace(/sch|tch|ch|sh/g, 'x').replace(/ck|qu|q/g, 'k').replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k')
    .replace(/z/g, 's').replace(/y/g, 'i').replace(/w/g, 'v').replace(/(.)h/g, '$1');
  return (s[0] ?? '') + s.slice(1).replace(/[aeiou]/g, '').replace(/(.)\1+/g, '$1');
}

/** Letters to change, add, drop or swap with a neighbour to turn one word into the other; more than `max` is `max + 1`. */
export function editsBetween(a: string, b: string, max: number): number {
  const n = a.length, m = b.length;
  if (Math.abs(n - m) > max) return max + 1;
  if (a === b) return 0;
  let before: number[] = [], prev: number[] = [], row: number[] = [];
  for (let j = 0; j <= m; j++) prev[j] = j;
  for (let i = 1; i <= n; i++) {
    row = [i];
    let least = i;
    for (let j = 1; j <= m; j++) {
      const same = a[i - 1] === b[j - 1];
      let v = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, before[j - 2] + 1);
      row[j] = v;
      if (v < least) least = v;
    }
    if (least > max) return max + 1;
    before = prev; prev = row;
  }
  return Math.min(prev[m], max + 1);
}

/** How many letters may be wrong: none in a very short word, where any other word is one letter away. */
const allowed = (len: number) => (len < 4 ? 0 : len < 8 ? 1 : 2);

/** Which letters a word has, as bits: words that differ in too many can be passed over without comparing them. */
function lettersOf(w: string): number {
  let bits = 0;
  for (let i = 0; i < w.length; i++) { const c = w.charCodeAt(i) - 97; if (c >= 0 && c < 26) bits |= 1 << c; }
  return bits;
}
function bitCount(x: number): number { let n = 0; for (let v = x >>> 0; v; v &= v - 1) n++; return n; }

const NO = 99, STARTS = 0.25;
/** What it takes to read `typed` as `word`: 0 the same, a quarter when it starts the word, 1 or more for a slip, NO when it's another word. */
function wordCost(typed: string, typedBits: number, typedSound: string, word: string, wordBits: number, wordSound: string): number {
  if (typed === word) return 0;
  if (word.startsWith(typed)) return STARTS;
  const max = allowed(typed.length);
  if (!max) return NO;
  let best = NO;
  // a first letter is rarely wrong, and in a short word another first letter is another word
  if (typed[0] === word[0] || typed.length > 5) {
    const off = typed[0] === word[0] ? 0 : 0.5;
    if (bitCount(typedBits ^ wordBits) <= 2 * max) { const d = editsBetween(typed, word, max); if (d <= max) best = d + off; }
    // still typing: "moriat" is on its way to "morialta"
    if (best === NO && typed.length > 4 && word.length > typed.length + 1 && !off && bitCount(typedBits & ~wordBits) <= max && editsBetween(typed, word.slice(0, typed.length), 1) === 1) best = 1.5;
  }
  if (best > 2 && typed.length > 5 && word.length > 5 && typedSound.length > 2 && typedSound === wordSound && editsBetween(typed, word, 3) <= 3) best = 2;
  return best;
}

export interface PlaceIndex<T> {
  items: { item: T; names: { text: string; tight: string; bits: number; words: number[] }[]; around: Set<string> }[];
  words: { text: string; bits: number; sound: string }[];
}

export const indexPlaces = <T>(...a: Parameters<typeof indexing<T>>): PlaceIndex<T> => straight(indexing(...a));
/** `around`: words that say where it is (region, state, country), so "Giza Egypt" and "Morialta SA" are understood. */
export function* indexing<T>(items: readonly T[], namesOf: (t: T) => (string | null | undefined)[], around?: (t: T) => (string | null | undefined)[]): Steps<PlaceIndex<T>> {
  const ids = new Map<string, number>();
  const words: PlaceIndex<T>['words'] = [];
  const places = new Map<string, Set<string>>(); // most places share their region's words
  const idOf = (w: string) => {
    let i = ids.get(w);
    if (i === undefined) { i = words.length; ids.set(w, i); words.push({ text: w, bits: lettersOf(w), sound: soundOf(w) }); }
    return i;
  };
  const all: PlaceIndex<T>['items'] = [];
  for (const [i, item] of items.entries()) {
    if (i % 10 === 9) yield;
    const where = (around?.(item) ?? []).filter(Boolean).join(' ');
    let set = places.get(where);
    if (!set) places.set(where, (set = new Set(foldName(where).split(' ').filter(Boolean))));
    const names = namesOf(item).map(foldName).filter(Boolean).map((text) => {
      const tight = text.replace(/ /g, '');
      return { text, tight, bits: lettersOf(tight), words: text.split(' ').map(idOf) };
    });
    all.push({ item, names, around: set });
  }
  return { words, items: all };
}

/** Exactly the name (accents, spacing and spelling variants aside). */
export const EXACT = 95;
/** What was typed starts the name or is words of it. Below this, and above nothing, is only a similar name. */
export const SURE = 70;
export interface PlaceMatch<T> { item: T; score: number; close: boolean }

const LITTLE = new Set(['the', 'of', 'and', 'in', 'at', 'near', 'to']);

/** Every place the typed words could mean, best first; ties keep the order they were given in. */
export function matchPlaces<T>(index: PlaceIndex<T>, typed: string, limit = 50): PlaceMatch<T>[] {
  const q = foldName(typed);
  if (q.length < 2) return [];
  const tight = q.replace(/ /g, ''), tightBits = lettersOf(tight), tightMax = allowed(tight.length);
  let parts = q.split(' ');
  if (parts.some((w) => !LITTLE.has(w))) parts = parts.filter((w) => !LITTLE.has(w));
  // each typed word against each different word once, however many places share it
  const costs = parts.map((w) => { const b = lettersOf(w), s = soundOf(w); return index.words.map((x) => wordCost(w, b, s, x.text, x.bits, x.sound)); });
  const out: PlaceMatch<T>[] = [];
  for (const it of index.items) {
    let best = 0;
    for (const n of it.names) {
      let score = 0;
      if (n.text === q) score = 100;
      else if (n.tight === tight) score = 98;
      else if (n.text.startsWith(q)) score = 90;
      else if (tight.length > 4 && n.tight.startsWith(tight)) score = 85;
      else {
        let slips = 0, named = 0, placed = 0, ok = true;
        for (let k = 0; k < parts.length; k++) {
          let c = NO;
          for (const id of n.words) if (costs[k][id] < c) c = costs[k][id];
          if (c > STARTS && it.around.has(parts[k])) { placed++; continue; } // says where it is, not what it's called
          // one short word nearly in a long name ("Rome", Rose and Sons Antiques) means nothing
          if (c === NO || (c > STARTS && parts[k].length < 6 && n.words.length > parts.length + 1)) { ok = false; break; }
          named++;
          if (c > STARTS) slips += c;
        }
        if (ok && named) score = slips ? Math.max(5, 62 - 8 * slips - 8 * placed - Math.min(6, Math.max(0, n.words.length - parts.length))) : named === n.words.length ? (placed ? EXACT : 92) : 80; // "Glenelg SA" is Glenelg, said in full
        // spaces left out or in the wrong place as well as a slip: "victorharber"
        if (score < 50 && tightMax && tight[0] === n.tight[0] && bitCount(tightBits ^ n.bits) <= 2 * tightMax) {
          const d = editsBetween(tight, n.tight, tightMax);
          if (d <= tightMax) score = Math.max(score, 60 - 8 * d);
        }
      }
      if (score > best) best = score;
    }
    if (best) out.push({ item: it.item, score: best, close: best < SURE });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Is one of these called what was typed (or does its name start with it, or hold its words)? */
export const called = (typed: string, names: readonly string[]): boolean => matchPlaces(indexPlaces(names, (n) => [n]), typed, 1).some((m) => !m.close);
