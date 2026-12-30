import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { LonLat, haversine } from '../core/geo';
import { Place, PlaceKind } from '../core/places';
import { asPlace, searchCatalogue } from '../services/catalogue';
import { scenicPlaces } from '../services/outings';
import { hasKnownPhoto } from '../services/placeGallery';
import { useWanderer } from '../services/wanderer';
import { radius, useTheme } from '../theme';
import { CloserCard } from './CloserCard';
import { PlacePhoto } from './PlacePhoto';
import { useTabClearance } from './tabBar';
import { Button, Row, T } from './ui';

/** A real, licensed photo from around here for each choice (anywhere, when there is none nearby). */
function picture(kinds: PlaceKind[], near: LonLat | null): Place | null {
  const e = searchCatalogue({ kinds, photo: true, tier: 'verified', ...(near ? { near } : {}) }, 1)[0];
  return e ? asPlace(e) : null;
}

/** The first thing in Discover: three clear choices, each with a photo. Everything else opens below when asked for. */
export function DiscoverChoices({ origin, open, onOpen, onSave }: { origin: LonLat | null; open: boolean; onOpen: () => void; onSave: () => void }) {
  const t = useTheme();
  const { width, height, fontScale } = useWindowDimensions();
  const clear = useTabClearance();
  const w = width - 32;
  const credit = 8 + Math.ceil(22 * Math.min(fontScale, 1.5)); // the photo's own credit line, never under the shade or the words
  const wanderer = useWanderer();
  // with large text a choice grows taller: its photo grows too, so the words always sit on the photo's shade
  const [tall, setTall] = useState<number[]>([]);
  // three choices and the "browse" line fit one screen on an ordinary phone; never squeezed on a small one
  const h = Math.round(Math.min(190, Math.max(126, (height - clear - 330) / 3)));
  const at = origin ? `${origin[0].toFixed(1)},${origin[1].toFixed(1)}` : '';
  const pics = useMemo(() => {
    const drives = scenicPlaces().filter((p) => hasKnownPhoto(p));
    if (origin) drives.sort((a, b) => haversine(origin, a.lonlat) - haversine(origin, b.lonlat));
    return [picture(['waterfall', 'lookout', 'reserve'], origin), drives[0] ?? null, picture(['beach', 'garden', 'heritage'], origin)];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at]);
  const choices = [
    { title: 'How long have you got?', sub: 'What truly fits from here, and gets you back on time', icon: 'hourglass', to: '/how-long' },
    { title: 'Scenic drives', sub: 'Roads worth driving for their own sake', icon: 'car-sport', to: '/scenic-drives' },
    { title: 'Plan an outing', sub: wanderer ? 'A whole day with stops, made for you' : 'A whole day with stops · part of Wanderer', icon: 'time', to: '/plan' },
  ] as const;
  return (
    <View style={{ marginHorizontal: 16, marginTop: 12, gap: 12 }}>
      <CloserCard origin={origin} />
      {choices.map((c, i) => (
        <Pressable key={c.to} testID={`discover${c.to}`} onPress={() => router.push(c.to)} accessibilityRole="button" accessibilityLabel={c.title} accessibilityHint={c.sub}
          onLayout={(e) => { const n = Math.ceil(e.nativeEvent.layout.height); if (n !== (tall[i] ?? h)) setTall((v) => { const x = [...v]; x[i] = n; return x; }); }}
          style={({ pressed }) => [{ minHeight: h, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: t.header, justifyContent: 'flex-end' }, pressed && { opacity: 0.88 }]}>
          {pics[i] ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}><PlacePhoto place={pics[i]!} width={w} height={Math.max(h, tall[i] ?? h)} noCount onlyPhoto /></View> : null}
          <LinearGradient pointerEvents="none" colors={[fontScale > 1.3 ? 'rgba(16,35,29,0.6)' : 'rgba(16,35,29,0.05)', 'rgba(16,35,29,0.82)']} locations={[0.15, 0.85]} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: pics[i] ? credit : 0 }} />
          <Row gap={12} style={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: pics[i] ? credit + 10 : 16 }}>
            <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: t.cta, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={c.icon} size={22} color={t.ctaText} /></View>
            <View style={{ flex: 1 }}>
              <T style={{ color: '#fff', fontFamily: 'Barlow_700Bold', fontSize: 21, lineHeight: 25 }} cap={1.3}>{c.title}</T>
              <T style={{ color: '#F0EBDF', fontSize: 14 }} cap={1.6}>{c.sub}</T>
            </View>
            <Ionicons name="chevron-forward" size={22} color="#fff" />
          </Row>
        </Pressable>
      ))}
      {/* open, it moves left: the floating Save a place button sits on the right */}
      <Pressable testID="discover-browse" onPress={onOpen} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={open ? 'Close the list of places' : 'Browse places near you'}
        style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: open ? 'flex-start' : 'center', gap: 8, paddingHorizontal: 6 }}>
        <T style={{ fontWeight: '800', color: t.primary }}>{open ? 'Close the list' : 'Browse places near you'}</T>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={t.primary} />
      </Pressable>
      {/* in the page here, not floating: on a small phone it covered the choices */}
      {open ? null : <Button title="Save a place" icon="add-circle" kind="ghost" onPress={onSave} />}
    </View>
  );
}
