import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Modal, Pressable, TextInput, View } from 'react-native';
import { usePlaceSearch } from '../hooks/usePlaceSearch';
import { asFeedPlace, feedLookUp, recentFeedPlaces, rememberFeedPlace } from '../services/feedPlaces';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FeedPlace, FeedScope, RegionNode, allCountries, placeOptions, regionShortcuts, scopeFromKey, scopeKey } from '../core/postRegions';
import { Place as Found } from '../services/geocode';
import { radius, useTheme } from '../theme';
import { called } from '../core/placeMatch';
import { SearchHelp } from './SearchHelp';
import { Input, Row, T } from './ui';
import { CloseWithPage, useWords } from './CloseWithPage';

/** The map's results that can be a destination for the feed, each name and region once. */
const destinations = (list: Found[]) => { const seen = new Set<string>(); return list.filter((p) => { const f = asFeedPlace(p), k = f && `${f.name}|${f.sub}`; return !!k && !seen.has(k) && !!seen.add(k); }); };

const NEARBY_KM = [25, 50, 100, 250];

/**
 * Choose where the feed shows posts from: All world, Nearby (with a distance), or a country, then
 * a state/province/region, then a destination; or search them by name. Only places with posts are
 * listed for drilling down; any country can be searched (it shows an honest empty feed).
 */
export function FeedLocationPicker({ visible, scope, nodes, countries, onPick, onClose }: {
  visible: boolean; scope: FeedScope; nodes: Map<string, RegionNode>; countries: string[];
  onPick: (s: FeedScope) => void; onClose: () => void;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState('');
  useWords(visible && !!q.trim());
  const [at, setAt] = useState<string | null>(null);
  const node = at ? nodes.get(at) : null;
  const rows = useMemo(() => {
    if (q.trim()) return placeOptions(nodes, q, 60, true).map((o) => ({ key: o.key, name: o.name, sub: o.sub, count: o.count, drill: false }));
    const keys = node ? node.children : countries;
    const withPosts = keys.map((k) => nodes.get(k)!).filter(Boolean).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .map((n) => ({ key: n.key, name: n.name, sub: n.level === 'country' ? 'Country' : n.level === 'admin' ? 'State, province or region' : 'Destination', count: n.count, drill: n.children.length > 0 }));
    if (node) return withPosts;
    // then every other country and territory, A–Z: choosable with no posts (an honest empty feed)
    return [...withPosts, { key: '__all', name: '', sub: '', count: 0, drill: false },
      ...allCountries(nodes).filter((c) => !c.count).map((c) => ({ key: c.code, name: c.name, sub: 'Country · no posts yet', count: 0, drill: false }))];
  }, [q, node, nodes, countries]);
  const pick = (s: FeedScope) => { onPick(s); setQ(''); setAt(null); onClose(); };
  const current = scopeKey(scope);
  const Row_ = ({ icon, title, sub, count, on, onPress, drill, label }: { icon: any; title: string; sub?: string; count?: number; on?: boolean; onPress: () => void; drill?: boolean; label?: string }) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!on }} accessibilityLabel={label ?? title}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 4, borderBottomWidth: 1, borderColor: t.border }}>
      <Ionicons name={icon} size={20} color={on ? t.primary : t.muted} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T style={{ fontWeight: '800' }} numberOfLines={1}>{title}</T>
        {sub ? <T variant="small" numberOfLines={1}>{sub}</T> : null}
      </View>
      {count != null ? <T variant="small" style={{ fontWeight: '700' }}>{count === 0 ? 'no posts' : count === 1 ? '1 post' : `${count} posts`}</T> : null}
      {on ? <Ionicons name="checkmark-circle" size={20} color={t.primary} /> : drill ? <Ionicons name="chevron-forward" size={18} color={t.muted} /> : null}
    </Pressable>
  );
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      {visible ? <CloseWithPage onClose={onClose} /> : null}
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
      <View style={{ maxHeight: '85%', backgroundColor: t.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: insets.bottom + 16, gap: 10 }}>
        <Row gap={8}>
          {at && !q ? (
            <Pressable onPress={() => setAt(node?.parent ?? null)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
              <Ionicons name="arrow-back" size={22} color={t.text} />
            </Pressable>
          ) : null}
          <T variant="displaySm" style={{ flex: 1 }}>{at && !q ? node?.name : 'Show posts from'}</T>
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close place picker"><Ionicons name="close" size={24} color={t.muted} /></Pressable>
        </Row>
        <T variant="small">Posts are placed by the public place they’re about, never by where the explorer lives or posted from.</T>
        <Input placeholder="Filter countries and regions" value={q} onChangeText={setQ} accessibilityLabel="Search a country, region or destination" autoCorrect={false} />
        <FlatList data={rows} keyExtractor={(r) => r.key} keyboardShouldPersistTaps="handled" initialNumToRender={20}
          ListHeaderComponent={!q && !at ? (
            <View>
              <Row_ icon="earth" title="Everywhere" sub="Every approved post, newest first" on={scope.kind === 'all'} onPress={() => pick({ kind: 'all' })} />
              <Row_ icon="navigate" title="Nearby" sub="Close to where this phone is (uses location on this phone only)" on={scope.kind === 'nearby'} onPress={() => pick({ kind: 'nearby', km: scope.kind === 'nearby' ? scope.km : 50 })} />
              {scope.kind === 'nearby' ? (
                <Row gap={8} style={{ paddingVertical: 8, flexWrap: 'wrap' }}>
                  {NEARBY_KM.map((km) => (
                    <Pressable key={km} onPress={() => pick({ kind: 'nearby', km })} accessibilityRole="button" accessibilityState={{ selected: scope.km === km }}
                      style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: scope.km === km ? t.primary : t.cardAlt }}>
                      <T variant="small" style={{ fontWeight: '800', color: scope.km === km ? t.primaryText : t.text }}>{km} km</T>
                    </Pressable>
                  ))}
                </Row>
              ) : null}
              <T variant="eyebrow" style={{ marginTop: 12 }}>Countries with posts</T>
            </View>
          ) : at && !q && node ? (
            <Row_ icon="albums-outline" title={`All of ${node.name}`} count={node.count} on={current === node.key} onPress={() => pick(scopeFromKey(node.key))} label={`Show all of ${node.name}`} />
          ) : undefined}
          ListEmptyComponent={<T variant="small" style={{ paddingVertical: 12 }}>{q ? 'No country, region or destination with that name. Check the spelling, or close this and search any place in the bar above.' : 'No posts with a known region yet.'}</T>}
          renderItem={({ item }) => item.key === '__all' ? <T variant="eyebrow" style={{ marginTop: 14 }}>All countries and territories</T> : (
            <Row_ icon={item.drill ? 'folder-open-outline' : 'location-outline'} title={item.name} sub={item.sub} count={item.count} on={current === item.key} drill={item.drill}
              onPress={() => (item.drill ? setAt(item.key) : pick(scopeFromKey(item.key)))} label={item.drill ? `${item.name}: choose a region` : `Show posts from ${item.name}`} />
          )} />
      </View>
    </Modal>
  );
}

/**
 * The feed's search bar, always on show: type any town, landmark, state or country in the world
 * (Victor Harbor, Florence, Ubud, Italy…) and pick a real place, with or without posts. Under it:
 * Everywhere, Nearby, recently chosen places and Browse countries. Places with posts come up at once
 * from the phone; the map search adds everywhere else (only the typed text is sent).
 */
export function FeedSearch({ scope, crumbs, count, nodes, onChange, onBrowse }: {
  scope: FeedScope; crumbs: string[]; count: number; nodes: Map<string, RegionNode>;
  onChange: (s: FeedScope) => void; onBrowse: () => void;
}) {
  const t = useTheme();
  const [q, setQ] = useState('');
  useWords(!!q.trim());
  const [recent, setRecent] = useState<FeedPlace[]>([]);
  useEffect(() => { recentFeedPlaces().then(setRecent).catch(() => {}); }, [scope]);
  const local = useMemo(() => (q.trim() ? placeOptions(nodes, q, 6) : []), [q, nodes]);
  // the same search as everywhere else, except that it never says where the person is
  const search = usePlaceSearch(q, { ask: feedLookUp, tidy: destinations, mine: (p) => !!asFeedPlace(p), known: called(q, local.map((o) => o.name)) });
  const { state } = search;
  const found = search.found.list.slice(0, 10).flatMap((p) => { const f = asFeedPlace(p); return f ? [{ f, saved: !!p.saved }] : []; });
  const choose = (s: FeedScope) => {
    Keyboard.dismiss(); // or it stays up over the posts
    onChange(s); setQ('');
    if (s.kind === 'place') rememberFeedPlace(s).then(() => recentFeedPlaces().then(setRecent)).catch(() => {});
  };
  const chip = (label: string, on: boolean, onPress: () => void, icon?: any, a11y?: string) => (
    <Pressable key={label} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={a11y ?? label}
      style={{ minHeight: 44, paddingHorizontal: 14, paddingVertical: 4, flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: radius.pill, backgroundColor: on ? t.primary : t.card, borderWidth: 1, borderColor: on ? t.primary : t.border }}>
      {icon ? <Ionicons name={icon} size={14} color={on ? t.primaryText : t.muted} /> : null}
      <T variant="small" style={{ fontWeight: '800', color: on ? t.primaryText : t.text }} numberOfLines={1}>{label}</T>
    </Pressable>
  );
  const row = (key: string, icon: any, title: string, sub: string, onPress: () => void, count?: number) => (
    <Pressable key={key} onPress={onPress} accessibilityRole="button" accessibilityLabel={`Show posts from ${title}${sub ? `, ${sub}` : ''}`}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 4 }, pressed && { opacity: 0.7 }]}>
      <Ionicons name={icon} size={18} color={t.primary} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T style={{ fontWeight: '800' }} numberOfLines={3}>{title}</T>
        {sub ? <T variant="small" numberOfLines={3}>{sub}</T> : null}
      </View>
      {count != null ? <T variant="small" style={{ fontWeight: '700' }}>{count === 0 ? 'no posts yet' : count === 1 ? '1 post' : `${count} posts`}</T> : null}
    </Pressable>
  );
  const typing = q.trim().length > 0;
  const placeKey = scope.kind === 'place' ? scopeKey(scope) : null;
  return (
    <View style={{ gap: 8 }}>
      <View style={{ marginHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, minHeight: 50, borderRadius: radius.pill, backgroundColor: t.card, borderWidth: 1.5, borderColor: typing ? t.primary : t.border }}>
        <Ionicons name="search" size={20} color={t.muted} />
        <TextInput value={q} onChangeText={setQ} placeholder="Search any place" placeholderTextColor={t.muted} autoCorrect={false} autoComplete="off" spellCheck={false} returnKeyType="search" onSubmitEditing={search.press}
          accessibilityLabel="Search any place, city or country" style={{ flex: 1, minWidth: 0, fontSize: 16, color: t.text, paddingVertical: 10 }} maxFontSizeMultiplier={1.4} />
        {state === 'busy' ? <ActivityIndicator color={t.primary} /> : null}
        {typing ? (
          <Pressable onPress={() => setQ('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search"><Ionicons name="close-circle" size={22} color={t.muted} /></Pressable>
        ) : null}
      </View>
      {typing ? (
        <View style={{ marginHorizontal: 16, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.md, backgroundColor: t.card, borderWidth: 1, borderColor: t.border }}>
          <SearchHelp offline={state === 'offline'} onRetry={search.press} onSpelling={(x) => { setQ(x); search.press(); }} spellings={search.found.spellings}
            note={state === 'offline' && local.length && !found.length ? 'Can’t reach the map search. These come from posts and countries already on this phone.' : search.note && local.length && state === 'done' ? `Nothing called exactly “${q.trim()}”. Is it one of these?` : search.note} />
          {local.map((o) => row(`l:${o.key}`, o.level === 'country' ? 'flag-outline' : 'albums-outline', o.name, o.sub, () => choose(scopeFromKey(o.key)), o.count))}
          {found.filter(({ f }) => !local.some((o) => o.name === f.name && o.level === 'country' && f.level === 'country'))
            .map(({ f, saved }) => row(`f:${f.name}|${f.sub}|${f.lonlat.join(',')}`, saved ? 'bookmark-outline' : f.level === 'country' ? 'flag-outline' : f.level === 'admin' ? 'map-outline' : 'location-outline', f.name, saved ? ['In My Pins', f.sub].filter(Boolean).join(' · ') : f.sub, () => { if (!search.justChanged()) choose(f); }))}
          {state === 'busy' && !found.length ? <T variant="small" style={{ paddingVertical: 10 }}>Searching the map…</T> : null}
          <T variant="small" color={t.muted} style={{ paddingVertical: 6 }}>Places from OpenStreetMap. Only what you type is sent to the map search, never your location.</T>
        </View>
      ) : (
        <>
          <Row gap={6} style={{ marginHorizontal: 16 }}>
            <Ionicons name={scope.kind === 'all' ? 'earth' : scope.kind === 'nearby' ? 'navigate' : 'location'} size={16} color={t.primary} />
            <T variant="small" style={{ flex: 1, fontWeight: '700', color: t.text }} numberOfLines={2}>{scope.kind === 'all' ? 'Everywhere' : crumbs.join(' › ')} · {count === 1 ? '1 post' : `${count} posts`}</T>
          </Row>
          <FlatList horizontal data={['all', 'nearby', ...recent.map((r) => `r:${scopeKey(r)}`), 'browse']} keyExtractor={(k) => k} showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }} keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => item === 'all' ? chip('Everywhere', scope.kind === 'all', () => onChange({ kind: 'all' }), 'earth')
              : item === 'nearby' ? chip('Nearby', scope.kind === 'nearby', () => onChange({ kind: 'nearby', km: scope.kind === 'nearby' ? scope.km : 50 }), 'navigate')
              : item === 'browse' ? chip('My state or a region', false, onBrowse, 'list')
              : (() => { const r = recent.find((x) => `r:${scopeKey(x)}` === item)!; return chip(r.name, placeKey === scopeKey(r), () => choose(r), 'time-outline', `Recent: ${r.name}, ${r.sub}`); })()} />
        </>
      )}
    </View>
  );
}
