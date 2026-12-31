import type { ClientTime, DriveMark } from './workClients';
import type { Numbers, ReportPrefs } from './workReport';

/** Who is who among the names somebody typed: "AB", "ab" and " AB " are one person, and a new name for them can be the same person too. Pure. */
export const nameKey = (who: string) => who.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
const tidy = (who: string) => who.trim().replace(/\s+/g, ' ');

const inVisits = (p: ReportPrefs) => (p.clients ?? []).map((c) => c.who);
const inDrives = (p: ReportPrefs) => Object.values(p.trips ?? {}).flatMap((x) => x.drives ?? []).flatMap((d) => d.who ?? []);
/** Everybody this phone knows by name, those with visits first. */
const everybody = (p: ReportPrefs) => [...new Set([...inVisits(p), ...inDrives(p), ...[p.clientNumbers?.of, p.limits, p.travelFor, p.travel].flatMap((x) => Object.keys(x ?? {}))])];
/** The name as it is already written here, when what was typed is only another way to type it. */
export function nameFor(p: ReportPrefs, typed: string): string {
  const who = tidy(typed), all = everybody(p);
  return exact(all, typed) ?? all.find((x) => nameKey(x) === nameKey(who)) ?? who;
}
const exact = (all: string[], typed: string) => [typed.trim(), tidy(typed)].find((x) => all.includes(x));
/** More than one person here is written like this but for capitals or spaces, and it is exactly none of them: only they know which. */
export function whichOf(p: ReportPrefs, typed: string): string[] {
  const all = everybody(p), alike = all.filter((x) => nameKey(x) === nameKey(typed));
  return alike.length > 1 && !exact(all, typed) ? alike : [];
}
/** A visit's name was changed to one nobody here has: it could be the same person with a new name, or somebody else. Only they know. */
export const askWho = (p: ReportPrefs, was: string | undefined, typed: string) => !!was && !!typed.trim() && nameKey(was) !== nameKey(typed) && !everybody(p).some((x) => nameKey(x) === nameKey(typed));

const swap = <V>(o: Record<string, V> | undefined, from: string, to: string): Record<string, V> | undefined => {
  if (!o || !Object.keys(o).includes(from)) return o;
  const m = new Map(Object.entries(o)), v = m.get(from)!; m.delete(from); if (!m.has(to)) m.set(to, v);
  return Object.fromEntries(m);
};
/** One name becomes another everywhere: visits, drives, number, travel and limit. Where both have something, `to` keeps its own. */
export function renamed(p: ReportPrefs, from: string, to: string): ReportPrefs {
  if (from === to) return p;
  const who = (x: string) => (x === from ? to : x), trips = p.trips && Object.fromEntries(Object.entries(p.trips).map(([id, c]) => [id, c.drives ? { ...c, drives: c.drives.map((d) => (d.who?.includes(from) ? { ...d, who: [...new Set(d.who.map(who))] } : d)) } : c]));
  return JSON.parse(JSON.stringify({ ...p, trips, clients: p.clients?.map((c) => ({ ...c, who: who(c.who) })), limits: swap(p.limits, from, to), travelFor: swap(p.travelFor, from, to), travel: swap(p.travel, from, to), clientNumbers: p.clientNumbers && { ...p.clientNumbers, of: swap(p.clientNumbers.of, from, to) } }));
}
/** Names already saved that are the same but for capitals or spaces, and nobody has said yet if they are one person. */
export function twinsIn(p: ReportPrefs): string[][] {
  const by = new Map<string, string[]>();
  for (const x of new Set([...inVisits(p), ...inDrives(p)])) by.set(nameKey(x), [...(by.get(nameKey(x)) ?? []), x]);
  return [...by.values()].filter((all) => all.length > 1 && !(p.apart ?? []).some((said) => all.every((x) => said.includes(x))));
}
/** They are one person: all under the name with the lowest number, the first they were given. */
export function joined(p: ReportPrefs, names: string[]): ReportPrefs {
  const n = (x: string) => p.clientNumbers?.of[x] ?? Infinity, [to, ...rest] = [...names].sort((a, b) => n(a) - n(b));
  return rest.reduce((q, from) => renamed(q, from, to), p);
}
/** Drives in a file that say who was there, for the same drives here that say nobody. What each was for has to agree: anything said since stays. */
export const whoFrom = (mine: DriveMark[] | undefined, file: DriveMark[] | undefined) => mine?.map((d) => {
  const f = d.who?.length ? undefined : file?.find((x) => x.sort === d.sort && x.span[0] === d.span[0] && x.span[1] === d.span[1] && x.who?.length);
  return f ? { ...d, who: f.who } : d;
});
/** Until they say, two spellings count as one person wherever time could be paid twice. */
export function asOne(p: ReportPrefs): (who: string) => string {
  const m = new Map(twinsIn(p).flatMap((all) => all.map((x): [string, string] => [x, all[0]])));
  return (who) => m.get(who) ?? who;
}
/** Every trip is gone: what was typed about them goes too, and hours, client times and what belongs to those people stay. */
export function withoutTrips(p: ReportPrefs, notes: Record<string, string>): ReportPrefs {
  const { trips: _, ...rest } = p, here = new Set([...inVisits(p), ...Object.keys(p.limits ?? {}), ...Object.keys(p.travelFor ?? {}), ...Object.keys(p.travel ?? {})]), jobs = new Set((p.shifts ?? []).map((x) => x.job?.trim()));
  const only = (n: Numbers | undefined, keep: (x: string) => boolean) => n && { ...n, of: Object.fromEntries(Object.entries(n.of).filter(([x]) => keep(x))) };
  return JSON.parse(JSON.stringify({ ...rest, job: p.job && jobs.has(p.job) ? p.job : undefined, notes: Object.keys(notes).length ? notes : undefined, clients: p.clients?.map(({ matched: _m, homeOpen: _h, ...c }): ClientTime => c), clientNumbers: only(p.clientNumbers, (x) => here.has(x)), jobNumbers: only(p.jobNumbers, (x) => jobs.has(x)) }));
}
/** The hours, client times and everybody's names are gone. Trips keep what they were for, without who. */
export function withoutHours(p: ReportPrefs): ReportPrefs {
  const { shifts: _s, clients: _c, limits: _l, travelFor: _f, travel: _t, apart: _a, notes: _n, ...rest } = p, jobs = new Set(Object.values(p.trips ?? {}).map((x) => x.job?.trim()));
  const trips = p.trips && Object.fromEntries(Object.entries(p.trips).map(([id, c]) => [id, c.drives ? { ...c, drives: c.drives.map(({ who: _w, ...d }) => d) } : c]));
  return JSON.parse(JSON.stringify({ ...rest, trips, job: p.job && jobs.has(p.job) ? p.job : undefined, clientNumbers: p.clientNumbers && { ...p.clientNumbers, of: {} }, jobNumbers: p.jobNumbers && { ...p.jobNumbers, of: Object.fromEntries(Object.entries(p.jobNumbers.of).filter(([x]) => jobs.has(x))) } }));
}

/**
 * Numbers from a file. Somebody known here keeps the number they have here. Anybody else gets the file's only when it is
 * surely theirs: this phone's own file, or one from a phone it was set up from, or a number higher than any given here.
 * The rest are given new ones. `id`: which phone gave them.
 */
export function joinNumbers(mine: Numbers | undefined, file: unknown, id: string): Numbers | undefined {
  const obj = (v: any): Record<string, any> => (v && typeof v === 'object' && !Array.isArray(v) ? v : {}), whole = (v: any): v is number => Number.isInteger(v) && v > 0 && v < 100_000;
  const f = obj(file), theirs = (Object.entries(obj(f.of)) as [string, any][]).filter(([w, n]) => w.trim() && w.length <= 40 && whole(n)), text = typeof f.id === 'string' && f.id ? f.id.slice(0, 60) : null, from = Object.fromEntries(Object.entries(obj(f.from)).filter(([, n]) => whole(n)));
  const top = Math.max(0, whole(f.to) ? f.to : 0, ...theirs.map(([, n]) => n)); if (!top) return mine;
  const had = new Map(Object.entries(mine?.of ?? {})), used = new Set(had.values()), last = Math.max(mine?.to ?? 0, 0, ...used), new_ = !last;
  const shared = !text ? 0 : text === mine?.id ? last : Math.max(mine?.from?.[text] ?? 0, mine?.id ? from[mine.id] ?? 0 : 0, ...Object.entries(from).map(([k, n]) => Math.min(n, mine?.from?.[k] ?? 0)));
  for (const [w, n] of theirs) if (!had.has(w) && !used.has(n) && (new_ || n <= shared || n > last)) { had.set(w, n); used.add(n); }
  return { of: Object.fromEntries(had), to: Math.max(last, new_ ? top : 0, ...used), id: mine?.id ?? id, ...(new_ && text ? { from: { ...from, [text]: top } } : mine?.from ? { from: mine.from } : {}) };
}
