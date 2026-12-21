import { useEffect, useState } from 'react';
import { mergeToLines } from '../core/explore';
import { ViewMode, useApp } from '../state/store';
import { exploredFor, rowToPiece } from '../services/stats';

export type FC = GeoJSON.FeatureCollection<GeoJSON.LineString, { color: string; slot: number; user: string }>;
const EMPTY: FC = { type: 'FeatureCollection', features: [] };

/** Users whose roads are visible in a view mode. */
export function usersForView(mode: ViewMode, meId: string, members: { userId: string; sharing: boolean }[]): string[] {
  switch (mode.kind) {
    case 'me': return [meId];
    case 'member': return [mode.userId];
    case 'family': {
      const ids = new Set([meId, ...members.filter((m) => m.sharing).map((m) => m.userId)]);
      return [...ids];
    }
    default: return [];
  }
}

/**
 * Explored roads as GeoJSON lines coloured per person. In family view each person gets a
 * "slot" so a road driven by three people shows three thin parallel stripes.
 */
export function useExploredGeoJSON(): FC {
  const mode = useApp((s) => s.viewMode);
  const me = useApp((s) => s.me);
  const members = useApp((s) => s.members);
  const version = useApp((s) => s.dataVersion);
  const [fc, setFc] = useState<FC>(EMPTY);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ids = usersForView(mode, me.id, members);
      if (!ids.length) return setFc(EMPTY);
      const rows = await exploredFor(ids);
      const byUser = new Map<string, typeof rows>();
      for (const r of rows) {
        let l = byUser.get(r.user_id);
        if (!l) byUser.set(r.user_id, (l = []));
        l.push(r);
      }
      const order = ids.filter((id) => byUser.has(id));
      const n = order.length;
      const features: FC['features'] = [];
      order.forEach((uid, i) => {
        const color = uid === me.id ? me.color : members.find((m) => m.userId === uid)?.color ?? '#888888';
        const slot = mode.kind === 'family' && n > 1 ? i - (n - 1) / 2 : 0;
        for (const line of mergeToLines(byUser.get(uid)!.map(rowToPiece))) {
          features.push({ type: 'Feature', properties: { color, slot, user: uid }, geometry: { type: 'LineString', coordinates: line } });
        }
      });
      if (!cancelled) setFc({ type: 'FeatureCollection', features });
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [mode, me.id, me.color, members, version]);

  return fc;
}
