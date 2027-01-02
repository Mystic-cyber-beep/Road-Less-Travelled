import { LonLat, haversine } from '../core/geo';
import { Known, howWell } from '../core/guideTalk';
import type { MapFacts } from '../core/mapFacts';
import { foldName } from '../core/placeMatch';
import { Place as Ours, placeLabel } from '../core/places';
import { catalogueSameAs } from './catalogue';
import { careFor, closedLine, closureFor, dayWords } from './closures';
import { curatedFor } from './curation';

/** What the app truly knows of a place, gathered for saying aloud (core/guideTalk.ts chooses the sentences). */
/** Everything written down about it, as it stands today. */
export function knownOf(p: Ours, at = new Date()): Known {
  const c = curatedFor(p)?.curation, e = catalogueSameAs(p), k = e?.evidence?.pick, shut = closureFor(p, at), care = careFor(p), own = e?.info.access ?? p.info?.access;
  return { name: placeLabel(p), why: c?.why ?? k?.why ?? e?.info.description ?? p.info?.description, access: c?.access ?? (/\s/.test(own ?? '') ? own : null), walk: c?.walk ?? null, read: k?.at ? dayWords(k.at) : c?.reviewedAt ? dayWords(c.reviewedAt) : null, closed: shut ? closedLine(shut) : null, care: care ? [care] : [], map: nearOnMap([p.id, ...(p.aliases ?? []), ...(e ? [e.id, ...(e.aliases ?? [])] : [])]) };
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
