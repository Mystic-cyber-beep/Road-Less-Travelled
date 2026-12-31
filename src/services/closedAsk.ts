import { useSyncExternalStore } from 'react';
import { LonLat } from '../core/geo';
import { Place } from '../core/places';
import { ClosedInfo, closureFor } from './closures';
import { onForget } from '../state/forget';

/** "Take me there" to somewhere that is closed: it says so first (ClosedSheetHost). `go` only when some of it is open. */
export interface ClosedAsk { place: Place; info: ClosedInfo; go?: () => void }
let ask: ClosedAsk | null = null;
const subs = new Set<() => void>();
export const closedAsk = () => ask;
export function askClosed(a: ClosedAsk | null) { ask = a; subs.forEach((f) => f()); }
onForget(() => askClosed(null));
export const useClosedAsk = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, closedAsk, closedAsk);

/**
 * Can we show the way to the part that is open? Only when we have its own checked point: its entrance, or a position
 * read with its official page. A place that only shuts at certain hours is all open until then.
 */
export function wayToOpenPart(place: Place, info: ClosedInfo): boolean {
  if (info.hold) return false;
  const { arrivalFor } = require('./curation') as typeof import('./curation'), { catalogueSameAs } = require('./catalogue') as typeof import('./catalogue');
  return info.state !== 'part' || !!arrivalFor(place) || !!catalogueSameAs(place)?.evidence.pick?.page;
}

/** A place known only by its name and position (a post's tag, a search result, a stop in a plan). */
export function closedByName(name: string | undefined, lonlat: LonLat): { place: Place; info: ClosedInfo } | null {
  if (!name) return null;
  const at = { id: `at:${lonlat.join()}`, name, lonlat }, info = closureFor(at);
  if (!info) return null;
  const { matchCatalogue, asPlace } = require('./catalogue') as typeof import('./catalogue');
  const e = matchCatalogue(name, 3).find((m) => !m.close && Math.abs(m.item.lonlat[0] - lonlat[0]) < 0.08 && Math.abs(m.item.lonlat[1] - lonlat[1]) < 0.08)?.item;
  return { place: e ? asPlace(e) : { kind: 'reserve', source: 'osm', info: {}, ...at }, info };
}
