import { onAccountChange } from '../../state/accountChange';
import React, { ReactNode, useEffect, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LonLat } from '../../core/geo';
import { Discover, discoverPicks } from '../../services/discoverPicks';
import { useReports } from '../../services/placeReports';
import { useApp } from '../../state/store';
import { CardRack } from './CardRack';
import { Below, Plain } from './Below';
import { MapFront } from './MapFront';
import { Sky, usePage } from '../PosterPage';
import { Words } from './parts';

const spotOf = (p: LonLat) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`;
/** what it showed last, so coming back here never starts from nothing */
let last: { at: string; got: Discover } | null = null;
onAccountChange(() => { last = null; });

/** The sky the first postcard will stand against, for the moment before it comes. */
function Moment() {
  const c = usePage(), { width, height } = useWindowDimensions(), insets = useSafeAreaInsets();
  return (
    <View style={{ height, backgroundColor: c.look.land }}>
      <Sky width={width} height={insets.top + 250} />
      <View style={{ position: 'absolute', top: insets.top + 8, left: 20, right: 20 }}><Words size={34} color={c.look.skyText}>Finding somewhere good</Words></View>
    </View>
  );
}

/** The front of Discover: works out what to show, and hands it to the postcards; or, where nobody has a good photo of anything, to the map. */
export function DiscoverFront({ origin, more, onAll, unlit }: { origin: LonLat | null; more: () => void; onAll: () => void; /** today's unlit road, when there is one: the steps team's card */ unlit?: ReactNode }) {
  const version = useApp((s) => s.dataVersion), reports = useReports(), [got, setGot] = useState<Discover | null>(() => (origin && last?.at === spotOf(origin) ? last.got : null)), [slow, setSlow] = useState(false), [bad, setBad] = useState<string[]>([]);
  const at = origin ? spotOf(origin) : '';
  // nearly always it is there in a moment. Only when it isn't does the page show its other ways to begin
  useEffect(() => { if (got) return; const w = setTimeout(() => setSlow(true), 1800); return () => clearTimeout(w); }, [!got]);
  useEffect(() => {
    let live = true;
    if (!origin) { setGot(null); return; }
    discoverPicks(origin).then((x) => { last = { at, got: x }; if (live) setGot(x); }).catch(() => {});
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at, version, reports.length]);
  // a photo that won't load takes its place off the page
  const ok = <T extends { place: { id: string } }>(l: T[]) => l.filter((x) => !bad.includes(x.place.id)), failed = (id: string) => setBad((b) => (b.includes(id) ? b : [...b, id]));
  const deck = ok(got?.deck ?? []), below = got ? <Below here={origin} deck={deck} got={{ ...got, more: ok(got.more), far: ok(got.far), all: ok(got.all) }} onAll={onAll} unlit={unlit} onFailed={failed} /> : null;
  if (!got && !slow) return <Moment />;
  if (!got || !origin) return <Plain more={more} here={origin} onAll={onAll} unlit={unlit} />;
  return <View>{deck.length ? <CardRack here={origin} deck={deck} night={got.night} more={more} onFailed={failed} /> : <MapFront key={at} here={origin} places={got.plain} night={got.night} more={more} />}{below}</View>;
}
