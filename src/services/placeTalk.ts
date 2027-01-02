import { LonLat, haversine } from '../core/geo';
import { warningsIn } from '../core/careWords';
import { Known, asOf, howWell } from '../core/guideTalk';
import type { MapFacts } from '../core/mapFacts';
import { foldName, indexPlaces, matchPlaces } from '../core/placeMatch';
import { Place as Ours, THEMED_KINDS, placeLabel } from '../core/places';
import { soundsLike } from '../core/soundsLike';
import { catalogue, catalogueSameAs, asPlace } from './catalogue';
import { careFor, closedLine, closureFor, dayWords } from './closures';
import { curatedFor } from './curation';
import { seaNoteFor, seaNoteForTown } from './seaNote';

/** What the app truly knows of a place, gathered for saying aloud (core/guideTalk.ts chooses the sentences). */
/** Everything written down about it, as it stands today. */
export function knownOf(p: Ours, at = new Date()): Known {
  const c = curatedFor(p)?.curation, e = catalogueSameAs(p), k = e?.evidence?.pick, shut = closureFor(p, at), care = careFor(p), own = e?.info.access ?? p.info?.access;
  // one set of words is chosen to be said; a warning in any of the others is still a warning
  const alerts = [c?.access, c?.why, k?.why, e?.info.access, e?.info.description, p.info?.access, p.info?.description].flatMap(warningsIn);
  return { name: placeLabel(p), alerts: [...new Set(alerts)], why: c?.why ?? k?.why ?? e?.info.description ?? p.info?.description, access: c?.access ?? (/\s/.test(own ?? '') ? own : null), walk: c?.walk ?? null, read: k?.at ? dayWords(k.at) : c?.reviewedAt ? dayWords(c.reviewedAt) : null, closed: shut ? closedLine(shut) : null, care: care ? [care] : [], sea: seaNoteFor(p), map: nearOnMap([p.id, ...(p.aliases ?? []), ...(e ? [e.id, ...(e.aliases ?? [])] : [])]) };
}
/** What the map shows near it, kept apart from what was checked (core/mapFacts.ts). On the phone already: nowhere is asked. */
function nearOnMap(ids: string[]): Known['map'] {
  const f = require('../data/mapFacts.json') as MapFacts, id = f.date ? ids.find((i) => f.places[i]) : undefined;
  return id ? { near: f.places[id], date: dayWords(f.date!) } : null;
}
/** The one they mean: near enough to be it, and the one we know the most about. */
export function pickNamed(l: { place: Ours; close: boolean }[], me: LonLat | null, said: string): { place: Ours; close: boolean } | null {
  const how = { well: 2, some: 1, hardly: 0 };
  return [...l].map((x) => ({ x, s: (x.close ? 0 : 4) + how[howWell(knownOf(x.place))] + (foldName(x.place.name) === said ? 3 : 0) - (me ? Math.min(3, haversine(me, x.place.lonlat) / 150_000) : 0) })).sort((p, q) => q.s - p.s)[0]?.x ?? null;
}

/** A town the guide can answer about (src/data/townFacts.json). Never a pick: nothing that suggests places reads that file. */
export interface Town { id: string; name: string; aka?: string[]; lonlat: LonLat; position: string; why: string; access: string; /** the page it was read on */ page: string; also: string[]; /** pages read on another day, with what was read there: said with that day, never the town's */ earlier?: { page: string; at: string; /** each goes on from "As of 30 December 2026, …" */ facts: string[] }[]; at: string }
export const towns = (): Town[] => (require('../data/townFacts.json') as { towns: Town[] }).towns;
const namesOfTown = (t: Town) => [t.name, ...(t.aka ?? [])];
/** The town said, by its whole name or a slip in it. "Port" is no town, and "Goolwa Beach" isn't Goolwa. */
export function townSaid(said: string): { town: Town; close: boolean } | null {
  const n = foldName(said), exact = towns().find((t) => namesOfTown(t).some((x) => foldName(x) === n));
  if (exact) return { town: exact, close: false };
  const near = matchPlaces(indexPlaces(towns(), namesOfTown), said, 1)[0];
  return near?.close ? { town: near.item, close: true } : null;
}
export const knownOfTown = (t: Town): Known => ({ name: t.name, why: t.why, access: [t.access, ...(t.earlier ?? []).flatMap((e) => e.facts.map((f) => asOf(dayWords(e.at), f)))].join(' '), read: dayWords(t.at), sea: seaNoteForTown(t.id) });
/** What is known of a town found another way: the map's own search, or something said before. */
export const townAt = (name: string, at: LonLat): Town | null => { const t = townSaid(name); return t && !t.close && haversine(t.town.lonlat, at) < 8000 ? t.town : null; };

/** "Did you mean Tanunda?": the town, or place read up on, that what was heard sounds like when it is the name of nothing. Only ever asked. */
export function soundsOfPlace(said: string): { name: string; lonlat: LonLat; place?: Ours } | null {
  const all: { name: string; lonlat: LonLat; place?: Ours; names: string[] }[] = [...towns().map((t) => ({ name: t.name, lonlat: t.lonlat, names: namesOfTown(t) })),
    ...catalogue().places.filter((e) => e.name && e.evidence?.pick && !THEMED_KINDS.includes(e.kind)).map((e) => ({ name: e.name!, lonlat: e.lonlat as LonLat, place: asPlace(e), names: [e.name!, e.name!.replace(/ (National|Conservation|Recreation|Regional|Marine) (Park|Reserve)$| (Beach|Lookout|Waterfall|Falls|Reserve|Jetty)$/, '')] }))];
  const hit = soundsLike(said, all, (x) => x.names);
  return hit && { name: hit.name, lonlat: hit.lonlat, ...(hit.place ? { place: hit.place } : {}) };
}
