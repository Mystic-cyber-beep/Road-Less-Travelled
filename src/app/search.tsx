import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BigRow, Divider, T } from '../components/ui';
import { LonLat, haversine } from '../core/geo';
import { dietWords, partHead } from '../core/eat';
import { NEAR, readAsked } from '../core/nearWords';
import { useFoodNeeds } from '../components/FoodNeeds';
import { fmtKm } from '../core/units';
import { SearchHelp } from '../components/SearchHelp';
import { usePlaceSearch } from '../hooks/usePlaceSearch';
import { getHere, noLocationReason } from '../services/exploreActions';
import { OwnPlace, OwnPlaces, ownPlaces, setOwnPlace } from '../services/ownPlaces';
import { searchCatalogue } from '../services/catalogue';
import { FoundPlace, whereIs } from '../services/placeSearch';
import { lookingAway, mapState } from '../state/mapState';
import { store, toast } from '../state/store';
import { radius, useTheme } from '../theme';

/** Choosing sets where the map looks. Directions only ever start from the button on the next screen. */
export default function SearchScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  // sent here by a list that hadn't got it
  const { from } = useLocalSearchParams<{ from?: string }>();
  const [q, setQ] = useState(from ?? '');
  const me = mapState.userPos;
  // where the map is, once it has been somewhere (it starts out showing the whole world)
  const [here, setHere] = useState<LonLat | null>(me);
  /** choosing where home or work is */
  const [setting, choosing] = useState<'home' | 'work' | null>(null), [own, setOwn] = useState<OwnPlaces>({});
  // somewhere to eat: round them, unless the map is looking somewhere they aren't
  const at = me ?? here, eating = useMemo(() => !setting && !!readAsked(q).near?.what.eat, [q, setting]), away = eating && lookingAway(at, mapState);
  const { found, state, note, asked, needs, press, justChanged } = usePlaceSearch(q, { me: at, near: away ? mapState.center : at ?? (mapState.zoom >= 4 ? mapState.center : null), round: away, things: !setting });
  const [set] = useFoodNeeds(), was = useRef(set);
  useEffect(() => { if (was.current !== set) { was.current = set; if (eating) press(); } }, [set]); // changed in Profile, and back here
  useEffect(() => { ownPlaces().then(setOwn); }, []);
  const saveOwn = async (p: { lonlat: LonLat; detail: string }) => {
    const which = setting!;
    try { setOwn(await setOwnPlace(which, p)); toast(`${NAMED[which]} is saved on this phone`, 'checkmark-circle'); } catch { toast('That couldn’t be saved', 'alert-circle'); }
    choosing(null); setQ('');
  };
  const hereIsIt = async () => { const p = await getHere(); if (p) saveOwn({ lonlat: p, detail: 'Where you were when you saved it' }); else toast(await noLocationReason(), 'alert-circle'); };
  const askOwn = (which: 'home' | 'work') => { choosing(which); setQ(''); };
  const search = (text: string) => { setQ(text); press(); };
  const choose = (p: FoundPlace) => {
    if (justChanged()) return;
    if (setting) { saveOwn({ lonlat: p.lonlat, detail: [p.name, p.detail].filter(Boolean).join(', ') }); return; }
    go(p);
  };
  const go = (p: Pick<FoundPlace, 'name' | 'lonlat'> & Partial<Pick<FoundPlace, 'detail' | 'bbox' | 'id' | 'osm' | 'eats'>>) => {
    store.set({ destination: { name: p.name, detail: p.detail ?? '', lonlat: p.lonlat, bbox: p.bbox, ...(p.eats && p.id ? { eat: { id: p.osm ? `osm:${p.osm.type[0].toLowerCase()}${p.osm.id}` : p.id, eats: p.eats } } : {}) } });
    if (from) router.dismissTo('/'); else router.back();
  };
  // before anything is typed: a few checked places close by, one of each kind
  useEffect(() => { if (!me) getHere({ ask: false }).then((p) => p && setHere(p)).catch(() => {}); }, []);
  const near = useMemo(() => {
    if (!here) return [];
    const kinds = new Set<string>();
    return searchCatalogue({ tier: 'verified', near: here, kinds: ['beach', 'lookout', 'garden', 'waterfall', 'reserve'] }, 200).filter((p) => p.distance != null && p.distance < 60_000 && !!p.name && !kinds.has(p.kind) && !!kinds.add(p.kind)).slice(0, 3);
  }, [here]);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg, paddingTop: insets.top + 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: 12, gap: 8 }}>
        <Pressable onPress={() => { if (setting) { choosing(null); setQ(''); } else router.back(); }} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back" style={{ padding: 6 }}>
          <Ionicons name="arrow-back" size={24} color={t.text} />
        </Pressable>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: t.card, borderRadius: radius.pill, paddingHorizontal: 16, minHeight: 50, borderWidth: 1, borderColor: t.border, gap: 8 }}>
          <Ionicons name="search" size={20} color={t.muted} />
          <TextInput
            autoFocus
            value={q}
            onChangeText={setQ}
            onSubmitEditing={() => { Keyboard.dismiss(); if (q.trim().length > 1 && (state !== 'done' || !found.list.length)) press(); }}
            placeholder={setting ? `Address of ${setting}` : 'Place, address, petrol, toilets…'}
            placeholderTextColor={t.muted}
            accessibilityLabel="Search a place or address"
            autoCorrect={false}
            returnKeyType="search"
            maxFontSizeMultiplier={1.4}
            style={{ flex: 1, minWidth: 0, color: t.text, fontSize: 17, paddingVertical: 8 }}
          />
          {state === 'busy' ? <ActivityIndicator color={t.primary} accessibilityLabel="Searching" /> : q ? (
            <Pressable onPress={() => setQ('')} hitSlop={12} accessibilityRole="button" accessibilityLabel="Clear search"><Ionicons name="close-circle" size={20} color={t.muted} /></Pressable>
          ) : null}
        </View>
      </View>
      <SearchHelp pad={20} note={note} offline={state === 'offline'} spellings={found.spellings} onRetry={press} onSpelling={search} />
      <FlatList
        style={{ marginTop: 12 }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        keyboardShouldPersistTaps="handled"
        data={found.list}
        keyExtractor={(p) => p.id}
        ItemSeparatorComponent={() => <View style={{ marginLeft: 64 }}><Divider /></View>}
        ListHeaderComponent={eating && state !== 'busy' ? (
          <Pressable testID="eat-needs" onPress={() => router.push({ pathname: '/settings/[page]', params: { page: 'food' } })} accessibilityRole="button" accessibilityLabel={set.length ? `What you can eat: ${dietWords(set)}. Change` : 'Vegan, gluten-free, no nuts? Set it once'}
            style={({ pressed }) => [{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20 }, pressed && { opacity: 0.6 }]}>
            <Ionicons name="options-outline" size={20} color={t.primary} /><T style={{ flex: 1, fontWeight: '700' }}>{set.length ? cap(dietWords(set)) : 'Vegan, gluten-free, no nuts?'}</T><T variant="small" color={t.primary} style={{ fontWeight: '800' }}>{set.length ? 'Change' : 'Set'}</T>
          </Pressable>
        ) : undefined}
        ListEmptyComponent={
          setting && q.trim().length < 2 ? (
            <View style={{ paddingHorizontal: 20, paddingTop: 8, gap: 6 }}>
              <T style={{ fontFamily: 'Barlow_700Bold', fontSize: 30, lineHeight: 34 }}>{setting === 'home' ? 'Where is home?' : 'Where do you work?'}</T>
              <T>It’s saved on this phone only. The address you type goes to the map search, like any other search.</T>
              <BigRow icon="locate" title="Where I am now" sub="Not sent to anybody" onPress={hereIsIt} />
            </View>
          ) : asked.own && !setting ? <Own which={asked.own} p={own[asked.own]} at={at} onGo={go} onSet={askOwn} onForget={async (w) => { try { setOwn(await setOwnPlace(w, null)); setQ(''); toast(`${NAMED[w]} is forgotten`); } catch { toast('That couldn’t be changed', 'alert-circle'); } }} />
          : q.trim().length < 2 ? (
            <View style={{ paddingHorizontal: 20, paddingTop: 8, gap: 6 }}>
              <T style={{ fontFamily: 'Barlow_700Bold', fontSize: 30, lineHeight: 34 }}>Where would you love to go?</T>
              <T>Anywhere in the world. We’ll show you the roads around it you’ve been down, and the way there.</T>
              <BigRow testID="search-eat" icon="restaurant" title="Where can I eat?" onPress={() => { Keyboard.dismiss(); setQ('Where can I eat?'); }} />
              {(['home', 'work'] as const).map((w) => own[w] ? <BigRow key={w} icon={OWN_ICON[w]} title={NAMED[w]} sub={awayFrom(at, own[w]!.lonlat)} onPress={() => go({ name: NAMED[w], lonlat: own[w]!.lonlat, detail: own[w]!.detail })} /> : null)}
              {own.home ? null : <BigRow icon="home" title="Add home" sub="Then type “home” to go there" onPress={() => askOwn('home')} />}
              {near.length ? <T variant="label" style={{ marginTop: 14 }}>Not far from you</T> : null}
              {near.map((p) => <BigRow key={p.id} icon={iconFor(p.kind)} title={p.name!} sub={p.distance != null ? `${fmtKm(p.distance)} away` : undefined} onPress={() => go({ name: p.name!, lonlat: p.lonlat })} />)}
              <T variant="label" style={{ marginTop: 14 }}>Not sure where?</T>
              <BigRow icon="time" title="Tell us how long you’ve got" onPress={() => router.push('/how-long')} />
              <BigRow icon="footsteps" title="A street you’ve never been down" onPress={() => router.push('/new-street')} />
            </View>
          ) : undefined
        }
        renderItem={({ item, index }) => {
          const head = item.part && item.part !== found.list[index - 1]?.part ? partHead(item.part, needs) : null;
          const where = whereIs(item, item.distance != null ? `${fmtKm(item.distance)} away` : null);
          const row = (
            <Pressable onPress={() => choose(item)} accessibilityRole="button" accessibilityLabel={`Go to ${item.name}${where ? `, ${where.replace(/ · /g, ', ')}` : ''}${item.close ? '. Similar name' : ''}${item.part === 'ask' ? '. Doesn’t say. Ring first' : ''}${item.part && item.part !== 'named' && needs.includes('nuts') ? '. Ask them about nuts' : ''}`} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, gap: 14 }, pressed && { backgroundColor: t.cardAlt }]}>
              <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: t.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={item.saved ? 'pin' : item.near ? nearIcon(item.kind) : iconFor(item.kind)} size={18} color={t.primary} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T style={{ fontWeight: '600' }} numberOfLines={3}>{item.name}</T>
                {where ? <T variant="small" numberOfLines={3}>{where}</T> : null}
                {item.says ? <T variant="small" color={t.text}>{item.says}</T> : null}
              </View>
            </Pressable>
          );
          return head ? <View testID={`eat-${item.part}`}><T header variant="displaySm" style={{ paddingHorizontal: 20, paddingTop: index ? 22 : 8, paddingBottom: 4 }}>{head}</T>{row}</View> : row;
        }}
      />
    </View>
  );
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const NAMED = { home: 'Home', work: 'Work' } as const, OWN_ICON = { home: 'home', work: 'briefcase' } as const;
const awayFrom = (at: LonLat | null, p: LonLat) => (at ? `${fmtKm(haversine(at, p))} away` : undefined);
const nearIcon = (kind: string): any => NEAR.find((k) => k.id === kind)?.icon ?? 'location';
/** "home" or "work" was typed: the way there, or the place to say where it is. */
function Own({ which, p, at, onGo, onSet, onForget }: { which: 'home' | 'work'; p?: OwnPlace; at: LonLat | null; onGo: (p: { name: string; lonlat: LonLat; detail: string }) => void; onSet: (w: 'home' | 'work') => void; onForget: (w: 'home' | 'work') => void }) {
  return (
    <View style={{ paddingHorizontal: 20, paddingTop: 8 }}>
      {p ? <>
        <BigRow icon={OWN_ICON[which]} title={NAMED[which]} sub={[p.detail, awayFrom(at, p.lonlat)].filter(Boolean).join(' · ')} onPress={() => onGo({ name: NAMED[which], lonlat: p.lonlat, detail: p.detail })} />
        <BigRow icon="create-outline" title={`Change ${which}`} onPress={() => onSet(which)} />
        <BigRow icon="trash-outline" title={`Forget ${which}`} right={null} onPress={() => onForget(which)} />
      </> : <BigRow icon={OWN_ICON[which]} title={`Add ${which}`} sub="Saved on this phone only" onPress={() => onSet(which)} />}
    </View>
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
