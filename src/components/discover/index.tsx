import React, { ReactNode, useEffect, useState } from 'react';
import { View } from 'react-native';
import { LonLat } from '../../core/geo';
import { Discover, discoverPicks } from '../../services/discoverPicks';
import { useReports } from '../../services/placeReports';
import { useApp } from '../../state/store';
import { CardRack } from './CardRack';
import { Below, Plain } from './Below';
import { MapFront } from './MapFront';

/** The front of Discover: works out what to show, and hands it to the postcards; or, where nobody has a good photo of anything, to the map. */
export function DiscoverFront({ origin, more, onAll, unlit }: { origin: LonLat | null; more: () => void; onAll: () => void; /** today's unlit road, when there is one: the steps team's card */ unlit?: ReactNode }) {
  const version = useApp((s) => s.dataVersion), reports = useReports(), [got, setGot] = useState<Discover | null>(null), [bad, setBad] = useState<string[]>([]);
  const at = origin ? `${origin[0].toFixed(3)},${origin[1].toFixed(3)}` : '';
  useEffect(() => {
    let live = true;
    if (!origin) { setGot(null); return; }
    discoverPicks(origin).then((x) => { if (live) setGot(x); }).catch(() => {});
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, version, reports.length]);
  // a photo that won't load takes its place off the page
  const ok = <T extends { place: { id: string } }>(l: T[]) => l.filter((x) => !bad.includes(x.place.id)), failed = (id: string) => setBad((b) => (b.includes(id) ? b : [...b, id]));
  const deck = ok(got?.deck ?? []), below = got ? <Below here={origin} deck={deck} got={{ ...got, more: ok(got.more), far: ok(got.far), all: ok(got.all) }} onAll={onAll} unlit={unlit} onFailed={failed} /> : null;
  if (!got || !origin) return <Plain more={more} here={origin} onAll={onAll} unlit={unlit} />;
  return <View>{deck.length ? <CardRack here={origin} deck={deck} night={got.night} more={more} onFailed={failed} /> : <MapFront key={at} here={origin} places={got.plain} night={got.night} more={more} />}{below}</View>;
}
