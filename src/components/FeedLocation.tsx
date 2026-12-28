import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Modal, Pressable, TextInput, View } from 'react-native';
import { recentFeedPlaces, rememberFeedPlace, searchFeedPlaces } from '../services/feedPlaces';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FeedPlace, FeedScope, RegionNode, allCountries, placeOptions, regionShortcuts, scopeFromKey, scopeKey } from '../core/postRegions';
import { radius, useTheme } from '../theme';
import { Input, Row, T } from './ui';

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
  const [at, setAt] = useState<string | null>(null);
  const node = at ? nodes.get(at) : null;
  const rows = useMemo(() => {
    if (q.trim()) return placeOptions(nodes, q).map((o) => ({ key: o.key, name: o.name, sub: o.sub, count: o.count, drill: false }));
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
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={onClose} accessibilityLabel="Close" />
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
              <Row_ icon="earth" title="Worldwide" sub="Every approved post, newest first" on={scope.kind === 'all'} onPress={() => pick({ kind: 'all' })} />
              <Row_ icon="navigate" title="Nearby" sub="Close to where this phone is (uses location on this phone only)" on={scope.kind === 'nearby'} onPress={() => pick({ kind: 'nearby', km: scope.kind === 'nearby' ? scope.km : 50 })} />
              {scope.kind === 'nearby' ? (
                <Row gap={8} style={{ paddingVertical: 8, flexWrap: 'wrap' }}>
                  {NEARBY_KM.map((km) => (
                    <Pressable key={km} onPress={() => pick({ kind: 'nearby', km })} accessibilityRole="button" accessibilityState={{ selected: scope.km === km }}
                      style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: scope.km === km ? t.primary : t.cardAlt }}>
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
          ListEmptyComponent={<T variant="small" style={{ paddingVertical: 12 }}>{q ? 'No country, region or destination with that name yet. Try another spelling.' : 'No posts with a known region yet.'}</T>}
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
 * Worldwide, Nearby, recently chosen places and Browse countries. Places with posts come up at once
 * from the phone; the map search adds everywhere else (only the typed text is sent).
 */
export function FeedSearch({ scope, crumbs, count, nodes, onChange, onBrowse }: {
  scope: FeedScope; crumbs: string[]; count: number; nodes: Map<string, RegionNode>;
  onChange: (s: FeedScope) => void; onBrowse: () => void;
}) {
  const t = useTheme();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<FeedPlace[]>([]);
  const [state, setState] = useState<'idle' | 'busy' | 'offline'>('idle');
  const [recent, setRecent] = useState<FeedPlace[]>([]);
  const [retry, setRetry] = useState(0);
  const seq = useRef(0);
  useEffect(() => { recentFeedPlaces().then(setRecent).catch(() => {}); }, [scope]);
  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) { setFound([]); setState('idle'); return; }
    const my = ++seq.current;
    setState('busy');
    const timer = setTimeout(() => {
      searchFeedPlaces(text)
        .then((r) => { if (my === seq.current) { setFound(r); setState('idle'); } })
        .catch(() => { if (my === seq.current) { setFound([]); setState('offline'); } });
    }, 400);
    return () => clearTimeout(timer);
  }, [q, retry]);
  const local = useMemo(() => (q.trim() ? placeOptions(nodes, q, 6) : []), [q, nodes]);
  const regions = useMemo(() => regionShortcuts(nodes), [nodes]);
  const choose = (s: FeedScope) => {
    Keyboard.dismiss(); // or it stays up over the posts
    onChange(s); setQ('');
    if (s.kind === 'place') rememberFeedPlace(s).then(() => recentFeedPlaces().then(setRecent)).catch(() => {});
  };
  const chip = (label: string, on: boolean, onPress: () => void, icon?: any, a11y?: string) => (
    <Pressable key={label} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={a11y ?? label}
      style={{ height: 34, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: radius.pill, backgroundColor: on ? t.primary : t.card, borderWidth: 1, borderColor: on ? t.primary : t.border }}>
      {icon ? <Ionicons name={icon} size={14} color={on ? t.primaryText : t.muted} /> : null}
      <T variant="small" style={{ fontWeight: '800', color: on ? t.primaryText : t.text }} numberOfLines={1}>{label}</T>
    </Pressable>
  );
  const row = (key: string, icon: any, title: string, sub: string, onPress: () => void, count?: number) => (
    <Pressable key={key} onPress={onPress} accessibilityRole="button" accessibilityLabel={`Show posts from ${title}${sub ? `, ${sub}` : ''}`}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 4 }, pressed && { opacity: 0.7 }]}>
      <Ionicons name={icon} size={18} color={t.primary} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T style={{ fontWeight: '800' }} numberOfLines={1}>{title}</T>
        {sub ? <T variant="small" numberOfLines={1}>{sub}</T> : null}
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
        <TextInput value={q} onChangeText={setQ} placeholder="Search any place, city or country" placeholderTextColor={t.muted} autoCorrect={false} autoComplete="off" spellCheck={false} returnKeyType="search"
          accessibilityLabel="Search any place, city or country" style={{ flex: 1, fontSize: 16, color: t.text, paddingVertical: 10 }} />
        {state === 'busy' ? <ActivityIndicator color={t.primary} /> : null}
        {typing ? (
          <Pressable onPress={() => setQ('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search"><Ionicons name="close-circle" size={22} color={t.muted} /></Pressable>
        ) : null}
      </View>
      {typing ? (
        <View style={{ marginHorizontal: 16, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.md, backgroundColor: t.card, borderWidth: 1, borderColor: t.border }}>
          {local.map((o) => row(`l:${o.key}`, o.level === 'country' ? 'flag-outline' : 'albums-outline', o.name, o.sub, () => choose(scopeFromKey(o.key)), o.count))}
          {found.filter((f) => !local.some((o) => o.name === f.name && o.level === 'country' && f.level === 'country'))
            .map((f) => row(`f:${f.name}|${f.sub}|${f.lonlat.join(',')}`, f.level === 'country' ? 'flag-outline' : f.level === 'admin' ? 'map-outline' : 'location-outline', f.name, f.sub, () => choose(f)))}
          {state === 'busy' && !found.length ? <T variant="small" style={{ paddingVertical: 10 }}>Searching the map…</T> : null}
          {state === 'offline' ? (
            <Row gap={8} style={{ paddingVertical: 8 }}>
              <T variant="small" style={{ flex: 1 }}>Can’t reach the map search. Countries and places that already have posts still work.</T>
              <Pressable onPress={() => setRetry((n) => n + 1)} accessibilityRole="button" hitSlop={8}><T variant="small" style={{ fontWeight: '800', color: t.primary }}>Retry</T></Pressable>
            </Row>
          ) : null}
          {state === 'idle' && q.trim().length >= 2 && !found.length && !local.length ? <T variant="small" style={{ paddingVertical: 10 }}>No place with that name found. Try another spelling, or add the country.</T> : null}
          <T variant="small" color={t.muted} style={{ paddingVertical: 6 }}>Places from OpenStreetMap. Only what you type is sent to the map search, never your location.</T>
        </View>
      ) : (
        <>
          <Row gap={6} style={{ marginHorizontal: 16 }}>
            <Ionicons name={scope.kind === 'all' ? 'earth' : scope.kind === 'nearby' ? 'navigate' : 'location'} size={16} color={t.primary} />
            <T variant="small" style={{ flex: 1, fontWeight: '700', color: t.text }} numberOfLines={2}>{scope.kind === 'all' ? 'Worldwide' : crumbs.join(' › ')} · {count === 1 ? '1 post' : `${count} posts`}</T>
          </Row>
          <FlatList horizontal data={['all', 'nearby', ...recent.map((r) => `r:${scopeKey(r)}`), 'browse']} keyExtractor={(k) => k} showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }} keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => item === 'all' ? chip('Worldwide', scope.kind === 'all', () => onChange({ kind: 'all' }), 'earth')
              : item === 'nearby' ? chip('Nearby', scope.kind === 'nearby', () => onChange({ kind: 'nearby', km: scope.kind === 'nearby' ? scope.km : 50 }), 'navigate')
              : item === 'browse' ? chip('Browse countries', false, onBrowse, 'list')
              : (() => { const r = recent.find((x) => `r:${scopeKey(x)}` === item)!; return chip(r.name, placeKey === scopeKey(r), () => choose(r), 'time-outline', `Recent: ${r.name}, ${r.sub}`); })()} />
          {regions.length ? (
            <View style={{ gap: 6 }}>
              <T variant="eyebrow" style={{ marginHorizontal: 16 }}>Regions with posts</T>
              <FlatList horizontal data={regions} keyExtractor={(n) => n.key} showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }} keyboardShouldPersistTaps="handled"
                renderItem={({ item: n }) => chip(`${n.name} · ${n.count}`, scopeKey(scope) === n.key, () => onChange(scopeFromKey(n.key)), n.level === 'country' ? 'flag-outline' : 'map-outline',
                  `Region: ${n.name}, ${n.count === 1 ? '1 post' : `${n.count} posts`}`)} />
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}
