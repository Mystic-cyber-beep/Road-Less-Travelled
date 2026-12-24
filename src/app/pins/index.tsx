import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { PinPhoto, boardWhen } from '../../components/PinBoard';
import { Sheet } from '../../components/PinButton';
import { SceneArt } from '../../components/art';
import { Button, Row, T } from '../../components/ui';
import { createBoard, refreshPins, sortBoards, summarise, usePins } from '../../services/pins';
import { radius, useTheme } from '../../theme';

/**
 * My Pins: every board as a photo cover with its name and count. One place for places you want
 * to go: Want to go, trips somewhere else, local ideas. Private to you.
 */
export default function PinsScreen() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const s = usePins();
  const [creating, setCreating] = useState(false);
  useFocusEffect(useCallback(() => { refreshPins().catch(() => {}); }, []));
  const boards = sortBoards(s).map((b) => summarise(s, b));
  const gap = 12, col = Math.floor((width - 32 - gap) / 2);
  const places = s.pins.length;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 16 }}>
        <View style={{ gap: 4 }}>
          <T variant="eyebrow">Places you want to go</T>
          <T variant="small">{boards.length ? `${boards.length} board${boards.length === 1 ? '' : 's'} · ${places} place${places === 1 ? '' : 's'} · private to you` : 'Private to you'}</T>
        </View>

        {s.ready && !boards.length ? (
          <View style={{ borderRadius: radius.lg, overflow: 'hidden', backgroundColor: t.card }}>
            <SceneArt motif="map" palette="forest" width={width - 32} height={150} />
            <View style={{ padding: 16, gap: 8 }}>
              <T variant="displaySm">Pin places you want to go</T>
              <T variant="small">Tap Pin on any place, feed photo or shared route to keep it on a board: a trip like “Bali 2027”, or “Local hidden gems”. When you’re ready, plan an outing straight from a board.</T>
              <Button title="New board" icon="add" kind="cta" onPress={() => setCreating(true)} />
            </View>
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
          {boards.map(({ board, count, cover }) => (
            <Pressable key={board.id} onPress={() => router.push(`/pins/${board.id}`)} accessibilityRole="button"
              accessibilityLabel={`${board.name}, ${count} pin${count === 1 ? '' : 's'}. Open the board`} style={{ width: col, gap: 6 }}>
              {cover ? (
                <PinPhoto pin={cover} width={col} height={Math.round(col * 1.15)} onPress={() => router.push(`/pins/${board.id}`)} />
              ) : (
                <View style={{ width: col, height: Math.round(col * 1.15), borderRadius: radius.md, backgroundColor: t.cardAlt, alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                  <Ionicons name="pin-outline" size={30} color={t.muted} />
                  <T variant="small">No pins yet</T>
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

        <Pressable onPress={() => router.push('/pins/shared')} accessibilityRole="button" style={{ marginTop: 8, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: radius.md, backgroundColor: t.card, borderWidth: 1, borderColor: t.border }}>
          <Ionicons name="people-outline" size={22} color={t.primary} />
          <View style={{ flex: 1 }}>
            <T style={{ fontWeight: '800' }}>Plan with a friend</T>
            <T variant="small">Shared boards, test mode on this phone only</T>
          </View>
          <Ionicons name="chevron-forward" size={18} color={t.muted} />
        </Pressable>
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
