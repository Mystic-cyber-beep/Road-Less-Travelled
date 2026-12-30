import React, { ReactNode, useEffect, useState } from 'react';
import { LonLat } from '../../core/geo';
import { Pick, discoverPicks, topPick } from '../../services/discoverPicks';
import { useReports } from '../../services/placeReports';
import { useApp } from '../../state/store';
import { CardRack } from './CardRack';
import { RoadOut } from './RoadOut';

export type DiscoverLook = 'road' | 'cards';
let shown: DiscoverLook = 'road';
/** Two ways the front of Discover could look, for Kara to choose between: `/discoveries?look=cards` shows the other. */
export function DiscoverFront({ look, origin, more, onAll, unlit }: { look?: DiscoverLook; origin: LonLat | null; more: () => void; onAll: () => void; unlit?: ReactNode }) {
  if (look === 'road' || look === 'cards') shown = look;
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
  const ok = all.filter((x) => !bad.includes(x.place.id)), top = topPick(ok, Date.now()), rest = ok.filter((x) => x.place.id !== top?.place.id), onFailed = (id: string) => setBad((b) => [...b, id]);
  return shown === 'cards' ? <CardRack here={origin} top={top} rest={rest} more={more} onAll={onAll} unlit={unlit} onFailed={onFailed} /> : <RoadOut top={top} rest={rest} more={more} onAll={onAll} unlit={unlit} onFailed={onFailed} />;
}
