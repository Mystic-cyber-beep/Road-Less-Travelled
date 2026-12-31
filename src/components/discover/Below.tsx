import React, { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LonLat } from '../../core/geo';
import type { Discover, Pick } from '../../services/discoverPicks';
import { useTheme } from '../../theme';
import { Quiet, usePage } from '../PosterPage';
import { SquareButton, T } from '../ui';
import { MapTiles, PlaceTiles, WayTiles, Words, wayPhotoAt } from './parts';

const even = <X,>(l: X[], most: number) => l.slice(0, l.length > 1 ? Math.min(most, l.length - (l.length % 2)) : 1);

/** Everything under the front: one kind of thing, a picture with its words below, two to a row. No place is on the page twice. */
export function Below({ here, deck, got, onAll, unlit, onFailed }: { here: LonLat | null; deck: Pick[]; got: Discover; onAll: () => void; unlit?: ReactNode; onFailed: (id: string) => void }) {
  const t = useTheme(), near = got.more.filter((p) => p.min <= 30), long = got.more.filter((p) => p.min > 30);
  // two headings when there is a row for each; otherwise one, so no picture sits beside a gap
  const split = near.length > 1 && long.length > 1, close = split ? even(near, 4) : even(got.more, 4), far = split ? even(long, 4) : [];
  const maps = close.length < 2 ? even(got.plain, 4) : [], mins = close.length ? close.map((p) => p.min) : maps.map((p) => p.min), lone = got.far.filter((p) => !wayPhotoAt(p.spot));
  const first = mins.every((m) => m <= 30) ? 'Not far away' : mins.every((m) => m > 30) ? 'Worth the longer drive' : 'Also worth going to';
  const on = [...deck, ...(close.length > 1 ? close : []), ...far], spare = got.all.filter((p) => !on.includes(p) && p.place.kind !== 'scenic');
  return (
    <Panel after>
      {close.length > 1 || maps.length ? (
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <Words size={27}>{first}</Words><View style={{ marginRight: -8 }}><Quiet title="See all" ink={t.accentText} label="See everything near you" onPress={onAll} /></View>
          </View>
          <View style={{ gap: 22 }}>{close.length > 1 ? <PlaceTiles list={close} onFailed={onFailed} /> : null}{maps.length ? <MapTiles list={maps} /> : null}</View>
        </View>
      ) : null}
      {unlit}
      <View style={{ gap: 14 }}><Words size={27}>Or start another way</Words><WayTiles here={here} spare={spare} shown={[...on, ...lone].map((p) => p.spot)} /></View>
      {far.length ? <View style={{ gap: 14 }}><Words size={27}>Worth the longer drive</Words><PlaceTiles list={far} onFailed={onFailed} /></View> : null}
      {lone.length > 1 ? <View style={{ gap: 14 }}><View><Words size={27}>For a longer trip</Words><T>A long way from here, and worth planning for.</T></View><PlaceTiles list={even(lone, 4)} onFailed={onFailed} /></View> : null}
      <All onAll={onAll} />
    </Panel>
  );
}
/** While it is being worked out, or when we don't know where they are. */
export function Plain({ more, here, onAll, unlit }: { more: () => void; here: LonLat | null; onAll: () => void; unlit?: ReactNode }) {
  const c = usePage(), insets = useSafeAreaInsets();
  return (
    <View style={{ backgroundColor: c.look.land }}>
      <View style={{ paddingTop: insets.top + 8, paddingLeft: 20, paddingRight: 12, paddingBottom: 16, flexDirection: 'row' }}><Words size={34} color={c.look.text} style={{ flex: 1 }}>Which way today?</Words><SquareButton icon="ellipsis-horizontal" label="More: your lists, and save a place" testID="discover-more" onPress={more} /></View>
      <Panel>{unlit}<View style={{ gap: 14 }}><WayTiles here={here} spare={[]} shown={[]} /></View><All onAll={onAll} /></Panel>
    </View>
  );
}
function Panel({ children, after }: { children: ReactNode; after?: boolean }) {
  const c = usePage();
  // after a front, the first heading starts just under the tab bar, so it shows there is more
  return <View style={{ backgroundColor: c.panel, borderTopLeftRadius: 28, borderTopRightRadius: 28, marginTop: after ? -22 : 0, paddingHorizontal: 16, paddingTop: after ? 88 : 24, gap: 34, paddingBottom: 24 }}>{children}</View>;
}
function All({ onAll }: { onAll: () => void }) {
  const c = usePage();
  return (
    <Pressable testID="discover-browse" onPress={onAll} accessibilityRole="button" accessibilityLabel="See everything near you" style={({ pressed }) => ({ minHeight: 62, borderRadius: 18, borderWidth: 3, borderColor: c.ink, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, opacity: pressed ? 0.7 : 1 })}>
      <Words size={20}>See everything near you</Words>
    </Pressable>
  );
}
