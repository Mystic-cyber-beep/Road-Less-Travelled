import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import React, { ReactNode, useEffect, useRef, useState } from 'react';
import { Animated, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleProp, TextInput, View, ViewStyle, useWindowDimensions } from 'react-native';
import { useKeyboardHeight } from './KeyboardScroll';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PAPER } from '../core/bigType';
import { Pin, PinSource, pinAsPlace, sourcePlace } from '../core/pins';
import { heroOf, usePlaceGallery } from '../services/placeGallery';
import { FIRST_BOARD, boardsWith, closePinPicker, pinFor, createBoard, openPinPicker, pinTo, pinToOne, sortBoards, summarise, unpin, usePinPicker, usePins, movePin, pickerInstead, usedBoard, useSaving } from '../services/pins';
import { useReduceMotion } from '../services/reduceMotion';
import { toast } from '../state/store';
import { radius, useTheme } from '../theme';
import { SceneArt } from './art';
import { placeArt } from './artMap';
import { PinPicture } from './PinPicture';
import { PrintStack } from './PrintStack';
import { Button, Row, T } from './ui';
import { CloseWithPage, useWords } from './CloseWithPage';

export { openPinPicker } from '../services/pins';
export type { PinSource } from '../core/pins';

/**
 * The one Pin action, for any place card, feed post or shared route:
 *
 *   <PinButton source={{ kind: 'place', place }} />
 *   <PinButton source={{ kind: 'post', postId: post.id, place: post.place, photo: post.photo, credit: post.photoCredit }} />
 *   <PinButton source={{ kind: 'route', routeId: a.id, title: a.title, place: heroPlace(a) }} />
 *
 * It opens the "Save to a board" sheet (choose boards, or make a new one). It shows "Saved" when
 * the place is already on a board. A like is never a pin: nothing is pinned without this sheet.
 * `compact` gives a round icon button for photo overlays.
 */
export function PinButton({ source, title, compact, size = 'sm', kind = 'secondary', style, onLight, onBefore, ink, savedInk }: {
  /** `compact` on paper: the icon's own colour */ ink?: string; /** and once it is saved, the same red as in the Feed */ savedInk?: string;
  source: PinSource; /** instead of "Pin" */ title?: string; /** shown inside a sheet: closes it first (an iPhone shows one sheet at a time) */ onBefore?: () => void; compact?: boolean; size?: 'sm' | 'md'; kind?: 'primary' | 'secondary' | 'ghost' | 'cta'; style?: StyleProp<ViewStyle>; onLight?: boolean;
}) {
  const t = useTheme();
  const s = usePins();
  const pinned = boardsWith(source, s).length > 0;
  const name = source.kind === 'route' ? source.title : sourcePlace(source).name;
  if (compact) {
    return (
      <Pressable onPress={() => openPinPicker(source)} accessibilityRole="button" accessibilityLabel={pinned ? `${name} is saved. Change boards` : `Save ${name} to a board`} hitSlop={8}
        style={({ pressed }) => [{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: pinned ? t.cta : onLight ? t.card : '#000000AA' }, pressed && { opacity: 0.8 }, style]}>
        <Ionicons name={pinned ? 'pin' : 'pin-outline'} size={20} color={(pinned ? savedInk : undefined) ?? ink ?? (pinned ? t.ctaText : onLight ? t.text : '#fff')} />
      </Pressable>
    );
  }
  return <Button title={pinned ? 'Saved' : title ?? 'Save'} icon={pinned ? 'pin' : 'pin-outline'} size={size} kind={pinned ? 'cta' : kind} style={style} onPress={() => { if (onBefore) { onBefore(); setTimeout(() => openPinPicker(source), 350); } else openPinPicker(source); }} />;
}

/**
 * A bottom sheet: dimmed backdrop, rounded card from the bottom, closes on back or outside tap, and when a link or
 * a notification opens another page under it (CloseWithPage). A box to type in inside one says useWords().
 */
export function Sheet({ visible, onClose, title = '', subtitle, bare, everyPage, children }: { visible: boolean; /** it is in the root layout, over whichever page is showing */ everyPage?: boolean; onClose: () => void; title?: string; /** no title row: what is inside starts at the top (a big picture), with Close over it */ bare?: boolean; subtitle?: string; children: ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  // Android draws edge to edge, so the keyboard covers the sheet unless it's lifted by hand
  const kb = useKeyboardHeight(300);
  const lift = Platform.OS === 'android' ? kb : 0;
  const winH = useWindowDimensions().height;
  // closing the sheet also closes the keyboard (it otherwise stays up over the screen below)
  const wasOpen = useRef(false);
  useEffect(() => { if (wasOpen.current && !visible) Keyboard.dismiss(); wasOpen.current = visible; }, [visible]);
  return (
    <>
    {visible ? <CloseWithPage onClose={onClose} everyPage={everyPage} /> : null}
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Pressable style={{ flex: 1, backgroundColor: '#0000007A' }} onPress={onClose} accessibilityLabel="Close" />
        <View style={{ backgroundColor: t.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 10, paddingBottom: lift ? 10 : insets.bottom + 14, marginBottom: lift, maxHeight: lift ? (winH - lift) * 0.9 : '82%' }}>
          <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: t.border, marginBottom: 10 }} />
          {bare ? null : <Row style={{ paddingHorizontal: 20, marginBottom: 6, alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <T variant="display">{title}</T>
              {subtitle ? <T variant="small" numberOfLines={2}>{subtitle}</T> : null}
            </View>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="close" size={26} color={t.text} />
            </Pressable>
          </Row>}
          {children}
          {bare ? (
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={{ position: 'absolute', right: 26, top: 34, width: 48, height: 48, borderRadius: 24, backgroundColor: PAPER.bg, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="close" size={26} color={PAPER.ink} />
            </Pressable>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
    </>
  );
}

/** A pin's picture: a post's own photo while it's published, else the place's verified photo, else a piece of map. No credit (small thumbnails only). */
export function PinThumb({ pin, size, radius: r = 10 }: { pin: Pin | null; size: number; radius?: number }) {
  const t = useTheme();
  if (!pin) return <View style={{ width: size, height: size, borderRadius: r, backgroundColor: t.cardAlt, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="images-outline" size={size * 0.4} color={t.muted} /></View>;
  return <PinPicture pin={pin} width={size} height={size} rounded={r} />;
}

const thump = () => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); };

/** The ring that fills and gives a hop as something lands on a board. */
function Tick({ on }: { on: boolean }) {
  const t = useTheme(), still = useReduceMotion();
  const a = useRef(new Animated.Value(1)).current, was = useRef(on);
  useEffect(() => {
    if (on && !was.current && !still) { a.setValue(0.5); Animated.spring(a, { toValue: 1, speed: 20, bounciness: 18, useNativeDriver: true }).start(); }
    was.current = on;
  }, [on, still, a]);
  return (
    <Animated.View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.cta : t.cardAlt, transform: [{ scale: a }] }}>
      <Ionicons name={on ? 'checkmark' : 'add'} size={24} color={on ? t.ctaText : t.text} />
    </Animated.View>
  );
}

/**
 * The "Save to a board" sheet, mounted once (root layout). Tap a board to pin or unpin there; one
 * place can be on several boards. "New board" makes one and pins to it straight away.
 */
export function PinPickerHost() {
  const source = usePinPicker();
  const s = usePins();
  const t = useTheme();
  const [naming, setNaming] = useState<string | null>(null);
  useWords(!!source && !!naming?.trim());
  const [busy, setBusy] = useState(false), saving = useSaving();
  const close = () => { setNaming(null); closePinPicker(); };
  if (!source) return null;
  const on = new Set(boardsWith(source, s));
  const name = source.kind === 'route' ? source.title : sourcePlace(source).name;
  const boards = sortBoards(s).map((b) => summarise(s, b));
  const toggle = async (boardId: string, boardName: string) => {
    if (busy) return;
    setBusy(true);
    try {
      if (on.has(boardId)) {
        const pin = pinFor(source, s);
        if (pin) { await unpin(boardId, pin.id); toast(`Removed from ${boardName}`, 'pin-outline'); }
      } else {
        thump();
        const from = pickerInstead(), pin = pinFor(source, s);
        if (from && pin && on.has(from)) { await movePin(pin.id, from, boardId); toast(`Moved to ${boardName}`, 'pin'); }
        else { await pinTo([boardId], source); toast(`Saved to ${boardName}`, 'pin'); }
        usedBoard(boardId);
      }
    } catch { toast('That didn’t save. Try again.'); } finally { setBusy(false); }
  };
  const create = async (given?: string) => {
    const n = (given ?? naming ?? '').trim();
    if (!n || busy) return;
    setBusy(true);
    try {
      const from = pickerInstead(), pin = pinFor(source, s);
      let b: { id: string; name: string };
      if (from && pin && on.has(from)) { b = await createBoard({ name: n }); await movePin(pin.id, from, b.id); }
      else b = (await pinToOne(source, () => ({ name: n }))).board;
      thump();
      usedBoard(b.id);
      toast(`Saved to ${b.name}`, 'pin');
      setNaming(null);
    } catch { toast('That didn’t save. Try again.'); } finally { setBusy(false); }
  };
  return (
    <Sheet everyPage visible onClose={close} title="Save to a board" subtitle={`${name}. Only you see your boards`}>
      {saving ? <T variant="small" center>Saving…</T> : null}
      <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 6, gap: 2 }} keyboardShouldPersistTaps="handled">
        {boards.map(({ board, count, cover, pins }) => {
          const sel = on.has(board.id);
          return (
            <Pressable key={board.id} onPress={() => toggle(board.id, board.name)} accessibilityRole="checkbox" accessibilityState={{ checked: sel }}
              accessibilityLabel={`${board.name}, ${count} place${count === 1 ? '' : 's'}${sel ? ', saved here' : ''}`}
              style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 78, paddingVertical: 7 }, pressed && { opacity: 0.7 }]}>
              <PrintStack flat pins={pins} cover={cover} width={88} height={68} />
              <View style={{ flex: 1 }}>
                <T variant="displaySm">{board.name}</T>
                <T variant="small">{count} place{count === 1 ? '' : 's'}</T>
              </View>
              <Tick on={sel} />
            </Pressable>
          );
        })}
        {!boards.length && naming === null ? ( // the first pin: one tap saves it, no naming needed
          <Button title={`Save to “${FIRST_BOARD}”`} icon="pin" kind="cta" size="lg" loading={busy} onPress={() => create(FIRST_BOARD)} />
        ) : null}
        {naming === null ? (
          <Pressable onPress={() => setNaming('')} accessibilityRole="button" accessibilityLabel="New board"
            style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 78, paddingVertical: 7 }, pressed && { opacity: 0.7 }]}>
            <View style={{ width: 88, height: 64, borderRadius: 13, backgroundColor: t.cardAlt, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="add" size={30} color={t.text} /></View>
            <T variant="displaySm" style={{ flex: 1 }}>New board</T>
          </Pressable>
        ) : (
          <View style={{ gap: 10, paddingVertical: 10 }}>
            <TextInput value={naming} onChangeText={setNaming} autoFocus placeholder="Board name, e.g. Bali 2027" placeholderTextColor={t.muted} maxLength={60}
              onSubmitEditing={() => create()} returnKeyType="done" accessibilityLabel="Board name"
              style={{ fontSize: 18, color: t.text, minHeight: 54, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 16, backgroundColor: t.cardAlt }} />
            <Row gap={8}>
              <Button title="Cancel" kind="ghost" style={{ flex: 1 }} onPress={() => setNaming(null)} />
              <Button title="Make it" icon="pin" kind="cta" style={{ flex: 1.4 }} disabled={!naming.trim()} loading={busy} onPress={() => create()} />
            </Row>
          </View>
        )}
      </ScrollView>
      <Row gap={8} style={{ paddingHorizontal: 16, paddingTop: 10 }}>
        <Button title="My Pins" kind="ghost" style={{ flex: 1 }} onPress={() => { close(); router.dismissTo('/boards'); }} />
        <Button title={on.size ? 'Done' : 'Not now'} kind={on.size ? 'cta' : 'secondary'} style={{ flex: 1 }} onPress={close} />
      </Row>
    </Sheet>
  );
}

