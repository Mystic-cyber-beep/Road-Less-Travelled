import { LonLat } from '../core/geo';
import { THEMED_KINDS } from '../core/places';
import { Pin } from '../core/pins';
import { recommendable } from '../core/verification';
import { asPlace, catalogue } from './catalogue';
import { hasKnownPhoto } from './placeGallery';
import { verdictFor } from './recommend';

/**
 * What the map shows zoomed out to a country or the world: a restrained summary of what is
 * actually there, never a scan of the world's map tiles (the start-up freeze). Each catalogue
 * region with its real counts (verified places to go, places with a real photo), and your own
 * pins grouped by area. Tap one to fly there and see its places. Counts are real or not shown.
 */
export interface WorldRegion { id: string; name: string; at: LonLat; bbox: [number, number, number, number]; verified: number; withPhoto: number; total: number }

let regions: WorldRegion[] | null = null;
export function worldRegions(): WorldRegion[] {
  if (regions) return regions;
  const cat = catalogue();
  const by = new Map<string, { xs: number[]; ys: number[]; verified: number; withPhoto: number; total: number }>();
  for (const e of cat.places) {
    const p = asPlace(e);
    if (THEMED_KINDS.includes(p.kind)) continue;
    const r = by.get(e.region) ?? { xs: [], ys: [], verified: 0, withPhoto: 0, total: 0 };
    r.xs.push(p.lonlat[0]); r.ys.push(p.lonlat[1]); r.total++;
    if (recommendable(verdictFor(p))) r.verified++;
    if (hasKnownPhoto(p)) r.withPhoto++;
    by.set(e.region, r);
  }
  regions = cat.regions.flatMap((reg) => {
    const r = by.get(reg.id);
    if (!r?.total) return [];
    const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
    return [{ id: reg.id, name: reg.name, at: [med(r.xs), med(r.ys)] as LonLat, bbox: [Math.min(...r.xs), Math.min(...r.ys), Math.max(...r.xs), Math.max(...r.ys)] as [number, number, number, number], verified: r.verified, withPhoto: r.withPhoto, total: r.total }];
  });
  return regions;
}

/** Your pins, grouped into areas of about 1° (a region, not an address), for the zoomed-out map. */
export function pinAreas(pins: Pin[]): { at: LonLat; count: number; bbox: [number, number, number, number] }[] {
  const cells = new Map<string, Pin[]>();
  for (const p of pins) {
    const k = `${Math.floor(p.place.lonlat[0])}:${Math.floor(p.place.lonlat[1])}`;
    cells.set(k, [...(cells.get(k) ?? []), p]);
  }
  return [...cells.values()].map((ps) => {
    const xs = ps.map((p) => p.place.lonlat[0]), ys = ps.map((p) => p.place.lonlat[1]);
    return { at: [xs.reduce((a, b) => a + b, 0) / xs.length, ys.reduce((a, b) => a + b, 0) / ys.length] as LonLat, count: ps.length, bbox: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as [number, number, number, number] };
  });
}

/** `ours`: with the regions there are places in. Without them it is only what is theirs, and the catalogue isn't gone through. */
export function worldFC(pins: Pin[], ours = true): GeoJSON.FeatureCollection {
  const fs: GeoJSON.Feature[] = (ours ? worldRegions() : []).map((r) => ({
    type: 'Feature', properties: { kind: 'region', id: r.id, label: r.name, n: r.verified, bbox: r.bbox.join(',') },
    geometry: { type: 'Point', coordinates: r.at },
  }));
  for (const a of pinAreas(pins)) fs.push({ type: 'Feature', properties: { kind: 'pins', label: `${a.count} pin${a.count === 1 ? '' : 's'}`, n: a.count, bbox: a.bbox.join(',') }, geometry: { type: 'Point', coordinates: a.at } });
  return { type: 'FeatureCollection', features: fs };
}
