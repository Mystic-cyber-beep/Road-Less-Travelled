import { invitesIn } from '../core/careWords';
import type { LonLat } from '../core/geo';
import type { Place } from '../core/places';

/**
 * One warning about the sea off a whole state, kept once (src/data/seaNote.json) with its page and the day it was read, and put with
 * every salt-water place that brings people to the water. Nothing here, or anywhere, says a place is clear of it.
 */
interface SeaNote {
  note: { says: string; page: string; by: string; at: string } | null;
  /** [w, s, e, n] */ area: number[]; inland: number[][];
  /** id: what it is. Never read by the app */ sea: Record<string, string>; fresh: Record<string, string>;
}
export const seaNotes = (): SeaNote => require('../data/seaNote.json');
const inside = ([x, y]: LonLat, [w, s, e, n]: number[]) => x >= w && x <= e && y >= s && y <= n;
type Who = Pick<Place, 'id' | 'name' | 'lonlat' | 'kind'> & Partial<Pick<Place, 'aliases' | 'also' | 'wikidata'>>;

/** Is its water the sea? Null: in the area, but nobody has sorted it. */
export function saltWater(p: Who): boolean | null {
  const d = seaNotes();
  if (!p.lonlat || !inside(p.lonlat, d.area)) return false;
  const { catalogueSameAs } = require('./catalogue') as typeof import('./catalogue'), { curatedFor } = require('./curation') as typeof import('./curation');
  const e = catalogueSameAs(p), c = curatedFor(p as Place), ids = [p.id, ...(p.aliases ?? []), ...(e ? [e.id, ...(e.aliases ?? [])] : []), ...(c ? [`curated:${c.id}`] : [])];
  if (ids.some((i) => i in d.fresh)) return false;
  if (ids.some((i) => i in d.sea)) return true;
  if (![p.kind, ...(p.also ?? []), e?.kind, ...(c?.kinds ?? [])].includes('beach')) return null;
  return !d.inland.some((b) => inside(p.lonlat, b));
}
/** What to say with any talk of the water there, or null. */
export const seaNoteFor = (p: Who): string | null => { const n = seaNotes().note; return n && saltWater(p) ? n.says : null; };
export const seaNoteForTown = (id: string): string | null => { const d = seaNotes(); return d.note && id in d.sea ? d.note.says : null; };
/** The same as a line of its own on the screens, when the place's kind, name or words bring people to the water. */
export function seaLineFor(p: Who & Partial<Pick<Place, 'info'>>): string | null {
  const n = seaNoteFor(p); if (!n) return null;
  const { catalogueSameAs } = require('./catalogue') as typeof import('./catalogue'), { curatedFor } = require('./curation') as typeof import('./curation');
  const e = catalogueSameAs(p), c = curatedFor(p as Place);
  return p.kind === 'beach' || p.also?.includes('beach') || invitesIn([p.name, p.info?.description, p.info?.access, e?.info.description, e?.info.access, c?.curation.why, c?.curation.access].filter(Boolean).join('. ')) ? n : null;
}
