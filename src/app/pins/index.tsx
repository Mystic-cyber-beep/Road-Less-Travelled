import { SHOW } from '../../config/release';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { PinPhoto, boardWhen } from '../../components/PinBoard';
import { Sheet } from '../../components/PinButton';
import { EmptyCard } from '../../components/EmptyCard';
import { Button, Row, T } from '../../components/ui';
import { createBoard, refreshPins, sortBoards, summarise, usePins } from '../../services/pins';
import { ScreenHeader } from '../../components/brand';
import { PinsMap } from '../../components/PinsMap';
import { APP_LABEL } from '../../core/linkImport';
import { usePendingImports } from '../../services/linkImports';
import { radius, useTheme } from '../../theme';
import { useTabClearance } from '../../components/tabBar';

/**
 * My Pins: every board as a photo cover with its name and count. One place for places you want
 * to go: Want to go, trips somewhere else, local ideas. Private to you.
 */
export default function PinsScreen({ asTab }: { asTab?: boolean } = {}) {
  const t = useTheme();
  const clear = useTabClearance();
  const { width } = useWindowDimensions();
  const s = usePins();
  const pending = usePendingImports();
  const [creating, setCreating] = useState(false);
  const [asMap, setAsMap] = useState(false);
  useFocusEffect(useCallback(() => { refreshPins().catch(() => {}); }, []));
  const boards = sortBoards(s).map((b) => summarise(s, b));
  const gap = 12, col = Math.floor((width - 32 - gap) / 2);
  const places = s.pins.length;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {asTab ? (
        <ScreenHeader eyebrow="Places you want to go" title="My Pins" seed={23}
          subtitle={boards.length ? `${boards.length} board${boards.length === 1 ? '' : 's'} · ${places} place${places === 1 ? '' : 's'} · private to you` : 'Private to you'} />
      ) : null}
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: asTab ? clear : 48, gap: 16 }}>
        {!asTab ? (
          <View style={{ gap: 4 }}>
            <T variant="eyebrow">Places you want to go</T>
            <T variant="small">{boards.length ? `${boards.length} board${boards.length === 1 ? '' : 's'} · ${places} place${places === 1 ? '' : 's'} · private to you` : 'Private to you'}</T>
          </View>
        ) : null}
        <Row gap={8}>
          <Button title="New board" icon="add" kind="cta" size="sm" style={{ flex: 1 }} onPress={() => setCreating(true)} />
          {/* with no boards yet, the card below offers it */}
          {s.ready && !boards.length ? null : <Button title="Add from link" icon="link" kind="secondary" size="sm" style={{ flex: 1 }} onPress={() => router.push('/add-link')} />}
          {places ? (
            <Pressable onPress={() => setAsMap(!asMap)} accessibilityRole="switch" accessibilityState={{ checked: asMap }} accessibilityLabel={asMap ? 'Show boards as a list' : 'Show all pins on a map'}
              style={{ width: 44, height: 44, borderRadius: radius.pill, backgroundColor: t.card, borderWidth: 1, borderColor: t.border, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={asMap ? 'grid-outline' : 'map-outline'} size={20} color={t.primary} />
            </Pressable>
          ) : null}
        </Row>
        {asMap ? <PinsMap pins={s.pins} width={width - 32} /> : null}
        {pending.length ? (
          <View style={{ gap: 8 }}>
            <T variant="eyebrow">{`Find the location · ${pending.length}`}</T>
            {pending.slice(0, 6).map((p) => (
              <Pressable key={p.id} onPress={() => router.push({ pathname: '/add-link', params: { pending: p.id } })} accessibilityRole="button"
                accessibilityLabel={`Find the location for ${p.link.name ?? `a link from ${APP_LABEL[p.link.app]}`}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: t.card, borderWidth: 1, borderColor: t.border }}>
                <Ionicons name="help-circle-outline" size={22} color={t.accentText} />
                <View style={{ flex: 1 }}>
                  <T style={{ fontWeight: '800' }} numberOfLines={1}>{p.link.name ?? `Saved from ${APP_LABEL[p.link.app]}`}</T>
                  <T variant="small" numberOfLines={1}>{p.note ?? p.link.url ?? 'Tap to confirm where it is'}</T>
                </View>
                <T variant="small" style={{ fontWeight: '800', color: t.primary }}>Find</T>
              </Pressable>
            ))}
          </View>
        ) : null}

        {!asMap && s.ready && !boards.length ? (
          <EmptyCard icon="bookmarks-outline" title="Pin places you want to go"
            text={`Tap Pin on any place${SHOW.community ? ', feed photo or shared route' : ''} to keep it on a board: a trip like “Bali 2027”, or “Local hidden gems”. When you’re ready, plan an outing straight from a board.`}
            action={<Row gap={8} style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
              <Button title="Find places" icon="compass-outline" kind="secondary" onPress={() => router.dismissTo('/(tabs)/discoveries')} />
              <Button title="Add from link" icon="link" kind="secondary" onPress={() => router.push('/add-link')} />
            </Row>} />
        ) : null}

        {!asMap && boards.length ? <T variant="eyebrow">{`Your boards · ${boards.length}`}</T> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap, display: asMap ? 'none' : 'flex' }}>
          {boards.map(({ board, count, cover }) => (
            <Pressable key={board.id} onPress={() => router.push(`/pins/${board.id}`)} accessibilityRole="button"
              accessibilityLabel={`${board.name}, ${count} pin${count === 1 ? '' : 's'}. Open the board`} style={{ width: col, gap: 6 }}>
              {cover ? (
                <PinPhoto pin={cover} width={col} height={Math.round(col * 1.15)} onPress={() => router.push(`/pins/${board.id}`)} />
              ) : (
                <View style={{ width: col, height: Math.round(col * 1.15), borderRadius: radius.md, backgroundColor: t.header, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 12 }}>
                  <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.headerText + '1F', alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name="pin-outline" size={22} color={t.headerText} />
                  </View>
                  <T variant="eyebrow" color={t.sage} center>No pins yet</T>
                </View>
              )}
              <View style={{ paddingHorizontal: 2 }}>
                <T style={{ fontFamily: 'Barlow_700Bold', fontSize: 17, lineHeight: 21 }} numberOfLines={1}>{board.name}</T>
                <T variant="small" numberOfLines={1}>{count} pin{count === 1 ? '' : 's'}{board.system === 'wish' ? '' : ` · ${boardWhen(board)}`}</T>
              </View>
            </Pressable>
          ))}
          {boards.length ? (
            <Pressable onPress={() => setCreating(true)} accessibilityRole="button" accessibilityLabel="New board"
              style={{ width: col, height: Math.round(col * 1.15), borderRadius: radius.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: t.border, alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              <Ionicons name="add" size={30} color={t.primary} />
              <T style={{ fontWeight: '800' }}>New board</T>
            </Pressable>
          ) : null}
        </View>

        {SHOW.community ? <Pressable onPress={() => router.push('/pins/shared')} accessibilityRole="button" style={{ marginTop: 8, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: radius.md, backgroundColor: t.card, borderWidth: 1, borderColor: t.border }}>
          <Ionicons name="people-outline" size={22} color={t.primary} />
          <View style={{ flex: 1 }}>
            <T style={{ fontWeight: '800' }}>Plan with a friend</T>
            <T variant="small">Shared boards, test mode on this phone only</T>
          </View>
          <Ionicons name="chevron-forward" size={18} color={t.muted} />
        </Pressable> : null}
      </ScrollView>
      <NewBoardSheet visible={creating} onClose={() => setCreating(false)} />
    </View>
  );
}

function NewBoardSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useTheme();
  const [name, setName] = useState('');
  const [where, setWhere] = useState('');
  const create = async () => {
    if (!name.trim()) return;
    const b = await createBoard({ name, region: where.trim() || null });
    setName(''); setWhere(''); onClose();
    router.push(`/pins/${b.id}`);
  };
  const input = { fontSize: 17, color: t.text, paddingVertical: 10, paddingHorizontal: 12, borderRadius: radius.sm, backgroundColor: t.card, borderWidth: 1, borderColor: t.border };
  return (
    <Sheet visible={visible} onClose={onClose} title="New board" subtitle="Dates and a starting place are optional: add them later if you like">
      <View style={{ paddingHorizontal: 16, gap: 10, paddingTop: 6 }}>
        <TextInput value={name} onChangeText={setName} autoFocus placeholder="Name, e.g. Bali 2027" placeholderTextColor={t.muted} maxLength={60} style={input} accessibilityLabel="Board name" />
        <TextInput value={where} onChangeText={setWhere} placeholder="Destination (optional), e.g. Ubud, Bali" placeholderTextColor={t.muted} maxLength={60} style={input} accessibilityLabel="Destination" />
        <Row gap={8}>
          <Button title="Cancel" kind="ghost" style={{ flex: 1 }} onPress={onClose} />
          <Button title="Create board" icon="add" kind="cta" style={{ flex: 1.4 }} disabled={!name.trim()} onPress={create} />
        </Row>
      </View>
    </Sheet>
  );
}
