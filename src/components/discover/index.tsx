import React, { ReactNode, useEffect, useState } from 'react';
import { LonLat } from '../../core/geo';
import { Pick, discoverPicks, topPick } from '../../services/discoverPicks';
import { useReports } from '../../services/placeReports';
import { useApp } from '../../state/store';
import { CardRack } from './CardRack';

/** The front of Discover: works out what to show, and hands it to the postcards. */
export function DiscoverFront({ origin, more, onAll, unlit }: { origin: LonLat | null; more: () => void; onAll: () => void; /** today's unlit road, when there is one: the steps team's card */ unlit?: ReactNode }) {
  const version = useApp((s) => s.dataVersion), reports = useReports(), [all, setAll] = useState<Pick[]>([]), [bad, setBad] = useState<string[]>([]);
  const at = origin ? `${origin[0].toFixed(3)},${origin[1].toFixed(3)}` : '';
  useEffect(() => {
    let live = true;
    if (!origin) { setAll([]); return; }
    discoverPicks(origin).then((x) => { if (live) setAll(x.all); }).catch(() => {});
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, version, reports.length]);
  // a photo that won't load takes its place off the page: the next good one steps up
  const ok = all.filter((x) => !bad.includes(x.place.id)), top = topPick(ok, Date.now()), rest = ok.filter((x) => x.place.id !== top?.place.id);
  return <CardRack here={origin} top={top} rest={rest} more={more} onAll={onAll} unlit={unlit} onFailed={(id) => setBad((b) => (b.includes(id) ? b : [...b, id]))} />;
}
