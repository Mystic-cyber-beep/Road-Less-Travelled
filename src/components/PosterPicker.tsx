import React from 'react';
import { Pressable, View } from 'react-native';
import { SHOW } from '../config/release';
import { LOOKS, Look, MapChoice, lookFor } from '../core/posterMap';
import { savePrefs } from '../services/bootstrap';
import { MAP_PREFS } from '../services/mapStyle';
import { setPoster, useMapChoice, posterFor } from '../services/posterMap';
import { MapLight, setMapLight, useMapLight } from '../services/sunMap';
import { useApp } from '../state/store';
import { radius, useMapsDark, useTheme } from '../theme';
import { Chip, Row, T } from './ui';

const DAY_NIGHT = { auto: 'Automatic', day: 'Day', night: 'Night' } as const;
/** The everyday map by day or by night. The only map choice in a build without the posters. */
export function DayNight() {
  const pref = useApp((s) => s.mapPref);
  return (
    <Row gap={8} style={{ flexWrap: 'wrap' }}>
      {MAP_PREFS.map((m) => <Chip key={m} label={DAY_NIGHT[m]} spoken={`Map: ${DAY_NIGHT[m]}`} icon={m === 'auto' ? 'phone-portrait' : m === 'day' ? 'sunny' : 'moon'} selected={pref === m} onPress={() => savePrefs({ mapPref: m })} />)}
    </Row>
  );
}

const LIGHTS: [MapLight, string, 'time' | 'sunny' | 'moon'][] = [['auto', 'Night after 6', 'time'], ['day', 'Always day', 'sunny'], ['night', 'Always night', 'moon']];
/** The map by day or by night, whatever the time: on the main map, and in a trip watched again (`trip`: always on a map of our own, so always these). */
export function MapLightChips({ trip = false }: { trip?: boolean }) {
  const light = useMapLight(), plain = useMapChoice() === 'plain';
  if (!trip && (!SHOW.posterMaps || plain)) return <DayNight />;
  return (
    <Row gap={8} style={{ flexWrap: 'wrap' }}>
      {LIGHTS.map(([id, name, icon]) => <Chip key={id} label={name} spoken={`Map: ${name}`} icon={icon} selected={light === id} onPress={() => { setMapLight(id).catch(() => {}); }} />)}
    </Row>
  );
}

/** Which map: matching the app's colours, one of the posters, or the everyday one (by day or night). Nothing at all in a build without them. */
export function PosterPicker() {
  const t = useTheme(), now = useMapChoice(), colours = useApp((s) => s.palette), night = useMapsDark();
  if (!SHOW.posterMaps) return null;
  const card = (id: MapChoice, name: string, blurb: string, l: Look | null) => (
    <Pressable key={id} testID={`map-look-${id}`} onPress={() => { setPoster(id).catch(() => {}); }} accessibilityRole="radio" accessibilityState={{ checked: now === id }} accessibilityLabel={`${name}. ${blurb}`}
      style={{ minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: 14, padding: 10, borderRadius: radius.md, borderWidth: 2, borderColor: now === id ? t.primary : t.border, backgroundColor: now === id ? t.primary + '14' : t.card }}>
      <View style={{ width: 84, height: 56, borderRadius: 10, overflow: 'hidden', backgroundColor: l?.land ?? '#EFEBDF' }}>
        <View style={{ position: 'absolute', left: -18, top: -16, width: 52, height: 90, borderRadius: 26, backgroundColor: l?.sea ?? '#A9CCDA', transform: [{ rotate: '14deg' }] }} />
        <View style={{ position: 'absolute', left: 30, top: 30, width: 70, height: 3, backgroundColor: l?.major ?? '#FFFFFF', transform: [{ rotate: '-12deg' }] }} />
        <View style={{ position: 'absolute', left: 48, top: -6, width: 9, height: 70, borderRadius: 5, backgroundColor: l?.travel.driving ?? '#D9622B', borderWidth: 2, borderColor: l?.travelEdge ?? '#FFFFFF', transform: [{ rotate: '22deg' }] }} />
      </View>
      <View style={{ flex: 1 }}><T style={{ fontWeight: '800' }}>{name}</T><T variant="small">{blurb}</T></View>
    </Pressable>
  );
  return (
    <View style={{ gap: 10 }}>
      {card('auto', 'Match my colours', 'Goes with the app’s colours, and turns dark when your phone does', posterFor(lookFor('auto', colours, night) ?? 'gulf', night).look)}
      {LOOKS.map((l) => card(l.id, l.name, l.blurb, l))}
      {card('plain', 'Everyday map', 'The plain map, by day or by night', null)}
      <MapLightChips />
    </View>
  );
}

/** The same choice in one small row, for Profile. */
export function MapChips() {
  const now = useMapChoice(), all: [MapChoice, string][] = [['auto', 'Match my colours'], ...LOOKS.map((l): [MapChoice, string] => [l.id, l.name]), ['plain', 'Everyday map']];
  return (
    <View style={{ gap: 8 }}>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>{all.map(([id, name]) => <Chip key={id} label={name} spoken={`Map: ${name}`} selected={now === id} onPress={() => { setPoster(id).catch(() => {}); }} />)}</Row>
      <MapLightChips />
    </View>
  );
}
