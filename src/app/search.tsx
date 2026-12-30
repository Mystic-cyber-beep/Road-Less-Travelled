import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, FlatList, Keyboard, Platform, Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Divider, T } from '../components/ui';
import { fmtKm } from '../core/units';
import { Found, FoundPlace, blend, searchApp, searchMap } from '../services/placeSearch';
import { mapState } from '../state/mapState';
import { store } from '../state/store';
import { radius, useTheme } from '../theme';

const NONE: Found = { list: [], sure: true, spellings: [] };
/** Choosing sets where the map looks. Directions only ever start from the button on the next screen. */
export default function SearchScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Found>(NONE);
  /** how the search for `q` went: what it says is only true of those words */
  const [went, setWent] = useState<{ q: string; as: 'busy' | 'done' | 'offline' }>({ q: '', as: 'done' });
  /** the search key, or Try again: asks at once, and the slower spare search too */
  const [asked, setAsked] = useState(0);
  const answered = useRef(0);
  const changedAt = useRef(0);
  const show = (f: Found) => { changedAt.current = Date.now(); setFound(f); };

  // the names are sorted for searching while the keyboard opens, not at the first letter
  useEffect(() => { const h = setTimeout(() => searchApp('warm up'), 300); return () => clearTimeout(h); }, []);

  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) { show(NONE); setWent({ q, as: 'done' }); return; }
    const now = asked !== answered.current;
    answered.current = asked;
    const stop = new AbortController();
    const me = mapState.userPos;
    // where the map is, once it has been somewhere (it starts out showing the whole world)
    const near = me ?? (mapState.zoom >= 4 ? mapState.center : undefined);
    let app: ReturnType<typeof searchApp> = [];
    setWent({ q, as: 'busy' });
    // places in the app at once, but only ones that fit: similar names wait to see if the map has the real one
    const first = setTimeout(() => {
      app = searchApp(text);
      show(blend(text, app.filter((a) => !a.close), null, me));
    }, now ? 0 : 120);
    const then = setTimeout(async () => {
      try {
        const map = await searchMap(text, near, { signal: stop.signal, typing: !now });
        if (stop.signal.aborted) return;
        show(blend(text, app, map, me)); setWent({ q, as: 'done' });
      } catch {
        if (stop.signal.aborted) return;
        show(blend(text, app, null, me)); setWent({ q, as: 'offline' });
      }
    }, now ? 10 : 400);
    return () => { clearTimeout(first); clearTimeout(then); stop.abort(); };
  }, [q, asked]);

  const state = q.trim().length < 2 ? 'idle' : went.q === q ? went.as : 'busy';
  const settled = state === 'done' || state === 'offline';
  const note = !settled ? null
    : state === 'offline' ? (found.list.length ? `Can’t reach the map search. These are ${found.sure ? '' : 'similar names '}from the places in the app.` : 'Can’t reach the map search. Check your connection and try again.')
      : !found.list.length ? `Nothing found for “${q.trim()}”. Check the spelling, or add the town or country.`
        : !found.sure ? `Nothing called exactly “${q.trim()}”. Is it one of these?` : null;
  // Android reads the note out by itself (a live region); iPhone has to be told
  useEffect(() => {
    if (!settled || Platform.OS !== 'ios') return;
    AccessibilityInfo.announceForAccessibility(note ?? `${found.list.length} ${found.list.length === 1 ? 'place' : 'places'} found`);
  }, [found, settled]);

  const search = (text: string) => { setQ(text); setAsked((n) => n + 1); };
  const choose = (p: FoundPlace) => {
    // the list changed just as it was tapped: that tap was meant for what was there before
    if (Date.now() - changedAt.current < 250) return;
    store.set({ destination: { name: p.name, detail: p.detail, lonlat: p.lonlat, bbox: p.bbox } });
    router.back();
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top + 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: 12, gap: 8 }}>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back" style={{ padding: 6 }}>
          <Ionicons name="arrow-back" size={24} color={t.text} />
        </Pressable>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: t.card, borderRadius: radius.pill, paddingHorizontal: 16, minHeight: 50, borderWidth: 1, borderColor: t.border, gap: 8 }}>
          <Ionicons name="search" size={20} color={t.muted} />
          <TextInput
            autoFocus
            value={q}
            onChangeText={setQ}
            onSubmitEditing={() => { Keyboard.dismiss(); if (q.trim().length > 1 && (state !== 'done' || !found.list.length)) search(q); }}
            placeholder="Town, beach, address, lookout…"
            placeholderTextColor={t.muted}
            accessibilityLabel="Search a place or address"
            autoCorrect={false}
            returnKeyType="search"
            maxFontSizeMultiplier={1.6}
            style={{ flex: 1, minWidth: 0, color: t.text, fontSize: 17, paddingVertical: 8 }}
          />
          {state === 'busy' ? <ActivityIndicator color={t.primary} accessibilityLabel="Searching" /> : q ? (
            <Pressable onPress={() => setQ('')} hitSlop={12} accessibilityRole="button" accessibilityLabel="Clear search"><Ionicons name="close-circle" size={20} color={t.muted} /></Pressable>
          ) : null}
        </View>
      </View>
      <View accessibilityLiveRegion="polite" style={{ paddingHorizontal: 20, paddingTop: note ? 14 : 0 }}>
        {note ? <T variant="small">{note}</T> : null}
      </View>
      {settled && (found.spellings.length || state === 'offline') ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 20, paddingTop: 10 }}>
          {state === 'offline' ? <Try label="Try again" onPress={() => search(q)} /> : null}
          {found.spellings.map((s) => <Try key={s} label={`Search ${s}`} onPress={() => search(s)} />)}
        </View>
      ) : null}
      <FlatList
        style={{ marginTop: 12 }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        keyboardShouldPersistTaps="handled"
        data={found.list}
        keyExtractor={(p) => p.id}
        ItemSeparatorComponent={() => <View style={{ marginLeft: 64 }}><Divider /></View>}
        ListEmptyComponent={
          q.trim().length < 2 ? (
            <View style={{ padding: 24, gap: 8 }}>
              <T variant="small" center>Search anywhere in the world. Pick a result to see which roads around it you’ve explored, then navigate there or plan an exploration route.</T>
            </View>
          ) : undefined
        }
        renderItem={({ item }) => {
          const where = [item.detail, item.distance != null ? `${fmtKm(item.distance)} away` : null].filter(Boolean).join(' · ');
          return (
            <Pressable onPress={() => choose(item)} accessibilityRole="button" accessibilityLabel={`Go to ${item.name}${where ? `, ${where.replace(' · ', ', ')}` : ''}${item.close ? '. Similar name' : ''}`} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, gap: 14 }, pressed && { backgroundColor: t.cardAlt }]}>
              <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: t.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={iconFor(item.kind)} size={18} color={t.primary} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T style={{ fontWeight: '600' }} numberOfLines={2}>{item.name}</T>
                {where ? <T variant="small" numberOfLines={3}>{where}</T> : null}
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

function Try({ label, onPress }: { label: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: radius.pill, borderWidth: 1, borderColor: t.border, backgroundColor: t.card }, pressed && { opacity: 0.7 }]}>
      <T variant="small" style={{ fontWeight: '800', color: t.text }}>{label}</T>
    </Pressable>
  );
}

function iconFor(kind: string): any {
  if (/beach|bay|coast/.test(kind)) return 'umbrella';
  if (/waterfall|water|river|lake/.test(kind)) return 'water';
  if (/lookout|viewpoint|peak|hill|mountain/.test(kind)) return 'triangle';
  if (/park|forest|wood|reserve|garden/.test(kind)) return 'leaf';
  if (/town|city|village|suburb|hamlet|locality/.test(kind)) return 'business';
  if (/house|residential|street|road/.test(kind)) return 'home';
  return 'location';
}
