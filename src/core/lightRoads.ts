import { LonLat, simplify } from './geo';
import type { RoadRow } from './roadText';

/**
 * A person's roads as a quick sketch: the same roads, with fewer points and without the second half of a divided road, small
 * enough to be read and drawn the moment the app opens, while the full set is still being put together.
 */
export interface LightRoads { /** whose */ user: string; /** how many pieces it was made from */ n: number; /** the lines, oldest roads first: [older, the last month, the last few days] */ lines: [string, string, string] }

const NEAR_M = 25;
const near = (p: LonLat) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`; // about a hundred metres

export function sketch(user: string) {
  const out: [string[], string[], string[]] = [[], [], []], had = new Set<string>();
  let n = 0, line: LonLat[] = [], way = 0, age: 0 | 1 | 2 = 0;
  const close = () => {
    if (line.length < 2) return;
    const a = near(line[0]), b = near(line[line.length - 1]), key = `${age}|${a < b ? `${a}|${b}` : `${b}|${a}`}`;
    if (!had.has(key)) { had.add(key); out[age].push(`[${simplify(line, NEAR_M).map((p) => `[${+p[0].toFixed(5)},${+p[1].toFixed(5)}]`).join(',')}]`); }
    line = [];
  };
  return {
    add(rows: readonly RoadRow[], ageOf: (r: RoadRow) => 0 | 1 | 2) {
      for (const r of rows) {
        n++;
        const g = ageOf(r), a: LonLat = [r.lon1, r.lat1], b: LonLat = [r.lon2, r.lat2], end = line[line.length - 1], at = (p: LonLat) => !!end && Math.abs(end[0] - p[0]) < 2e-6 && Math.abs(end[1] - p[1]) < 2e-6;
        if (r.way_id === way && g === age && (at(a) || at(b))) { line.push(at(a) ? b : a); continue; }
        close();
        way = r.way_id; age = g; line = [a, b];
      }
    },
    done(): LightRoads { close(); return { user, n, lines: out.map((l) => l.join(',')) as LightRoads['lines'] }; },
  };
}

/** The sketch as map data, in the person's colour as it is now. Three things to draw, however many roads there are. */
export const sketchText = (k: LightRoads, color: string): string =>
  `{"type":"FeatureCollection","features":[${k.lines.flatMap((l, hot) => (l ? [`{"type":"Feature","properties":${JSON.stringify({ color, slot: 0, user: k.user, ...(hot ? { hot } : {}) })},"geometry":{"type":"MultiLineString","coordinates":[${l}]}}`] : [])).join(',')}]}`;
