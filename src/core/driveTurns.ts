import type { Steps } from './bySteps';
import { LonLat, bearing, haversine, projectToSegment } from './geo';
import { nearIndex } from './nearIndex';
import type { DriveTurn } from './sharedDrive';

/** A short stretch of a road on the map that the trip was found to go along. */
export interface RoadBit { a: LonLat; b: LonLat; name: string | null; unsealed: boolean; /** which road of the map */ way?: number }
const EVERY = 15, NEAR = 30, BEND = 40, SHARP = 115;
const apart = (a: number, b: number) => ((b - a + 540) % 360) - 180;

/**
 * The turns of a drive, by the names of its roads: where one named road is left for another and the way really bends. A bend in a road isn't a
 * turn, and where the map has no name nothing is said. And how much of it is dirt, when the map knows nearly all of it.
 */
export function* turnsSteps(parts: LonLat[][], bits: RoadBit[]): Steps<{ turns: DriveTurn[]; dirt: number | null; /** the road most of it is on */ most: string | null }> {
  const long = new Map<string, number>(), by = nearIndex<RoadBit>(150), turns: DriveTurn[] = [];
  let n = 0, all = 0, known = 0, dirt = 0, from = 0;
  for (const r of bits) { if (++n % 200 === 0) yield; for (let k = 0, m = Math.max(1, Math.ceil(haversine(r.a, r.b) / 100)); k <= m; k++) by.add([r.a[0] + ((r.b[0] - r.a[0]) * k) / m, r.a[1] + ((r.b[1] - r.a[1]) * k) / m], r); }
  for (const line of parts) {
    const at: { p: LonLat; m: number; name: string | null; on: boolean }[] = [];
    let m = 0;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i], len = haversine(a, b), way = bearing(a, b);
      for (let s = at.length * EVERY - m; s < len; s += EVERY) {
        if (++n % 60 === 0) yield;
        const p: LonLat = [a[0] + ((b[0] - a[0]) * s) / len, a[1] + ((b[1] - a[1]) * s) / len];
        let best: RoadBit | null = null, d = NEAR;
        for (const r of by.about(p)) { const off = Math.abs(apart(way, bearing(r.a, r.b))); if (Math.min(off, 180 - off) > 35) continue; const x = projectToSegment(p, r.a, r.b).dist; if (x < d) { d = x; best = r; } }
        all++; if (best) { known++; if (best.unsealed) dirt++; if (best.name) long.set(best.name, (long.get(best.name) ?? 0) + 1); }
        at.push({ p, m: m + s, name: best?.name ?? null, on: !!best });
      }
      m += len;
    }
    // stretches of one name, those too short to be sure of left out
    const runs: { name: string | null; i: number; j: number }[] = [];
    for (let i = 0, j = 0; i < at.length; i = j) { while (j < at.length && at[j].name === at[i].name && at[j].on === at[i].on) j++; if (!at[i].on || (j - i) * EVERY < 60) continue; const last = runs[runs.length - 1]; if (last && last.name === at[i].name) last.j = j - 1; else runs.push({ name: at[i].name, i, j: j - 1 }); }
    if (runs[0]?.name && at[runs[0].i].m < 300 && !turns.length && !from) turns.push({ at: 0, turn: 'start', road: runs[0].name });
    for (let k = 1; k < runs.length; k++) {
      const a = runs[k - 1], b = runs[k];
      if (!b.name || b.name === a.name || at[b.i].m - at[a.j].m > 100) continue;
      const on = Math.max(a.i, a.j - 1), off = Math.min(b.j, b.i + 1), turned = apart(bearing(at[Math.max(a.i, on - 3)].p, at[on].p), bearing(at[off].p, at[Math.min(b.j, off + 3)].p)), far = Math.abs(turned);
      if (far >= BEND && far < 165) turns.push({ at: from + (at[a.j].m + at[b.i].m) / 2, turn: turned < 0 ? (far > SHARP ? 'sharp-left' : 'left') : far > SHARP ? 'sharp-right' : 'right', road: b.name });
    }
    from += m;
  }
  return { turns, dirt: all && known / all >= 0.85 ? Math.round((100 * dirt) / known) : null, most: [...long].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null };
}
