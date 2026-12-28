/**
 * Explored roads as map data (GeoJSON), written straight to text a page of rows at a time.
 * Years of driving is about 10 MB of it: made in one go, or again on every redraw, it stops the
 * whole app from answering. Rows must arrive ordered by way and position along it.
 */
export interface RoadRow { user_id: string; way_id: number; seq: number; piece_id: string; lon1: number; lat1: number; lon2: number; lat2: number }
export interface RoadStyle { color: string; slot: number; user: string }

const at = (lon: number, lat: number) => `[${Math.round(lon * 1e6) / 1e6},${Math.round(lat * 1e6) / 1e6}]`;

export function roadText() {
  const parts: string[] = [];
  // the line being drawn, per person or colour: pieces that touch are joined into one line
  const open = new Map<string, { way: number; end: string; pts: string[]; style: RoadStyle }>();
  const close = (l: { pts: string[]; style: RoadStyle }) => {
    parts.push(`{"type":"Feature","properties":${JSON.stringify(l.style)},"geometry":{"type":"LineString","coordinates":[${l.pts.join(',')}]}}`);
  };
  return {
    add(rows: RoadRow[], styleOf: (r: RoadRow) => RoadStyle | null) {
      for (const r of rows) {
        const style = styleOf(r);
        if (!style) continue;
        const key = `${style.user}|${style.color}`;
        const a = at(r.lon1, r.lat1), b = at(r.lon2, r.lat2);
        const cur = open.get(key);
        if (cur && cur.way === r.way_id && (cur.end === a || cur.end === b)) {
          const next = cur.end === a ? b : a;
          cur.pts.push(next); cur.end = next;
          continue;
        }
        if (cur) close(cur);
        open.set(key, { way: r.way_id, end: b, pts: [a, b], style });
      }
    },
    done(): string {
      open.forEach(close); open.clear();
      return `{"type":"FeatureCollection","features":[${parts.join(',')}]}`;
    },
  };
}
