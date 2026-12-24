import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FeedScope, RegionNode, placeOptions, scopeFromKey, scopeKey } from '../core/postRegions';
import { radius, useTheme } from '../theme';
import { Input, Row, T } from './ui';

const NEARBY_KM = [25, 50, 100, 250];

/**
 * The feed's place filter, shown prominently above the posts: "Australia › South Australia ›
 * Fleurieu Peninsula", with Change and a clear (back to All world) button, plus quick chips for
 * All world, Nearby and the countries that have posts.
 */
export function FeedLocationBar({ scope, crumbs, count, countries, nodes, onChange, onEdit }: {
  scope: FeedScope; crumbs: string[]; count: number; countries: string[]; nodes: Map<string, RegionNode>;
  onChange: (s: FeedScope) => void; onEdit: () => void;
}) {
  const t = useTheme();
  const icon = scope.kind === 'all' ? 'earth' : scope.kind === 'nearby' ? 'navigate' : 'location';
  const key = scopeKey(scope);
  const chip = (label: string, on: boolean, onPress: () => void, a11y?: string) => (
    <Pressable key={label} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={a11y ?? label}
      style={{ height: 34, paddingHorizontal: 13, justifyContent: 'center', borderRadius: radius.pill, backgroundColor: on ? t.primary : t.card, borderWidth: 1, borderColor: on ? t.primary : t.border }}>
      <T variant="small" style={{ fontWeight: '800', color: on ? t.primaryText : t.text }}>{label}</T>
    </Pressable>
  );
  return (
    <View style={{ gap: 8 }}>
      <Pressable onPress={onEdit} accessibilityRole="button" accessibilityLabel={`Showing posts from ${crumbs.join(', ')}. Change place`}
        style={{ marginHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12, borderRadius: radius.md, backgroundColor: t.header }}>
        <Ionicons name={icon as any} size={22} color={t.cta} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T variant="small" style={{ color: t.headerMuted, fontWeight: '700' }}>Showing posts from</T>
          <T style={{ color: t.headerText, fontWeight: '800', fontSize: 17 }} numberOfLines={2}>{crumbs.join('  ›  ')}</T>
          <T variant="small" style={{ color: t.headerMuted }}>{count === 1 ? '1 post' : `${count} posts`}</T>
        </View>
        <View style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.pill, backgroundColor: t.cta }}>
          <T variant="small" style={{ color: t.ctaText, fontWeight: '800' }}>Change</T>
        </View>
        {scope.kind !== 'all' ? (
          <Pressable onPress={() => onChange({ kind: 'all' })} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear place filter: show all world">
            <Ionicons name="close-circle" size={24} color={t.headerMuted} />
          </Pressable>
        ) : null}
      </Pressable>
      <FlatList horizontal data={['all', 'nearby', ...countries]} keyExtractor={(k) => k} showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}
        renderItem={({ item }) => item === 'all' ? chip('All world', scope.kind === 'all', () => onChange({ kind: 'all' }))
          : item === 'nearby' ? chip('Nearby', scope.kind === 'nearby', () => onChange({ kind: 'nearby', km: scope.kind === 'nearby' ? scope.km : 50 }))
          : chip(nodes.get(item)?.name ?? item, key === item, () => onChange(scopeFromKey(item)), `Only ${nodes.get(item)?.name ?? item}`)} />
    </View>
  );
}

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
    return keys.map((k) => nodes.get(k)!).filter(Boolean).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .map((n) => ({ key: n.key, name: n.name, sub: n.level === 'country' ? 'Country' : n.level === 'admin' ? 'State, province or region' : 'Destination', count: n.count, drill: n.children.length > 0 }));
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
        <Input placeholder="Search a country, region or destination" value={q} onChangeText={setQ} accessibilityLabel="Search a country, region or destination" autoCorrect={false} />
        <FlatList data={rows} keyExtractor={(r) => r.key} keyboardShouldPersistTaps="handled" initialNumToRender={20}
          ListHeaderComponent={!q && !at ? (
            <View>
              <Row_ icon="earth" title="All world" sub="Every approved post, newest first" on={scope.kind === 'all'} onPress={() => pick({ kind: 'all' })} />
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
          renderItem={({ item }) => (
            <Row_ icon={item.drill ? 'folder-open-outline' : 'location-outline'} title={item.name} sub={item.sub} count={item.count} on={current === item.key} drill={item.drill}
              onPress={() => (item.drill ? setAt(item.key) : pick(scopeFromKey(item.key)))} label={item.drill ? `${item.name}: choose a region` : `Show posts from ${item.name}`} />
          )} />
      </View>
    </Modal>
  );
}
