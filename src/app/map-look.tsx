import React from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import { BothFigures, PictureTile, useFour } from '../components/FigureChooser';
import { FigureTones } from '../components/FigureTones';
import { BigFigure, LittleScene, usePoster } from '../components/LittleScene';
import { PosterPicker } from '../components/PosterPicker';
import { BigTitle, T, ToggleRow } from '../components/ui';
import { SHOW } from '../config/release';
import { Figure, personId } from '../core/figure';
import { MARKERS, MARKER_LABEL, Marker, RESTS, Rest, WALKERS, onFoot, walkerOf } from '../core/vehicleMarkers';
import { setLook, useLook } from '../services/mapLook';
import { useApp } from '../state/store';

/** Profile › Map appearance: how you look on the map. Drawing only: recording isn't touched. */
export default function MapLookScreen() {
  const c = usePoster(), look = useLook(), color = useApp((s) => s.me.color), four = useFour();
  const { width, height, fontScale } = useWindowDimensions();
  const pic = fontScale > 1.05 || width < 360 ? 92 : 76;
  // the older figure stays here for people who had it: changing is a choice, and so is changing back
  const [hadOld] = React.useState(!look.figure), old = hadOld || !look.figure;
  const carry = WALKERS.find((m) => m === look.walk) ?? 'walk', set = (figure: Figure | null) => { setLook({ figure, walk: carry }).catch(() => {}); };
  const you: Figure = look.figure ?? { who: 'a', skin: null, hair: null }, me = walkerOf(look);
  const restLabel: Record<Rest, string> = { auto: 'Automatic', walk: 'Always me, on foot', drive: 'Always my vehicle', dot: 'Simple dot' };
  const rests = RESTS.filter((r) => r !== 'dot' || (look.walk !== 'dot' && look.drive !== 'dot'));
  const picture = (m: Marker) => (m === 'dot'
    ? <View style={{ height: pic, justifyContent: 'center' }}><View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: color, borderWidth: 4, borderColor: '#FFFFFF' }} /></View>
    : <BigFigure marker={m} size={pic} />);
  const part = (title: string, children: React.ReactNode, note?: string) => (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 4 }}><BigTitle max={30} lines={2} color={c.ink}>{title}</BigTitle>{note ? <T color={c.ink} style={{ lineHeight: 22 }}>{note}</T> : null}</View>
      {children}
    </View>
  );
  const row = (children: React.ReactNode) => <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>;
  const sceneH = Math.round(Math.min(350, height * 0.44));
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.panel }} bounces={false}>
      <View>
        <LittleScene width={width} height={sceneH} horizon={0.34} feet={0.89} marker={null} color={color} />
        <BothFigures width={width} height={sceneH} feet={0.84} top={0} who={look.figure?.who ?? null} id={(who) => personId({ ...you, who }, carry)} onPick={(who) => set({ ...you, who })} />
      </View>
      <View style={{ padding: 20, paddingBottom: 40, gap: 34 }}>
        <View style={{ gap: 14 }}>
          <T color={c.ink} style={{ fontSize: 17, lineHeight: 24, fontWeight: '600' }}>{look.figure ? 'This is you, everywhere in the app. Tap the other one to change.' : 'Tap the one that’s you. The figure you have now stays until you do.'}</T>
          {look.figure ? <FigureTones figure={look.figure} ink={c.ink} onChange={set} /> : null}
          {old ? row(<PictureTile on={!look.figure} label="The one you had" said="The figure you had before" onPress={() => set(null)}><BigFigure marker={carry} size={92} /></PictureTile>) : null}
        </View>
        {part('When I walk', row([...WALKERS, 'dot' as const].map((m) => (
          <PictureTile key={m} wide={four} on={look.walk === m} label={MARKER_LABEL[m]} onPress={() => { setLook({ walk: m }).catch(() => {}); }}>{picture(look.figure ? walkerOf({ ...look, walk: m }) : m)}</PictureTile>
        ))))}
        {part('When I drive', row(MARKERS.filter((m) => !onFoot(m)).map((m) => (
          <PictureTile key={m} wide={fontScale > 1.05 || width < 360 ? '47%' : '30%'} on={look.drive === m} label={MARKER_LABEL[m]} onPress={() => { setLook({ drive: m }).catch(() => {}); }}>{picture(m)}</PictureTile>
        ))))}
        {part('When I’m not recording', row(rests.map((r) => (
          <PictureTile key={r} wide="47%" on={look.rest === r} label={restLabel[r]} said={r === 'auto' ? 'Automatic: your vehicle just after you park, then you on foot' : restLabel[r]} onPress={() => { setLook({ rest: r }).catch(() => {}); }}>
            {r === 'auto' ? <View style={{ flexDirection: 'row' }}>{picture(look.drive)}{picture(me)}</View> : picture(r === 'walk' ? me : r === 'drive' ? look.drive : 'dot')}
          </PictureTile>
        ))), 'Automatic shows your vehicle for a little while after you park, then you on foot.')}
        {part('Trail', <View style={{ backgroundColor: c.soft, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 4 }}>
          <ToggleRow icon="analytics" title="Trail behind me" subtitle="Little puffs when you drive, footsteps when you walk, along the way you really went. While recording" value={look.trail} onChange={(v) => { setLook({ trail: v }).catch(() => {}); }} />
        </View>)}
        {SHOW.posterMaps ? part('Map look', <PosterPicker />) : null}
      </View>
    </ScrollView>
  );
}
