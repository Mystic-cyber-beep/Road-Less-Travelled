import { useEffect, useState } from 'react';
import { mergeToLines } from '../core/explore';
import { ViewMode, useApp } from '../state/store';
import { exploredFor, rowToPiece } from '../services/stats';
import { dominantPurpose, piecePurposes, purposeColor, PurposeKey } from '../core/purpose';
import { piecePurposeRows } from '../services/journal';

export type FC = GeoJSON.FeatureCollection<GeoJSON.LineString, { color: string; slot: number; user: string }>;
const EMPTY: FC = { type: 'FeatureCollection', features: [] };

/** Users whose roads are visible in a view mode. */
export function usersForView(mode: ViewMode, meId: string, members: { userId: string; sharing: boolean }[]): string[] {
  switch (mode.kind) {
    case 'me': case 'purpose': return [meId];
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
      if (mode.kind === 'purpose') {
        // your roads, each in the colour of the most adventurous trip that drove it
        const pp = piecePurposes(await piecePurposeRows(me.id));
        const groups = new Map<PurposeKey, typeof rows>();
        for (const r of rows) {
          const k = dominantPurpose(pp.get(r.piece_id));
          if (!mode.show.includes(k)) continue;
          let l = groups.get(k);
          if (!l) groups.set(k, (l = []));
          l.push(r);
        }
        const features: FC['features'] = [];
        for (const [k, l] of groups) {
          for (const line of mergeToLines(l.map(rowToPiece))) {
            features.push({ type: 'Feature', properties: { color: purposeColor(k), slot: 0, user: me.id }, geometry: { type: 'LineString', coordinates: line } });
          }
        }
        if (!cancelled) setFc({ type: 'FeatureCollection', features });
        return;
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

/** Your recorded walks as dashed lines (only you see them; never shared with family). */
export function useWalksGeoJSON(): GeoJSON.FeatureCollection {
  const me = useApp((s) => s.me);
  const show = useApp((s) => s.showWalks);
  const version = useApp((s) => s.dataVersion);
  const [fc, setFc] = useState<GeoJSON.FeatureCollection>(EMPTY);
  useEffect(() => {
    let cancelled = false;
    if (!show) { setFc(EMPTY); return; }
    (async () => {
      const db = await require('../data/db').getDb();
      const rows: { route: string | null }[] = await db.getAllAsync("SELECT route FROM journeys WHERE user_id = ? AND activity = 'walk' AND status = 'complete'", me.id);
      const { decodePolyline } = require('../core/geo');
      const features: GeoJSON.Feature[] = [];
      for (const r of rows) {
        for (const enc of (r.route ? JSON.parse(r.route) : []) as string[]) {
          const coordinates = decodePolyline(enc);
          if (coordinates.length >= 2) features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } });
        }
      }
      if (!cancelled) setFc({ type: 'FeatureCollection', features });
    })().catch(() => {});
    return () => { cancelled = true; };
  }, [me.id, show, version]);
  return fc;
}
