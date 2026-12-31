import { Stack } from 'expo-router';
import React, { useRef, useState } from 'react';
import { Alert, Image, ScrollView, Share, View, useWindowDimensions } from 'react-native';
import Svg from 'react-native-svg';
import { StampLook, stampLook } from '../components/PostcardArt';
import { CardPhoto, Shape, TripCardArt, tripCardHeight } from '../components/TripCardArt';
import { Segmented, StatusTag } from '../components/brand';
import { Button, Card, T } from '../components/ui';
import { CARD_W } from '../core/postcard';
import { isSecret } from '../core/postWords';
import { ToShare, creditFor, toShare, wordsWith } from '../core/socialShare';
import { setActor, useCommunity } from '../services/communityTest';
import { Drawn, makePicture, sendPicture } from '../services/postcard';
import { mark, useSocial } from '../services/socialShare';
import { toast, useApp } from '../state/store';
import { useTheme } from '../theme';

/**
 * For Road Less Travelled: the postcards people said we may put on our social pages. Open with roadlesstravelled://social-admin.
 * Each is ready to save as a finished picture; a person posts it by hand and then says so here. The app posts nothing by itself.
 * TEST MODE: the made-up community on this phone.
 */
const LAID = 500;
export default function SocialAdmin() {
  const t = useTheme(), { s: community, actor } = useCommunity(), social = useSocial(), list = toShare(social, community, actor), [open, setOpen] = useState<string | null>(null);
  const run = (key: string, what: 'up' | 'down', ok: string) => mark(key, what).then(() => { setOpen(null); toast(ok); }).catch((e) => Alert.alert('Not done', e.message));
  const line = (x: ToShare) => `${x.yes.place} · ${creditFor(x.yes.name) ?? 'no name'}`;
  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 60 }}>
      <Stack.Screen options={{ title: 'For our social pages' }} />
      <Card style={{ gap: 8 }}>
        <View style={{ alignSelf: 'flex-start' }}><StatusTag kind="test" label="Test mode" /></View>
        <T>These people said yes. Save the picture, post it yourself, then tick it off. Nothing is posted by the app.</T>
        {actor !== 'moderator' ? <Button title="Act as the test moderator" icon="shield-checkmark-outline" onPress={() => setActor('moderator')} /> : null}
      </Card>
      {list.down.length ? (
        <Card style={{ gap: 12, borderWidth: 3, borderColor: t.danger }}>
          <T style={{ fontWeight: '800', fontSize: 19 }} color={t.danger}>Take down now</T>
          {list.down.map((x) => (
            <View key={x.key} style={{ gap: 6 }}>
              <T style={{ fontWeight: '800' }}>{line(x)}</T><T>{x.why}.</T>
              <T variant="small">You put it up on {new Date(x.yes.upAt!).toLocaleDateString()}.</T>
              <Button title="I’ve taken it down" icon="checkmark" kind="secondary" onPress={() => run(x.key, 'down', 'Thank you')} />
            </View>
          ))}
        </Card>
      ) : null}
      <T style={{ fontWeight: '800', fontSize: 19 }}>{list.ready.length ? 'Ready to share' : actor === 'moderator' ? 'Nothing to share yet' : ''}</T>
      {list.ready.map((x) => (
        <Card key={x.key} style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Image source={{ uri: x.post!.photo }} style={{ width: 76, height: 76, borderRadius: 10, backgroundColor: t.cardAlt }} accessibilityLabel={`The photo from ${x.yes.place}`} />
            <View style={{ flex: 1 }}><T style={{ fontWeight: '800' }}>{line(x)}</T><T variant="small" numberOfLines={3}>{x.post!.caption}</T><T variant="small" color={t.muted}>Said yes {new Date(x.yes.at).toLocaleDateString()} · words {x.yes.version}</T></View>
          </View>
          {open === x.key ? <Finished x={x} onUp={() => run(x.key, 'up', 'Ticked off')} /> : <Button title="Make the picture" icon="image-outline" onPress={() => setOpen(x.key)} />}
        </Card>
      ))}
      {list.up.length ? <Card style={{ gap: 10 }}><T style={{ fontWeight: '800' }}>On our pages now</T>{list.up.map((x) => <T key={x.key}>{line(x)}, since {new Date(x.yes.upAt!).toLocaleDateString()}</T>)}</Card> : null}
    </ScrollView>
  );
}
/** The finished picture, exactly what they agreed to: no day on it, the name only if they chose one, and a plain car or walker rather than anybody's own. */
function Finished({ x, onUp }: { x: ToShare; onUp: () => void }) {
  const { width } = useWindowDimensions(), look: StampLook = stampLook(useApp((s) => s.palette)), p = x.post!, c = p.card, svg = useRef<Svg>(null), seen = useRef(new Set<string>()), [shape, setShape] = useState<Shape>('post'), [busy, setBusy] = useState(false);
  const photos: CardPhoto[] = [{ uri: p.photo!, ratio: p.photoRatio ?? 1.5 }, ...(c?.photos ?? [])], H = tripCardHeight(shape), w = Math.min(width - 72, 400), line = c?.line || (p.caption.length <= 70 ? p.caption : '');
  const save = async () => {
    setBusy(true);
    try {
      const set = () => seen.current.has('map') && photos.every((q) => seen.current.has(q.uri));
      for (let i = 0; i < 120 && !set(); i++) await new Promise((r) => setTimeout(r, 100));
      if (!set()) throw new Error('not ready');
      for (let i = 0; i < 25 && !seen.current.has('figure'); i++) await new Promise((r) => setTimeout(r, 100));
      await sendPicture(await makePicture(svg.current as unknown as Drawn, { height: H, laid: { width: LAID, height: (LAID * H) / CARD_W }, photo: true }));
    } catch { toast('The picture couldn’t be made. Please try again.', 'alert-circle'); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: 12 }}>
      <View style={{ width: w, height: (w * H) / CARD_W, alignSelf: 'center' }} accessible accessibilityRole="image" accessibilityLabel={`The finished postcard from ${x.yes.place}`}>
        <View style={{ width: LAID, height: (LAID * H) / CARD_W, transformOrigin: 'top left', transform: [{ scale: w / LAID }] }}>
          <TripCardArt key={shape} shape={shape} look={look} lead="photo" mine={false} photos={photos} width={LAID} drawing={svg} onMap={() => { seen.current.add('map'); }} onFigure={() => { seen.current.add('figure'); }} onPhoto={(u) => { seen.current.add(u); }}
            words={{ kept: isSecret(p.place), figure: c?.figure ?? null, tail: c?.figure ? c.tail : null, name: p.place.name, line, day: null, credit: creditFor(x.yes.name) }}
            map={isSecret(p.place) ? null : { way: c?.way ?? [], fresh: c?.fresh ?? [], pin: { name: p.place.name, lonlat: p.place.lonlat }, by: c?.by ?? null }} />
        </View>
      </View>
      <Segmented<Shape> options={[{ key: 'post', label: 'Post' }, { key: 'story', label: 'Story' }]} value={shape} onChange={(s) => { seen.current.clear(); setShape(s); }} />
      <Button title="Save the picture" icon="download-outline" kind="cta" loading={busy} onPress={save} />
      <Button title="Copy or send the words" icon="text" kind="secondary" onPress={() => { Share.share({ message: wordsWith(x) }).catch(() => {}); }} />
      <Button title="I’ve posted it" icon="checkmark" kind="secondary" onPress={onUp} />
    </View>
  );
}
