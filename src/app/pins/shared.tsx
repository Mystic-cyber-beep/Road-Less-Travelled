import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, TextInput, View } from 'react-native';
import { PinThumb, Sheet } from '../../components/PinButton';
import { Segmented, StatusTag } from '../../components/brand';
import { Button, Card, Row, T } from '../../components/ui';
import { AccountId, TEST_ACCOUNTS } from '../../core/communityPosts';
import { newPin } from '../../core/pins';
import * as S from '../../core/sharedBoards';
import { boardPins, sortBoards, usePins } from '../../services/pins';
import { act, copyToMyBoard, createSharedBoard, mergeShared, setActor, shareFromBoard, toShare, useShared } from '../../services/sharedBoards';
import { toast } from '../../state/store';
import { radius, useTheme } from '../../theme';
import { useWords } from '../../components/CloseWithPage';

const NAME: Record<AccountId, string> = { 'explorer-a': 'Explorer A', 'explorer-b': 'Explorer B' };
const other = (a: AccountId): AccountId => (a === 'explorer-a' ? 'explorer-b' : 'explorer-a');
const ROLE: Record<S.Role, string> = { owner: 'Owner', editor: 'Can add pins', viewer: 'Can look' };

/**
 * Plan with a friend (TEST MODE): a shared board between the two throwaway test accounts on this
 * phone. Only public places and shared routes are shared; private boards, dates, notes, where
 * you'll stay and your journeys never are.
 */
export default function SharedBoards() {
  const t = useTheme();
  const { s, actor } = useShared();
  const mine = usePins();
  const [name, setName] = useState('');
  const [pick, setPick] = useState<{ mode: 'share' | 'copy' | 'merge'; board: S.SharedBoard } | null>(null);
  const run = async (f: () => Promise<unknown>) => { try { await f(); } catch (e: any) { Alert.alert('Not possible', String(e?.message ?? e)); } };
  const boards = S.boardsFor(s, actor);
  const invites = S.invitesFor(s, actor);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 14 }}>
        <Card style={{ gap: 6, borderWidth: 1.5, borderColor: t.cta }}>
          <Row gap={8}><StatusTag kind="test" /><T style={{ fontWeight: '800', flex: 1 }}>Test mode, on this phone only</T></Row>
          <T variant="small">Two throwaway test accounts take turns on this phone to try shared boards: invite, accept, add pins, merge and remove access. Nothing is sent anywhere and no real person is involved. Only public places and shared routes are ever shared: never your private boards, dates, notes, where you’ll stay or your journeys.</T>
        </Card>
        <View style={{ gap: 6 }}>
          <T variant="eyebrow">Using the app as</T>
          <Segmented<AccountId> value={actor} onChange={(a) => setActor(a)} options={(Object.keys(TEST_ACCOUNTS) as AccountId[]).map((k) => ({ key: k, label: NAME[k] }))} />
        </View>

        {invites.map((b) => (
          <Card key={b.id} style={{ gap: 8 }}>
            <T style={{ fontWeight: '800' }}>{`${NAME[b.owner]} invited you to “${b.name}”`}</T>
            <T variant="small">{ROLE[b.invites.find((i) => i.account === actor)!.role]}. You’ll see its pins and who added each one.</T>
            <Row gap={8}>
              <Button title="Decline" kind="ghost" size="sm" style={{ flex: 1 }} onPress={() => run(() => act((x, who) => S.decline(x, who, b.id)))} />
              <Button title="Accept" kind="cta" size="sm" style={{ flex: 1 }} onPress={() => run(() => act((x, who) => S.accept(x, who, b.id)))} />
            </Row>
          </Card>
        ))}

        {boards.map((b) => {
          const role = S.roleOf(b, actor)!;
          return (
            <Card key={b.id} style={{ gap: 10 }}>
              <Row>
                <View style={{ flex: 1 }}>
                  <T style={{ fontFamily: 'Barlow_700Bold', fontSize: 20 }}>{b.name}</T>
                  <T variant="small">{`${ROLE[role]} · ${b.members.map((m) => `${NAME[m.account]} (${m.role})`).join(', ')}${b.invites.length ? ` · invited: ${b.invites.map((i) => NAME[i.account]).join(', ')}` : ''}`}</T>
                </View>
              </Row>
              {b.pins.length ? b.pins.map((p) => (
                <Row key={p.id} gap={10}>
                  <PinThumb pin={{ ...newPin({ kind: 'place', place: { id: p.place.id, kind: p.place.kind === 'area' ? 'heritage' : p.place.kind, name: p.place.name, lonlat: p.place.lonlat, source: 'osm', info: {}, wikidata: p.place.wikidata } }, p.id, p.addedAt) }} size={40} />
                  <View style={{ flex: 1 }}>
                    <T style={{ fontWeight: '700' }} numberOfLines={1}>{p.title ?? p.place.name}</T>
                    <T variant="small">{`Added by ${NAME[p.addedBy]}`}</T>
                  </View>
                  {role === 'owner' || (role === 'editor' && p.addedBy === actor) ? (
                    <Pressable onPress={() => run(() => act((x, who) => S.removePin(x, who, b.id, p.id)))} accessibilityRole="button" accessibilityLabel={`Remove ${p.place.name}`} hitSlop={8}>
                      <Ionicons name="close-circle-outline" size={22} color={t.muted} />
                    </Pressable>
                  ) : null}
                </Row>
              )) : <T variant="small" color={t.muted}>No pins yet.</T>}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {role !== 'viewer' ? <Button title="Add from my boards" icon="add" size="sm" kind="secondary" onPress={() => setPick({ mode: 'share', board: b })} /> : null}
                {b.pins.length ? <Button title="Copy to my board" icon="copy-outline" size="sm" kind="secondary" onPress={() => setPick({ mode: 'copy', board: b })} /> : null}
                {b.pins.length && boards.length > 1 ? <Button title="Merge into…" icon="git-merge-outline" size="sm" kind="secondary" onPress={() => setPick({ mode: 'merge', board: b })} /> : null}
                {role === 'owner' && !b.members.some((m) => m.account === other(actor)) && !b.invites.length ? (
                  <>
                    <Button title={`Invite ${NAME[other(actor)]} to add`} icon="person-add-outline" size="sm" kind="secondary" onPress={() => run(() => act((x, who) => S.invite(x, who, b.id, other(who), 'editor')))} />
                    <Button title="Invite to look only" size="sm" kind="ghost" onPress={() => run(() => act((x, who) => S.invite(x, who, b.id, other(who), 'viewer')))} />
                  </>
                ) : null}
                {role === 'owner' && b.members.some((m) => m.account === other(actor)) ? (
                  <Button title={`Remove ${NAME[other(actor)]}`} icon="person-remove-outline" size="sm" kind="ghost" onPress={() => run(() => act((x, who) => S.revoke(x, who, b.id, other(who))))} />
                ) : null}
                <Button title={role === 'owner' ? 'End sharing' : 'Leave'} size="sm" kind="ghost" onPress={() => run(() => act((x, who) => S.leave(x, who, b.id)))} />
              </View>
            </Card>
          );
        })}

        <Card style={{ gap: 8 }}>
          <T style={{ fontWeight: '800' }}>New shared board</T>
          <TextInput value={name} onChangeText={setName} placeholder="e.g. Bali with Sam" placeholderTextColor={t.muted} maxLength={60} accessibilityLabel="Shared board name"
            style={{ fontSize: 16, color: t.text, padding: 10, borderRadius: radius.sm, backgroundColor: t.bg, borderWidth: 1, borderColor: t.border }} />
          <Button title="Create" icon="people-outline" kind="primary" size="sm" disabled={!name.trim()} onPress={() => run(async () => { await createSharedBoard(name); setName(''); })} />
        </Card>
      </ScrollView>
      <Picker pick={pick} actor={actor} onClose={() => setPick(null)} boards={boards} mineBoards={sortBoards(mine)} mineState={mine} run={run} />
    </View>
  );
}

/** Choose pins (and a board) for share / copy / merge. */
function Picker({ pick, actor, onClose, boards, mineBoards, mineState, run }: {
  actor: AccountId; pick: { mode: 'share' | 'copy' | 'merge'; board: S.SharedBoard } | null; onClose: () => void; boards: S.SharedBoard[];
  mineBoards: import('../../core/pins').Board[]; mineState: Parameters<typeof boardPins>[0]; run: (f: () => Promise<unknown>) => Promise<void>;
}) {
  const t = useTheme();
  const [from, setFrom] = useState<string | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  useWords(!!pick && sel.size > 0);
  const [target, setTarget] = useState<string | null>(null);
  if (!pick) return null;
  const close = () => { setFrom(null); setSel(new Set()); setTarget(null); onClose(); };
  const toggle = (id: string) => { const n = new Set(sel); if (n.has(id)) n.delete(id); else n.add(id); setSel(n); };
  const items: { id: string; name: string; by?: string }[] = pick.mode === 'share'
    ? (from ? boardPins(mineState, from).flatMap((p) => toShare(p) ?? []).map((p) => ({ id: p.id, name: p.title ?? p.place.name })) : [])
    : pick.board.pins.map((p) => ({ id: p.id, name: p.title ?? p.place.name, by: NAME[p.addedBy] }));
  const targets = pick.mode === 'copy' ? mineBoards.map((b) => ({ id: b.id, name: b.name })) : pick.mode === 'merge' ? boards.filter((b) => b.id !== pick.board.id && ['owner', 'editor'].includes(S.roleOf(b, actor) ?? '')).map((b) => ({ id: b.id, name: b.name })) : [];
  const go = () => run(async () => {
    let n = 0;
    if (pick.mode === 'share') n = await shareFromBoard(pick.board.id, boardPins(mineState, from!).filter((p) => sel.has(p.id)));
    if (pick.mode === 'copy') n = await copyToMyBoard(pick.board.id, [...sel], target!);
    if (pick.mode === 'merge') n = await mergeShared(pick.board.id, target!, [...sel]);
    toast(n ? `${n} pin${n === 1 ? '' : 's'} added (places already there were skipped)` : 'Those places were already there', 'pin');
    close();
  });
  return (
    <Sheet visible onClose={close} title={pick.mode === 'share' ? `Add to “${pick.board.name}”` : pick.mode === 'copy' ? 'Copy to my board' : 'Merge into another shared board'}
      subtitle={pick.mode === 'share' ? 'Only each place (or route) is shared: no notes, dates or photos from your phone' : 'Choose pins, then where they go'}>
      <ScrollView style={{ maxHeight: 440 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 8, paddingVertical: 6 }}>
        {pick.mode === 'share' && !from ? mineBoards.map((b) => <Button key={b.id} title={b.name} kind="secondary" onPress={() => setFrom(b.id)} />) : null}
        {pick.mode === 'share' && from && !items.length ? <T>Nothing here can be shared. Your own spots stay with you.</T> : null}
        {items.map((it) => (
          <Pressable key={it.id} onPress={() => toggle(it.id)} accessibilityRole="checkbox" accessibilityState={{ checked: sel.has(it.id) }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: radius.md, backgroundColor: t.card, borderWidth: 1.5, borderColor: sel.has(it.id) ? t.cta : t.border }}>
            <Ionicons name={sel.has(it.id) ? 'checkbox' : 'square-outline'} size={22} color={sel.has(it.id) ? t.accent : t.muted} />
            <View style={{ flex: 1 }}><T style={{ fontWeight: '700' }}>{it.name}</T>{it.by ? <T variant="small">{`Added by ${it.by}`}</T> : null}</View>
          </Pressable>
        ))}
        {targets.length ? <T variant="label" style={{ marginTop: 6 }}>Into</T> : null}
        {targets.map((b) => (
          <Pressable key={b.id} onPress={() => setTarget(b.id)} accessibilityRole="radio" accessibilityState={{ selected: target === b.id }}
            style={{ padding: 10, borderRadius: radius.md, backgroundColor: t.card, borderWidth: 1.5, borderColor: target === b.id ? t.cta : t.border }}>
            <T style={{ fontWeight: '700' }}>{b.name}</T>
          </Pressable>
        ))}
      </ScrollView>
      <Row gap={8} style={{ paddingHorizontal: 16, paddingTop: 10 }}>
        <Button title="Cancel" kind="ghost" size="sm" style={{ flex: 1 }} onPress={close} />
        <Button title="Add" kind="cta" size="sm" style={{ flex: 1 }} disabled={!sel.size || (pick.mode !== 'share' && !target)} onPress={go} />
      </Row>
    </Sheet>
  );
}
