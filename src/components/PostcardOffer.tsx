import { Ionicons } from '@expo/vector-icons';
import { router, usePathname } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { AppState, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SHOW } from '../config/release';
import { offerFor } from '../core/postcardOffer';
import { useMoving } from '../hooks/useDriverLocked';
import { kvGet, kvSet } from '../data/db';
import { TripCard, lastTrips, tripCard } from '../services/tripCard';
import { store, useApp } from '../state/store';
import { cardShadow, useTheme } from '../theme';
import { TAB_BAR } from './tabBar';
import { Button, T } from './ui';

const KEY = 'postcard:asked';
/**
 * After a trip is saved: "Make a postcard of it?", once, on Home. Asked counts as soon as it has been on the screen, so walking away
 * from it is as good as "Not now". Nothing is made or sent by it.
 */
export function PostcardOffer() { return SHOW.postcards ? <Offer /> : null; }
function Offer() {
  const t = useTheme(), insets = useSafeAreaInsets(), home = usePathname() === '/', recording = useApp((s) => !!s.recording), version = useApp((s) => s.dataVersion), driving = useMoving();
  const [got, setGot] = useState<{ card: TripCard } | null>(null), [front, setFront] = useState(0);
  useEffect(() => { const a = AppState.addEventListener('change', (x) => { if (x === 'active') setFront((n) => n + 1); }); return () => a.remove(); }, []);
  useEffect(() => {
    if (!home || recording || driving || got) return;
    let on = true;
    const timer = setTimeout(async () => {
      const o = offerFor({ trips: await lastTrips(), asked: await kvGet<number>(KEY, 0), now: Date.now(), recording: !!store.get().recording, driving: false });
      if (!o || !on) return;
      const card = await tripCard(o.trip);
      if (!on || store.get().recording) return;
      await kvSet(KEY, o.end);
      if (on && card && (card.way.length || card.photos.length)) setGot({ card });
    }, 1500); // the road it added comes first
    return () => { on = false; clearTimeout(timer); };
  }, [home, recording, driving, version, front]);
  if (!got || !home || recording || driving) return null;
  const { card } = got, close = () => setGot(null);
  return (
    <View style={{ position: 'absolute', left: 14, right: 14, bottom: insets.bottom + TAB_BAR.gap + TAB_BAR.height + 12, borderRadius: 20, padding: 16, gap: 12, backgroundColor: t.card, ...cardShadow(t), elevation: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Ionicons name="mail-open" size={30} color={t.primary} />
        <View style={{ flex: 1 }}>
          <T style={{ fontWeight: '800', fontSize: 18, lineHeight: 23 }}>Make a postcard of it?</T>
          <T variant="small">{card.figure ? `${card.figure} ${card.tail}.` : card.walk ? 'Your walk, your photo and your words.' : 'Your drive, your photo and your words.'}</T>
        </View>
        <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Not now" style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close" size={24} color={t.text} /></Pressable>
      </View>
      <Button title="Build my postcard" icon="brush" kind="cta" onPress={() => { close(); SHOW.postcards && router.push({ pathname: '/postcard', params: { journey: card.id } }); }} />
    </View>
  );
}
