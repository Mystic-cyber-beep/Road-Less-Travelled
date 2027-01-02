import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, TextInput, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useStreet } from '../components/DriveMap';
import { Lamp } from '../components/Lamp';
import { PlainPage } from '../components/PlainPage';
import { BigRow, Button, T } from '../components/ui';
import type { LonLat } from '../core/geo';
import { lampSpots } from '../core/lamp';
import { GOLD, ONE } from '../core/litMap';
import { driveWords } from '../core/sharedDriveWords';
import { Opened, takeFile, takeIn, useKeptDrives } from '../services/sharedDrives';
import { useTheme } from '../theme';

/** Its street, small: enough to know one from another without a map for each. The same as on its own page, by day and after dark. */
function Shape({ parts, size }: { parts: LonLat[][]; size: number }) {
  const { ink, lit, mine } = useStreet();
  const { d, lamps } = useMemo(() => {
    const all = parts.flat(), k = Math.cos((all[0][1] * Math.PI) / 180), xs = all.map((p) => p[0] * k), ys = all.map((p) => -p[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, s = (size - 2 * IN) / Math.max(w, h, 1e-6), step = Math.max(1, Math.floor(all.length / 300));
    const lines = parts.map((l) => l.filter((_, i) => i % step === 0 || i === l.length - 1).map((p): [number, number] => [IN + (size - 2 * IN - w * s) / 2 + (p[0] * k - x0) * s, IN + (size - 2 * IN - h * s) / 2 + (-p[1] - y0) * s]));
    const lamps = lines.flatMap((l) => lampSpots(l, { most: 3, apart: 14, off: 6, lines, tall: 14, half: 2 })).filter((a) => a.y > 15 && a.x > 8 && a.x < size - 8).filter((a, i, all) => !all.slice(0, i).some((b) => Math.hypot(a.x - b.x, a.y - b.y) < 22)).slice(0, 4);
    return { d: lines.map((l) => l.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('')).join(''), lamps };
  }, [parts, size]);
  const line = (stroke: string, strokeWidth: number, more = {}) => <Path d={d} fill="none" stroke={stroke} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...more} />;
  return <View style={{ width: size, height: size, borderRadius: 16, overflow: 'hidden', backgroundColor: ink.land }}><Svg width={size} height={size}>
    {lit ? <>{line(GOLD.glow, 13, { strokeOpacity: 0.18 })}{line(GOLD.glow, 8, { strokeOpacity: 0.3 })}{line(GOLD.road, 3.4)}{line(GOLD.middle, 1.3, { strokeOpacity: 0.8 })}</>
      : <>{line(GOLD.edge, WIDE + ONE.kerb)}{line(GOLD.road, WIDE)}{line(mine, 1.4, { strokeDasharray: '3 4.5', strokeLinecap: 'butt' })}</>}
    {lamps.map((l, i) => <Lamp key={i} x={l.x} y={l.y} lean={l.lean} h={14} on={1} day={!ink.night} />)}
  </Svg></View>;
}
const IN = 12, /** its street by day */ WIDE = 4.4;
const open = (id: string) => router.push({ pathname: '/cool-drive', params: { id } });

/** The drives they have saved, been sent, or passed on themselves. Only what is on this phone: there is no feed of everybody's. */
export default function CoolDrives() {
  const list = useKeptDrives(), t = useTheme(), { fontScale } = useWindowDimensions(), [adding, setAdding] = useState(false), [text, setText] = useState(''), [why, setWhy] = useState<string | null>(null);
  const done = (r: { id: string } | { why: string } | null) => { if (!r) return; if ('why' in r) { setWhy(r.why); return; } setWhy(null); setText(''); setAdding(false); open(r.id); };
  const row = (o: Opened) => (
    <Pressable key={o.id} testID="cool-drive-row" onPress={() => open(o.id)} accessibilityRole="button" accessibilityLabel={`${o.drive.name}. ${driveWords(o.drive)}${o.mine ? '. One of yours' : ''}`} style={{ flexDirection: fontScale > 1.5 ? 'column' : 'row', gap: 14, paddingVertical: 10, alignItems: fontScale > 1.5 ? 'flex-start' : 'center' }}>
      <Shape parts={o.drive.parts} size={92} />
      <View style={{ flex: fontScale > 1.5 ? undefined : 1, gap: 2 }}><T style={{ fontSize: 20, lineHeight: 26, fontWeight: '800' }}>{o.drive.name}</T><T style={{ fontSize: 16, lineHeight: 22 }}>{driveWords(o.drive)}</T>{o.mine ? <T style={{ fontSize: 15, lineHeight: 21 }} color={t.muted}>Yours</T> : null}</View>
    </Pressable>
  );
  return (
    <PlainPage title="Cool drives" home="/discoveries">
      <View style={{ gap: 14 }}>
        {list && !list.length ? <T style={{ fontSize: 18, lineHeight: 26 }}>Drives people send you, and ones you save, are kept here. To send one of yours, open a trip in your Journal and press Share this drive.</T> : null}
        {list?.map(row)}
        {adding ? <View style={{ gap: 10 }}>
          <T style={{ fontSize: 17, lineHeight: 24, fontWeight: '700' }}>Paste the whole message here</T>
          <TextInput testID="drive-paste" value={text} onChangeText={(x) => { setText(x); setWhy(null); }} multiline autoCorrect={false} autoCapitalize="none" accessibilityLabel="The message with the drive in it" style={{ backgroundColor: t.cardAlt, color: t.text, borderRadius: 14, padding: 14, fontSize: 16, minHeight: 96, maxHeight: 160, textAlignVertical: 'top' }} />
          {why ? <T color={t.accentText} style={{ fontSize: 16, lineHeight: 23, fontWeight: '700' }}>{why}</T> : null}
          <Button testID="drive-open" title="Open it" icon="map" kind="cta" disabled={!text.trim()} onPress={() => done(takeIn(text))} />
          <BigRow testID="drive-file" icon="document-outline" title="Choose a file instead" onPress={() => takeFile().then(done, () => setWhy('That file couldn’t be opened.'))} />
        </View> : <BigRow testID="drive-add" icon="mail-open-outline" title="Open one you were sent" onPress={() => setAdding(true)} />}
      </View>
    </PlainPage>
  );
}
