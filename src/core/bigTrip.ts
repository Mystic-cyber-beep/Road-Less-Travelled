import { dayEstimate, itinerary } from './pins';
import type { Board, BoardDay, BoardEntry, Pin } from './pins';
import { haversine } from './geo';
import type { LonLat } from './geo';
import type { StoryLeg } from './tripStory';
import { dayAt } from './tripTime';

/** Somebody coming on a trip: only a name written on this phone, and their pin's colour. */
export interface Friend { id: string; name: string; color: string }
/** Where they sleep. Days are whole, as midnight UTC, like a board's; `to` is the day they leave. */
export interface Stay { id: string; name: string; lonlat: LonLat | null; from: number | null; to: number | null; note: string | null }
export interface TripExtras { people: Friend[]; /** pin id → whose idea; nobody: yours */ by: Record<string, string>; stays: Stay[] }
export const NOTHING: TripExtras = { people: [], by: {}, stays: [] };
export const MOST_FRIENDS = 8;
/** Yours is the red one (components/PinUp.tsx). The name is always beside the pin too, never only the colour. */
export const FRIEND_COLORS = ['#FFB92E', '#2B6CB0', '#7B4FB5', '#2E9E5B', '#F2F2EC', '#D6458B', '#2FB5C4', '#7A5230'];

/** A name to add, tidied, with a colour nobody has; null when it is empty, there already, or the trip is full. */
export function newFriend(people: Friend[], name: string, id: string): Friend | null {
  const n = name.replace(/\s+/g, ' ').trim().slice(0, 24);
  if (!n || people.length >= MOST_FRIENDS || people.some((p) => p.name.toLowerCase() === n.toLowerCase())) return null;
  return { id, name: n, color: FRIEND_COLORS.find((c) => !people.some((p) => p.color === c)) ?? FRIEND_COLORS[0] };
}
export const friendOf = (x: Pick<TripExtras, 'people' | 'by'>, pinId: string): Friend | null => x.people.find((p) => p.id === x.by[pinId]) ?? null;

export const DAY_MS = 86_400_000;
/** A year: so a long trip has all its days, and a wrong year doesn't make thousands. */
export const MOST_DAYS = 366;
export const daysOf = (b: Pick<Board, 'startsAt' | 'endsAt'>): number | null => (b.startsAt == null ? null : Math.min(MOST_DAYS, Math.max(1, Math.round(((b.endsAt ?? b.startsAt) - b.startsAt) / DAY_MS) + 1)));
export const dayDate = (b: Pick<Board, 'startsAt'>, i: number): number | null => (b.startsAt == null ? null : b.startsAt + i * DAY_MS);
/** A moment as the whole day it is there: midnight UTC of its date in that time zone. */
export const wholeDay = (t: number, tz: string): number => Date.parse(`${dayAt(t, tz)}T00:00:00Z`);

/** Trips as they are wanted: what is on or coming first, then "some day", then the ones that are over, the last first. */
export function tripOrder<R extends { board: Pick<Board, 'startsAt' | 'endsAt'> }>(rows: R[], today: number): R[] {
  const from = (r: R) => r.board.startsAt ?? r.board.endsAt ?? null, end = (r: R) => r.board.endsAt ?? r.board.startsAt ?? null;
  const dated = rows.filter((r) => end(r) != null), next = dated.filter((r) => end(r)! >= today), past = dated.filter((r) => end(r)! < today);
  return [...next.sort((a, b) => from(a)! - from(b)!), ...rows.filter((r) => end(r) == null), ...past.sort((a, b) => from(b)! - from(a)!)];
}
/** Which day of the trip a date ("2027-07-03") is: by its own dates, or without them counting the days something happened on. Null: before it began. */
export function dayNo(board: Pick<Board, 'startsAt'>, days: string[], day: string): number | null {
  if (board.startsAt == null) { const i = [...new Set(days)].sort().indexOf(day); return i < 0 ? null : i + 1; }
  const n = Math.round((Date.parse(`${day}T00:00:00Z`) - board.startsAt) / DAY_MS) + 1;
  return n >= 1 ? n : null;
}

/** The dates to keep for a trip. Those nobody changed are left exactly as they are, one with only a last day too. */
export function datesFor(was: Pick<Board, 'startsAt' | 'endsAt'> | null, from: number | null, to: number | null): { startsAt?: number | null; endsAt?: number | null; someday?: boolean } {
  if (was && (was.startsAt ?? null) === from && (was.endsAt ?? null) === to) return {};
  return { startsAt: from, endsAt: to ?? from, someday: from == null && to == null };
}
/**
 * Where a day of the trip opens. The phone's own page of a day goes by the phone's clock, so only when every journey of it is on that
 * same date here does that page show it; the start of it is given then. Abroad a day can be part of two here: null, and its journeys are listed.
 */
export function samePhoneDay(date: string, startedAt: number[]): number | null {
  const [y, m, d] = date.split('-').map(Number), start = new Date(y, m - 1, d).getTime(), end = new Date(y, m - 1, d + 1).getTime();
  return startedAt.every((t) => t >= start && t < end) ? start : null;
}

export interface TripDay { /** the board's own day, once something has been put on it */ day: BoardDay | null; date: number | null; pins: Pin[]; legs: StoryLeg[]; /** where they arrive to stay that day */ arrive: Stay[]; /** where that night is spent */ night: Stay | null }
export interface TripPlan { days: TripDay[]; /** on no day yet */ pins: Pin[]; legs: StoryLeg[]; stays: Stay[] }
/** The trip by day: as many as its dates say, or as the board has. Each with its places, how they travel, and where they sleep. */
export function tripPlan(board: Pick<Board, 'id' | 'startsAt' | 'endsAt'>, days: BoardDay[], entries: BoardEntry[], pins: Pin[], legs: StoryLeg[], stays: Stay[]): TripPlan {
  const it = itinerary(entries.filter((e) => e.boardId === board.id), days.filter((d) => d.boardId === board.id)), of = (l: BoardEntry[]) => l.flatMap((e) => pins.find((p) => p.id === e.pinId) ?? []);
  const byHand = legs.filter((l) => l.source === 'manual'), onLegs = new Set<string>(), onStays = new Set<string>();
  const list = Array.from({ length: Math.max(daysOf(board) ?? 0, it.days.length) }, (_, i): TripDay => {
    const g = it.days[i], date = dayDate(board, i), last = date != null && i === (daysOf(board) ?? 0) - 1;
    const mine = date == null ? [] : byHand.filter((l) => l.start != null && wholeDay(l.start, l.startTz) === date).sort((a, b) => a.start! - b.start!);
    const arrive = date == null ? [] : stays.filter((s) => s.from === date);
    mine.forEach((l) => onLegs.add(l.id)); arrive.forEach((s) => onStays.add(s.id));
    const night = date == null || last ? null : stays.find((s) => s.from != null && s.from <= date && (s.to == null ? s.from === date : date < s.to)) ?? null;
    return { day: g?.day ?? null, date, pins: g ? of(g.entries) : [], legs: mine, arrive, night };
  });
  return { days: list, pins: of(it.unassigned), legs: byHand.filter((l) => !onLegs.has(l.id)), stays: stays.filter((s) => !onStays.has(s.id)) };
}
export const nights = (s: Pick<Stay, 'from' | 'to'>): number | null => (s.from == null || s.to == null ? null : Math.max(0, Math.round((s.to - s.from) / DAY_MS)));

/** A run of days with nothing on them is one line, so a long trip isn't a long empty page. */
export function foldEmpty(days: TripDay[]): ({ at: number; day: TripDay } | { at: number; to: number })[] {
  const bare = (d: TripDay) => !d.pins.length && !d.legs.length && !d.arrive.length, out: ({ at: number; day: TripDay } | { at: number; to: number })[] = [];
  for (let i = 0; i < days.length; i++) {
    let j = i; while (j < days.length && bare(days[j])) j++;
    if (j - i >= 2) { out.push({ at: i, to: j - 1 }); i = j - 1; } else out.push({ at: i, day: days[i] });
  }
  return out;
}
/** Which days have room to be filled: not the one they arrive on by plane, nor the last when they fly out on it. */
export function freeDays(days: Pick<TripDay, 'legs'>[]): number[] {
  const flies = (d?: Pick<TripDay, 'legs'>) => !!d?.legs.some((l) => l.mode === 'flight'), all = days.map((_, i) => i);
  const free = days.length < 3 ? all : all.filter((i) => !((i === 0 || i === days.length - 1) && flies(days[i])));
  return free.length ? free : all;
}
/** The whole way over land, stop to stop, all days joined: each day from where they slept, through its places, to where they sleep next. */
export function legsOf(days: Pick<TripDay, 'pins' | 'night'>[]): [LonLat, LonLat][] {
  const at: LonLat[] = [];
  const put = (p: LonLat | null | undefined) => { if (p && !(at.length && haversine(at[at.length - 1], p) < 150)) at.push(p); };
  days.forEach((d, i) => { if (d.pins.length && i) put(days[i - 1].night?.lonlat); d.pins.forEach((p) => put(p.place.lonlat)); put(d.night?.lonlat); });
  return at.slice(1).map((p, i) => [at[i], p]);
}
export const roughKm = (pins: Pin[]): number => dayEstimate(pins.map((p) => ({ lonlat: p.place.lonlat, kind: p.place.kind }))).km;

/**
 * What goes to friends when the person sends it: the trip's name, when, and the places by day. Never where they stay, nor a flight,
 * unless they ticked it. `name` gives a place's public name, or null for a spot of one's own, which is never named in it.
 */
export function tripWords(title: string, when: string | null, days: Pick<TripDay, 'pins' | 'arrive' | 'legs'>[], name: (p: Pin) => string | null, more: { stays?: boolean; travel?: boolean } = {}): string {
  const rows = days.flatMap((d, i) => {
    const bits = [...(more.travel ? d.legs.map((l) => l.title).filter(Boolean) : []), ...d.pins.map((p) => name(p) ?? 'a spot of ours'), ...(more.stays ? d.arrive.map((s) => `staying at ${s.name}`) : [])];
    return bits.length ? [`Day ${i + 1}: ${bits.join(', ')}`] : [];
  });
  return [[title, when].filter(Boolean).join(', '), '', ...rows].join('\n');
}
