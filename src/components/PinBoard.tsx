import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import React from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle, Line, Text as SvgText } from 'react-native-svg';
import { LonLat } from '../core/geo';
import { Board, Pin, pinAsPlace, pinLabel, placeKindOf } from '../core/pins';
import { PLACE_KINDS } from '../core/places';
import { showPlaceOnMap } from '../services/placeActions';
import { PinLink, openLabel, openPinLink } from '../services/linkImports';
import { toast } from '../state/store';
import { usePinCovers } from '../services/pinCovers';
import { radius, useTheme } from '../theme';
import { PlacePhoto } from './PlacePhoto';
import { T } from './ui';

/** Where a pin came from, in a few words (never who is behind a withdrawn post). */
export function pinSourceLine(p: Pin): string {
  if (p.withdrawn) return 'Post withdrawn · place kept privately';
  if (p.origin === 'post') return p.credit ? `From a post · ${p.credit}` : 'From a post';
  if (p.origin === 'route') return 'Shared route';
  if (p.origin === 'wish') return 'From Want to go';
  return PLACE_KINDS[placeKindOf(p.place.kind)].label;
}

/**
 * Open what a pin came from: the post in the feed (while it's published), the shared route, or
 * the exact place on the map (a saved place, or a post that's been withdrawn).
 */
export function openPinSource(p: Pin) {
  if (p.origin === 'route' && p.routeId) return router.push(`/route/${p.routeId}`);
  if (p.postId && !p.withdrawn && !p.postId.startsWith('sample:')) return router.dismissTo({ pathname: '/(tabs)/feed', params: { post: p.postId } });
  showPlaceOnMap(pinAsPlace(p));
}

/**
 * The visible "Open Instagram post" (or Google Maps link, or original) button on a pin saved from
 * another app. Opens it in its own app or the browser; says so plainly if it can't be opened.
 */
export function PinSourceButton({ links, compact }: { links: PinLink[]; compact?: boolean }) {
  const t = useTheme();
  const l = links[0];
  if (!l?.url) return null;
  const label = openLabel(l);
  return (
    <Pressable onPress={async () => { if (!(await openPinLink(l))) toast('Couldn’t open that link. The post may have been removed or made private.', 'alert-circle-outline'); }}
      accessibilityRole="link" accessibilityLabel={`${label}${links.length > 1 ? `, 1 of ${links.length} saved sources` : ''}`} hitSlop={6}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingHorizontal: compact ? 8 : 10, paddingVertical: compact ? 4 : 6, borderRadius: radius.pill, backgroundColor: t.cardAlt, borderWidth: 1, borderColor: t.border }}>
      <Ionicons name={APP_ICON[l.app] as any} size={compact ? 13 : 15} color={t.primary} />
      <T style={{ fontSize: compact ? 11.5 : 13, fontWeight: '800', color: t.primary }} numberOfLines={1}>{label}</T>
    </Pressable>
  );
}
const APP_ICON: Record<string, string> = { instagram: 'logo-instagram', tiktok: 'logo-tiktok', youtube: 'logo-youtube', facebook: 'logo-facebook', pinterest: 'logo-pinterest', 'google-maps': 'map', 'apple-maps': 'map', geo: 'location', web: 'globe-outline', text: 'document-text-outline' };

/** "1–14 Jul 2027", "From 3 Mar 2027", or "Someday". */
export function boardWhen(b: Pick<Board, 'startsAt' | 'endsAt' | 'someday'>): string {
  const f = (ms: number, y = true) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(y ? { year: 'numeric' } : {}) });
  if (b.startsAt && b.endsAt) return `${f(b.startsAt, new Date(b.startsAt).getFullYear() !== new Date(b.endsAt).getFullYear())} – ${f(b.endsAt)}`;
  if (b.startsAt) return `From ${f(b.startsAt)}`;
  return 'Someday';
}

/**
 * A pin's photo with its credit: the post's own photo while it's published, otherwise the place's
 * verified photo (or a clearly labelled illustration). Never a made-up photo.
 */
export function PinPhoto({ pin, width, height, onPress, onLongPress, rounded = radius.md }: { pin: Pin; width: number; height: number; onPress?: () => void; onLongPress?: () => void; rounded?: number }) {
  const covers = usePinCovers();
  const own = covers[pin.id];
  if (own) {
    return (
      <Pressable onPress={onPress} onLongPress={onLongPress} delayLongPress={350} accessibilityRole="button" accessibilityLabel={`${pinLabel(pin)}, your own photo. Opens it; long-press for more`}
        style={{ width, height, borderRadius: rounded, overflow: 'hidden' }}>
        <Image source={{ uri: own.local }} style={{ width, height }} contentFit="cover" transition={150} />
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#0000008C', paddingHorizontal: 8, paddingVertical: 3 }}>
          <T numberOfLines={1} style={{ color: '#fff', fontSize: 9.5, fontWeight: '600' }}>Your photo · private</T>
        </View>
      </Pressable>
    );
  }
  if (pin.photo) {
    return (
      <Pressable onPress={onPress} onLongPress={onLongPress} delayLongPress={350} accessibilityRole="button" accessibilityLabel={`${pinLabel(pin)}. Opens it; long-press for more`}
        style={{ width, height, borderRadius: rounded, overflow: 'hidden' }}>
        <Image source={{ uri: pin.photo }} style={{ width, height }} contentFit="cover" cachePolicy="disk" transition={150} />
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#0000008C', paddingHorizontal: 8, paddingVertical: 3 }}>
          <T numberOfLines={1} style={{ color: '#fff', fontSize: 9.5, fontWeight: '600' }}>{`Photo: ${pin.credit ?? 'the post’s author'}`}</T>
        </View>
      </Pressable>
    );
  }
  return (
    <View style={{ width, height, borderRadius: rounded, overflow: 'hidden' }}>
      {/* a real photo opens the photos; no photo: a compact name card (not a giant generic picture) */}
      <PlacePhoto place={pinAsPlace(pin)} width={width} height={height} onPress={onPress} onLongPress={onLongPress} compact sub={pin.note ?? undefined} generic={!(pin.place.kind in PLACE_KINDS)} />
    </View>
  );
}

/**
 * The board's pins on a simple map of their own area (wherever that is: no route from home to
 * Bali). Straight-line positions on a plain background, numbered in the order given.
 */
export function BoardMap({ pins, width, height = 260, start, selected, onSelect }: { pins: Pin[]; width: number; height?: number; start?: LonLat | null; selected?: string | null; onSelect?: (p: Pin) => void }) {
  const t = useTheme();
  const pts = pins.map((p) => p.place.lonlat);
  const all = start ? [...pts, start] : pts;
  if (!all.length) return null;
  const lat0 = (all.reduce((s, p) => s + p[1], 0) / all.length) * (Math.PI / 180);
  const xs = all.map((p) => p[0] * Math.cos(lat0)), ys = all.map((p) => -p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const pad = 30, k = Math.min((width - pad * 2) / Math.max(maxX - minX, 0.01), (height - pad * 2) / Math.max(maxY - minY, 0.01));
  const ox = (width - (maxX - minX) * k) / 2, oy = (height - (maxY - minY) * k) / 2;
  const P = (p: LonLat) => [ox + (p[0] * Math.cos(lat0) - minX) * k, oy + (-p[1] - minY) * k];
  // a scale bar: how many km the width shows (roughly)
  const kmAcross = ((width / k) * 111.32);
  const bar = [1, 2, 5, 10, 20, 50, 100, 200, 500].find((v) => v >= kmAcross / 5) ?? 1000;
  const barPx = (bar / kmAcross) * width;
  return (
    <View style={{ borderRadius: radius.md, overflow: 'hidden', backgroundColor: t.paper }} accessible accessibilityLabel={`Map of ${pins.length} pins`}>
      <Svg width={width} height={height}>
        {Array.from({ length: 6 }, (_, i) => <Line key={`h${i}`} x1={0} x2={width} y1={(height / 6) * i} y2={(height / 6) * i} stroke={t.border} strokeWidth={0.6} />)}
        {Array.from({ length: 8 }, (_, i) => <Line key={`v${i}`} y1={0} y2={height} x1={(width / 8) * i} x2={(width / 8) * i} stroke={t.border} strokeWidth={0.6} />)}
        {start ? (() => { const [x, y] = P(start); return [<Circle key="s" cx={x} cy={y} r={7} fill={t.text} />, <SvgText key="st" x={x + 10} y={y + 4} fontSize={11} fill={t.text}>Start</SvgText>]; })() : null}
        {pins.map((p, i) => {
          const [x, y] = P(p.place.lonlat);
          const on = selected === p.id;
          const color = p.visitedAt ? t.muted : PLACE_KINDS[placeKindOf(p.place.kind)].color;
          return [
            <Circle key={`c${p.id}`} cx={x} cy={y} r={on ? 14 : 11} fill={color} stroke={on ? t.cta : '#fff'} strokeWidth={on ? 3 : 2} onPress={onSelect ? () => onSelect(p) : undefined} />,
            <SvgText key={`t${p.id}`} x={x} y={y + 4} fontSize={11} fontWeight="bold" fill="#fff" textAnchor="middle" onPress={onSelect ? () => onSelect(p) : undefined}>{String(i + 1)}</SvgText>,
          ];
        })}
        <Line x1={12} x2={12 + barPx} y1={height - 14} y2={height - 14} stroke={t.text} strokeWidth={2} />
        <SvgText x={12} y={height - 20} fontSize={10} fill={t.text}>{`${bar} km`}</SvgText>
      </Svg>
    </View>
  );
}

/** A small round pin badge for photo corners. */
export function PinBadge({ visited }: { visited?: boolean }) {
  const t = useTheme();
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 8, right: 8, width: 26, height: 26, borderRadius: 13, backgroundColor: visited ? t.primary : '#000000AA', alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={visited ? 'checkmark' : 'pin'} size={14} color="#fff" />
    </View>
  );
}
