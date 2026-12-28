import { useEffect, useState } from 'react';
import { useApp } from '../state/store';
import { exploredLayer, NO_ROADS, walksLayer } from '../services/roadLayer';

/**
 * Explored roads as map data (GeoJSON text), coloured per person. Text, not objects: the map needs
 * text, and turning years of roads into it on every redraw is what made the app stop answering.
 */
export function useExploredGeoJSON(): string {
  const mode = useApp((s) => s.viewMode);
  const me = useApp((s) => s.me);
  const members = useApp((s) => s.members);
  const version = useApp((s) => s.dataVersion);
  const [data, setData] = useState(NO_ROADS);
  useEffect(() => {
    let live = true;
    exploredLayer(mode, me, members, version).then((d) => { if (live) setData(d); }, () => {});
    return () => { live = false; };
  }, [mode, me.id, me.color, members, version]);
  return data;
}

/** Your recorded walks as dashed lines (only you see them; never shared with family). */
export function useWalksGeoJSON(): string {
  const meId = useApp((s) => s.me.id);
  const show = useApp((s) => s.showWalks);
  const version = useApp((s) => s.dataVersion);
  const [data, setData] = useState(NO_ROADS);
  useEffect(() => {
    let live = true;
    if (!show) { setData(NO_ROADS); return; }
    walksLayer(meId).then((d) => { if (live) setData(d); }, () => {});
    return () => { live = false; };
  }, [meId, show, version]);
  return data;
}
