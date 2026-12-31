import React, { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { LonLat, haversine } from '../core/geo';
import { Board, Pin, pinAsPlace, pinLabel } from '../core/pins';
import { KEPT, isSecret } from '../core/postWords';
import { openLabel, openPinLink, usePinLinks } from '../services/linkImports';
import { choosePinCover, removePinCover, usePinCovers } from '../services/pinCovers';
import { copyPin, movePin, openPinPicker, setCover, sortBoards, summarise, unpin, updatePin, usePins, useSaving } from '../services/pins';
import { isShut } from '../services/closures';
import { directionsTo, showPlaceOnMap } from '../services/placeActions';
import { toast } from '../state/store';
import { CREDIT, radius, useTheme } from '../theme';
import { ClosedNote } from './ClosedNote';
import { openPinSource, pinSourceLine } from './PinBoard';
import { Sheet } from './PinButton';
import { MAP_BY, signFor } from '../core/bigFeed';
import { driveTo } from '../services/curation';
import { PinPicture, usePinPhoto } from './PinPicture';
import { PrintStack } from './PrintStack';
import { BigRow, BigTitle, Button, Row, SquareButton, T } from './ui';

/**
 * One pin, opened: its picture as big as it goes, its name, and "Take me there". Which boards it is on is one press
 * away beside it; everything else about it is below.
 */
export function PinSheet({ pin: given, board, here, onClose }: { pin: Pin | null; /** the board it was opened from, if any */ board?: Board | null; here: LonLat | null; onClose: () => void }) {
  const s = usePins();
  const pin = given ? s.pins.find((p) => p.id === given.id) ?? given : null; // as it is now
  const t = useTheme();
  const { width, height, fontScale } = useWindowDimensions();
  const [step, setStep] = useState<'pin' | 'move' | 'copy'>('pin');
  useEffect(() => { setStep('pin'); }, [given?.id]);
  const links = usePinLinks(pin?.id ?? '');
  const covers = usePinCovers();
  const saving = useSaving(), busy = useRef(false);
  /** One at a time, and nothing is said to have worked unless it did. */
  const doing = async (f: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    try { await f(); } catch { toast('That didn’t save. Try again.', 'alert-circle'); } finally { busy.current = false; }
  };
  const wait = saving ? <T variant="small" center>Saving…</T> : null;
  const found = usePinPhoto(pin), [onMap, setOnMap] = useState<string | null>(null), photo = pin && onMap === pin.id ? null : found; // a photo that won't load isn't credited: the map is there
  if (!pin) return null;
  const on = s.entries.filter((e) => e.pinId === pin.id).map((e) => e.boardId);
  const from = board ?? s.boards.find((b) => b.id === on[0]) ?? null;
  const others = sortBoards(s).filter((b) => b.id !== from?.id).map((b) => summarise(s, b));
  const close = () => { setStep('pin'); onClose(); };
  const place = pinAsPlace(pin);
  const w = Math.min(width, 640) - 32;
  const secret = isSecret(pin.place), far = secret ? KEPT.toLowerCase() : here ? signFor(haversine(here, pin.place.lonlat), false, driveTo(place), here) : null;
  const boards = () => {
    close();
    // one sheet at a time: an iPhone won't open the second while the first is still going
    setTimeout(() => openPinPicker(pin.origin === 'route' && pin.routeId ? { kind: 'route', routeId: pin.routeId, title: pin.title ?? pin.place.name, place } : secret && pin.postId ? { kind: 'post', postId: pin.postId, place: { id: pin.place.id, name: pin.place.name, kind: 'area', lonlat: pin.place.lonlat }, photo: pin.photo, credit: pin.credit } : { kind: 'place', place }), 350);
  };
  if (step !== 'pin' && from) return (
    <Sheet visible onClose={close} title={step === 'move' ? 'Move it to' : 'Also save it to'} subtitle={pinLabel(pin)}>
      {wait}
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 6, gap: 4 }}>
        {others.map(({ board: b, count, cover, pins }) => (
          <Pressable key={b.id} accessibilityRole="button" accessibilityLabel={`${b.name}, ${count} place${count === 1 ? '' : 's'}`} onPress={() => doing(async () => {
            if (step === 'move') await movePin(pin.id, from.id, b.id); else await copyPin(pin.id, b.id);
            close(); toast(step === 'move' ? `Moved to ${b.name}` : `Also on ${b.name}`, 'pin');
          })} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 8 }, pressed && { opacity: 0.6 }]}>
            <PrintStack flat pins={pins} cover={cover} width={88} height={68} />
            <View style={{ flex: 1 }}><T variant="displaySm">{b.name}</T><T variant="small">{count} place{count === 1 ? '' : 's'}</T></View>
          </Pressable>
        ))}
      </ScrollView>
    </Sheet>
  );
  const shut = isShut(place);
  return (
    <Sheet visible onClose={close} bare>
      {wait}
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 12 }}>
        <Pressable onPress={() => { close(); openPinSource(pin); }} accessibilityRole="button" accessibilityLabel={`${pinLabel(pin)}. Opens ${pin.origin === 'route' ? 'the route' : pin.postId && !pin.withdrawn ? 'the post' : 'the map'}`}>
          <PinPicture pin={pin} width={w} height={Math.round(Math.min(w * 1.05, height * (height < 700 ? 0.22 : 0.35) / Math.max(1, Math.min(fontScale, 1.6) * 0.95)))} rounded={radius.photo} onMap={(yes) => setOnMap(yes ? pin.id : null)} />
        </Pressable>
        {photo ? (
          <Pressable disabled={!photo.link} onPress={() => photo.link && Linking.openURL(photo.link)} accessibilityRole={photo.link ? 'link' : undefined} hitSlop={{ top: 4, bottom: 10 }} style={{ paddingTop: 5, paddingHorizontal: 4 }}>
            <T variant="small" style={CREDIT.photo}>{photo.credit}</T>
          </Pressable>
        ) : <T variant="small" style={{ fontSize: 12, lineHeight: 16, paddingTop: 5, paddingHorizontal: 4 }}>{MAP_BY}</T>}
        <View style={{ paddingHorizontal: 4, paddingTop: 10 }}>
          {secret ? <T header variant="display" cap={1.4} style={{ fontSize: 19, lineHeight: 24 }}>{pinLabel(pin)}</T> : <BigTitle width={w - 8} max={44}>{pinLabel(pin)}</BigTitle>}
          <T style={{ fontWeight: '700' }}>{[pinSourceLine(pin), far].filter(Boolean).join(', ')}</T>
          <ClosedNote place={place} noSave onLeave={close} />
          {pin.note ? <T style={{ marginTop: 6 }}>{pin.note}</T> : null}
        </View>
        <View style={{ paddingHorizontal: 4, paddingTop: 12 }}>
          {links.filter((l) => l.url).map((l, i) => (
            <BigRow key={`${l.url}${i}`} icon="open-outline" title={i === 0 ? openLabel(l) : `${openLabel(l)} (${i + 1})`}
              onPress={async () => { close(); if (!(await openPinLink(l))) toast('Couldn’t open that link. The post may have been removed or made private.', 'alert-circle-outline'); }} />
          ))}
          {pin.origin === 'route' || (pin.postId && !pin.withdrawn) ? <BigRow icon="open-outline" title={pin.origin === 'route' ? 'Open the route' : 'Open the post'} onPress={() => { close(); openPinSource(pin); }} /> : null}
          <BigRow icon="map-outline" title={secret ? 'Show the town on the map' : 'Show it on the map'} onPress={() => { close(); showPlaceOnMap(place); }} />
          <BigRow icon={pin.visitedAt ? 'checkmark-circle' : 'checkmark-circle-outline'} title={pin.visitedAt ? 'You’ve been here' : 'I’ve been here'} sub={pin.visitedAt ? 'Press to undo' : undefined} onPress={() => doing(() => updatePin(pin.id, { visitedAt: pin.visitedAt ? null : Date.now() }))} />
          {from && others.length ? <BigRow icon="arrow-forward-outline" title="Move to another board" sub={`Now on ${from.name}`} onPress={() => setStep('move')} /> : null}
          {from && others.length ? <BigRow icon="copy-outline" title="Also save to another board" onPress={() => setStep('copy')} /> : null}
          <BigRow icon="camera-outline" title={covers[pin.id] ? 'Choose a different photo of mine' : 'Use my own photo'} sub={covers[pin.id] ? undefined : 'Only you see it'} onPress={() => doing(async () => { close(); if (await choosePinCover(pin.id)) toast('Your photo is on this pin now. Only you see it.', 'image-outline'); })} />
          {covers[pin.id] ? <BigRow icon="close-circle-outline" title="Stop using my photo" onPress={() => doing(() => removePinCover(pin.id))} /> : null}
          {from ? <BigRow icon="image-outline" title="Put it on the board’s cover" onPress={() => doing(async () => { await setCover(from.id, pin.id); close(); toast('Cover changed', 'image-outline'); })} /> : null}
          {from ? <BigRow icon="trash-outline" title={`Unpin it from ${from.name}`} right={null} onPress={() => doing(async () => { await unpin(from.id, pin.id); close(); toast(`Unpinned from ${from.name}`, 'pin-outline'); })} /> : null}
        </View>
      </ScrollView>
      {/* always there, however long the rest is and however big the words are */}
      <Row gap={10} style={{ paddingHorizontal: 16, paddingTop: 10 }}>
        {shut ? <Button title="Show it on the map" size="lg" icon="map" kind="secondary" style={{ flex: 1 }} onPress={() => { close(); showPlaceOnMap(place); }} />
          : <Button title={secret ? 'Take me nearby' : 'Take me there'} kind="cta" size="lg" icon={fontScale > 1.3 ? undefined : 'navigate'} style={{ flex: 1, paddingHorizontal: 12 }} onPress={() => { close(); directionsTo(place); }} />}
        <SquareButton icon="pin" tint={t.accentText} label={`On ${on.length} board${on.length === 1 ? '' : 's'}. Change boards`} tall onPress={boards} />
      </Row>
    </Sheet>
  );
}
