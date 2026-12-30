import { Ionicons } from '@expo/vector-icons';
import React, { ReactNode, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AvatarFace } from '../components/Avatar';
import { PictureCrop } from '../components/PictureCrop';
import { Avatar, Button, Row, Section, T } from '../components/ui';
import { EMBLEMS, EMBLEM_LABEL, Framing } from '../core/profilePicture';
import { saveMe } from '../services/bootstrap';
import { Working, choosePicture, discardWorking, photoUri, pickPicture, removePicture, savePicture, usePicture } from '../services/profilePicture';
import { toast, useApp } from '../state/store';
import { EMOJI_NAMES, PROFILE_EMOJI, radius, useTheme } from '../theme';

/** Profile › your picture: a photo of your own, an emblem, initials or an emoji. Kept on this phone. */
export default function PictureScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const me = useApp((s) => s.me);
  const p = usePicture();
  const [work, setWork] = useState<Working | null>(null);
  const [busy, setBusy] = useState(false);
  const open = useRef<Working | null>(null);
  open.current = work;
  useEffect(() => () => { discardWorking(open.current); }, []); // left without choosing: the temporary copy goes
  const run = async (fn: () => Promise<unknown>, sorry: string) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch { Alert.alert(sorry, 'Your picture hasn’t changed. Please try again, or choose a different photo.'); } finally { setBusy(false); }
  };
  const pick = () => run(async () => { const w = await pickPicture(); if (w) setWork(w); }, 'That photo wouldn’t open');
  const use = (f: Framing) => run(async () => { await savePicture(work!, f); setWork(null); toast('That’s your picture now', 'checkmark-circle'); }, 'That photo couldn’t be saved');
  const remove = () => Alert.alert('Remove your photo?', 'It’s deleted from the app. The original stays in your phone’s photos.', [
    { text: 'Keep it', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: () => run(removePicture, 'That didn’t work') },
  ]);

  const photo = photoUri(p), now = p?.use ?? 'emoji';
  const face = { color: me.color, name: me.name, size: 62 };
  const tile = (key: string, label: string, on: boolean, act: () => void, child: ReactNode) => (
    <Pressable key={key} onPress={act} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={label}
      style={{ width: 74, height: 74, borderRadius: 37, borderWidth: 3, borderColor: on ? t.primary : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
      {child}
      {on ? <View style={{ position: 'absolute', right: -1, bottom: -1, width: 22, height: 22, borderRadius: 11, backgroundColor: t.primary, borderWidth: 2, borderColor: t.bg, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="checkmark" size={12} color={t.primaryText} /></View> : null}
    </Pressable>
  );
  const choose = (x: Parameters<typeof choosePicture>[0]) => () => { choosePicture(x).catch(() => toast('That didn’t save. Try again.')); };
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} scrollEnabled={!work} contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 32 }}>
      {work ? <PictureCrop key={work.uri} src={work} width={Math.min(width - 32, 380)} color={me.color} busy={busy} onUse={use} onCancel={() => { discardWorking(work); setWork(null); }} /> : (
        <>
          <View style={{ alignItems: 'center', gap: 14, paddingTop: 8 }}>
            <Avatar mine color={me.color} size={132} />
            <Row gap={8} style={{ paddingHorizontal: 12 }}>
              <Ionicons name="lock-closed" size={16} color={t.primary} />
              <T variant="small" style={{ flexShrink: 1 }}>Only you see this in the app. We never upload or share your photo. Your phone’s own backup may keep a copy.</T>
            </Row>
          </View>
          <View style={{ gap: 10, marginTop: 18 }}>
            <Button title={photo ? 'Choose a different photo' : 'Choose a photo'} size="lg" icon="image" loading={busy} disabled={busy} onPress={pick} />
            {photo ? <Button title="Remove photo" kind="ghost" icon="trash-outline" disabled={busy} onPress={remove} /> : null}
          </View>
          <Section title={photo ? 'Your photo, or one of ours' : 'Or one of ours'}>
            <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {photo ? tile('photo', 'Your photo', now === 'photo', choose({ use: 'photo' }), <AvatarFace use="photo" photo={photo} {...face} />) : null}
              {me.name.trim() ? tile('initials', 'Your initials', now === 'initials', choose({ use: 'initials' }), <AvatarFace use="initials" {...face} />) : null}
              {EMBLEMS.map((e) => tile(e, EMBLEM_LABEL[e], now === 'emblem' && p?.emblem === e, choose({ use: 'emblem', emblem: e }), <AvatarFace use="emblem" emblem={e} {...face} />))}
            </View>
          </Section>
          <Section title="Or an emoji">
            <T variant="small" style={{ marginBottom: 10 }}>This is the one your family group sees beside your name, whatever you choose above.</T>
            <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {PROFILE_EMOJI.map((e) => (
                <Pressable key={e} onPress={() => { saveMe({ emoji: e }).catch(() => {}); choose({ use: 'emoji' })(); }} accessibilityRole="radio" accessibilityState={{ selected: me.emoji === e }} accessibilityLabel={EMOJI_NAMES[e]}
                  style={{ width: 50, height: 50, borderRadius: radius.sm, borderWidth: 2, borderColor: me.emoji === e ? t.primary : 'transparent', backgroundColor: me.emoji === e ? t.primary + '22' : t.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontSize: 24 }} maxFontSizeMultiplier={1.2}>{e}</Text>
                </Pressable>
              ))}
            </View>
          </Section>
        </>
      )}
    </ScrollView>
  );
}
