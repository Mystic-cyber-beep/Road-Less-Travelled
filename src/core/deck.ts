import { LonLat, haversine } from './geo';
import type { PlaceKind } from './places';

/**
 * Which places Discover shows today. Kinds are mixed, no two cards stand at one spot, and what was shown lately waits
 * its turn. It is dealt once a day and kept: opening the page again shows the same cards.
 */
export type Group = 'sea' | 'high' | 'green' | 'falls' | 'old' | 'drive' | 'garden';
export const groupOf = (k: PlaceKind): Group => (k === 'beach' ? 'sea' : k === 'lookout' ? 'high' : k === 'waterfall' ? 'falls' : k === 'heritage' ? 'old' : k === 'scenic' ? 'drive' : k === 'garden' ? 'garden' : 'green');
export interface Card { id: string; group: Group; /** good enough to be first */ top: boolean; min: number; spot: LonLat }
export interface Dealt { /** whole days, the phone's own */ day: number; deck: string[]; more: string[] }

export const DECK = 6, MORE = 4;
const SAME_SPOT = 1500, KEEP = 45, HANDY = 60;
export const dayOf = (now: number) => Math.floor((now - new Date(now).getTimezoneOffset() * 60_000) / 86_400_000);
const hash = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); return (h ^ (h >>> 13)) >>> 0; };

/** `first`: this one has to lead (the sunset). */
export function deal(pool: Card[], past: Dealt[], day: number, first?: string): Dealt {
  const by = new Map(pool.map((c) => [c.id, c])), today = past.find((p) => p.day === day), before = past.filter((p) => p.day < day);
  const last = (id: string, where: (d: Dealt) => string[]) => Math.max(-1e6, ...before.filter((d) => where(d).includes(id)).map((d) => d.day));
  const clear = (c: Card, on: Card[]) => on.every((o) => o.id !== c.id && haversine(o.spot, c.spot) > SAME_SPOT);
  const oldest = (list: Card[], where: (d: Dealt) => string[]) => [...list].sort((a, b) => last(a.id, where) - last(b.id, where) || hash(`${day}${a.id}`) - hash(`${day}${b.id}`));

  // yesterday's postcards wait a day, as long as there is something else; so does anything on the page yesterday, for the places below
  const was = before.filter((d) => d.day === day - 1), wasDeck = new Set(was.flatMap((d) => d.deck)), wasOn = new Set(was.flatMap((d) => [...d.deck, ...d.more]));
  // the postcards are for today: within the hour, when there are enough of them. Further ones are under "Worth the longer drive"
  const handy = pool.filter((c) => c.min <= HANDY), cards = handy.length >= DECK ? handy : pool;
  // the front card: near enough to go now, not one that led lately, and not the same kind as yesterday's
  const near = handy, tops = near.filter((c) => c.top), close = tops.filter((c) => c.min <= 45), good = close.length > 2 ? close : tops, leads = good.length ? good : near.length ? near : pool, ago = by.get(before.reduce((m, d) => (d.day > m.day ? d : m), { day: -1, deck: [], more: [] } as Dealt).deck[0])?.group;
  const led = (d: Dealt) => d.deck.slice(0, 1), inTurn = oldest(leads, led), free = inTurn.filter((c) => !wasDeck.has(c.id));
  // having led, a place waits for half of the others (a week at most) before it leads again, even if that means two of a kind in a row
  const rested = free.filter((c) => day - last(c.id, led) > Math.min(7, Math.floor(leads.length / 2)));
  const kept = (today?.deck ?? []).map((id) => by.get(id)).filter((c): c is Card => !!c);
  const lead = (first && by.get(first)) || kept[0] || rested.find((c) => c.group !== ago) || rested[0] || free[0] || inTurn[0];
  const deck: Card[] = lead ? [lead] : [];
  for (const c of kept) if (deck.length < DECK && clear(c, deck)) deck.push(c);
  fill(deck, DECK, oldest(cards, (d) => d.deck), wasDeck);
  if (!kept.length) apart(deck);
  const more: Card[] = [];
  for (const id of today?.more ?? []) { const c = by.get(id); if (c && more.length < MORE && clear(c, [...deck, ...more])) more.push(c); }
  fill(more, MORE, oldest(pool, (d) => [...d.deck, ...d.more]), wasOn, deck);
  return { day, deck: deck.map((c) => c.id), more: more.map((c) => c.id) };

  /** Same cards, the front one first, with no two alike side by side where that can be helped. */
  function apart(on: Card[]) {
    if (!on.length) return;
    const rest = on.splice(1);
    while (rest.length) {
      const left = (g: Group) => rest.filter((c) => c.group === g).length, ok = rest.filter((c) => c.group !== on[on.length - 1].group), from = ok.length ? ok : rest;
      const next = from.reduce((a, b) => (left(b.group) > left(a.group) ? b : a));
      on.push(next); rest.splice(rest.indexOf(next), 1);
    }
  }
  /** From those whose turn it is, the kind there is least of, and never two of a kind together while there is another. */
  function fill(on: Card[], size: number, turn: Card[], not: Set<string>, also: Card[] = []) {
    while (on.length < size) {
      const all = turn.filter((c) => clear(c, [...on, ...also])), rested = all.filter((c) => !not.has(c.id)), free = rested.length ? rested : all;
      if (!free.length) return;
      const due = free.slice(0, Math.max(size - on.length + 1, Math.ceil(turn.length * 0.45))), count = (g: Group) => on.filter((o) => o.group === g).length, prev = on[on.length - 1]?.group;
      on.push(due.reduce((best, c) => { const s = (x: Card) => count(x.group) * 2 + (x.group === prev ? 3 : 0); return s(c) < s(best) ? c : best; }));
    }
  }
}
export const remember = (past: Dealt[], d: Dealt): Dealt[] => [...past.filter((p) => p.day !== d.day && p.day > d.day - KEEP), d];
