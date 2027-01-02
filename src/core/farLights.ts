import { GOLD } from './litMap';

/**
 * Somebody's roads from so far up that a road is a hair: everywhere they have been gathers into soft pools of gold, like towns seen from a
 * plane at night. Close together they run into each other, and where there are more roads the light is brighter. Worked out once, a page of
 * roads at a time, while the roads themselves are being written down (services/roadLayer.ts); the map only draws it, so moving it costs nothing.
 */
/** Squares a twenty-fifth of a degree across, about four kilometres. A lifetime of roads is a few thousand of them. */
const SQUARE = 25;
const M = 111_320, r4 = (x: number) => Math.round(x * 1e4) / 1e4;
const wideKey = (lon: number, lat: number) => lon * 1000 + lat, AROUND = [-1001, -1000, -999, -1, 1, 999, 1000, 1001];
export function gathering() {
  const all = new Map<number, [m: number, lon: number, lat: number]>();
  return {
    add({ lon1, lat1, lon2, lat2 }: { lon1: number; lat1: number; lon2: number; lat2: number }) {
      const far = Math.abs(lon2 - lon1);
      if (far > 180) return; // across the date line: one piece of road, and no light in the middle of the world
      const m = Math.hypot(far * Math.cos(lat1 * 0.017453), lat2 - lat1) * M, k = Math.round(lon1 * SQUARE) * 10_000 + Math.round(lat1 * SQUARE), had = all.get(k);
      if (had) { had[0] += m; had[1] += lon1 * m; had[2] += lat1 * m; } else all.set(k, [m, lon1 * m, lat1 * m]);
    },
    /**
     * Each square's light stands in the middle of its roads, not of the square, so they never line up like a grid. `m`: metres of road.
     * From the height of a country even a whole town is a speck, so the brightest spot for about a hundred kilometres round has one of its own (`town`).
     */
    done(): string {
      const out: string[] = [], put = (m: number, x: number, y: number, more = '') => { if (m > 0) out.push(`{"type":"Feature","properties":{"m":${Math.round(m)}${more}},"geometry":{"type":"Point","coordinates":[${r4(x / m)},${r4(y / m)}]}}`); };
      const wide = new Map<number, { m: number; best: [number, number, number] }>();
      for (const c of all.values()) {
        if (!c[0]) continue;
        put(c[0], c[1], c[2]);
        const k = wideKey(Math.round(c[1] / c[0]), Math.round(c[2] / c[0])), w = wide.get(k);
        if (!w) wide.set(k, { m: c[0], best: c }); else { w.m += c[0]; if (c[0] > w.best[0]) w.best = c; }
      }
      for (const [k, w] of wide) if (AROUND.every((d) => (wide.get(k + d)?.m ?? 0) <= w.m)) put(w.m, (w.best[1] / w.best[0]) * w.m, (w.best[2] / w.best[0]) * w.m, ',"town":1');
      return `{"type":"FeatureCollection","features":[${out.join(',')}]}`;
    },
  };
}

/** Roads and walks are gathered apart and drawn together. */
export const together = (a: string, b: string): string => { const list = (s: string) => s.slice(s.indexOf('[') + 1, -2), [x, y] = [list(a), list(b)]; return !y ? a : !x ? b : `{"type":"FeatureCollection","features":[${x},${y}]}`; };

const z = (...stops: any[]) => ['interpolate', ['linear'], ['zoom'], ...stops] as any;
/** They are gone by this close, where the roads are plain to see. */
export const POOLS_TO = 9;
const rgba = (hex: string, a: number) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',')},${a})`;
/** The light itself. By day there is none: the daytime map is as it was. */
export const POOLS = {
  'heatmap-weight': ['interpolate', ['linear'], ['get', 'm'], 0, 0.02, 5000, 0.07, 20_000, 0.4, 60_000, 1, 250_000, 2] as any,
  'heatmap-radius': z(1, 10, 4, 17, 6, 25, 8, 34),
  'heatmap-intensity': z(1, 0.025, 2.5, 0.07, 4, 0.14, 5.5, 0.25, 7, 0.42, 8, 0.5),
  'heatmap-opacity': z(6, 0.95, 7.2, 0.6, POOLS_TO - 0.3, 0),
  'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(255,140,40,0)', 0.015, 'rgba(255,150,44,0.10)', 0.06, 'rgba(255,164,48,0.34)', 0.18, rgba(GOLD.glow, 0.58), 0.42, rgba(GOLD.road, 0.8), 0.75, 'rgba(255,217,130,0.92)', 1, rgba(GOLD.middle, 0.96)] as any,
};
/** The brightest spots from the height of a country: a town somebody knows well is bigger than one they passed through. */
export const TOWNS = {
  'circle-color': GOLD.road, 'circle-blur': 1, 'circle-opacity': z(1, 0.9, 3.2, 0.9, 5, 0),
  'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, ['interpolate', ['linear'], ['get', 'm'], 0, 3.5, 100_000, 5, 1_000_000, 10], 4, ['interpolate', ['linear'], ['get', 'm'], 0, 7, 100_000, 9, 1_000_000, 18]] as any,
};
/** The same by day, if roads are gold by day: deeper, and softer, for pale ground. */
export const POOLS_DAY = {
  ...POOLS, 'heatmap-opacity': z(6, 0.85, 7.2, 0.5, POOLS_TO - 0.3, 0),
  'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(255,200,70,0)', 0.02, 'rgba(255,200,70,0.18)', 0.08, 'rgba(255,196,56,0.45)', 0.25, 'rgba(255,192,44,0.74)', 0.55, 'rgba(255,190,38,0.9)', 1, 'rgba(255,216,112,0.97)'] as any,
};
export const TOWNS_DAY = { ...TOWNS, 'circle-color': '#FFC032' };
export const TOWNS_TO = 5;
export const IS_TOWN = ['has', 'town'] as any, NOT_TOWN = ['!', ['has', 'town']] as any;
