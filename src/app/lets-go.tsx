import { Barlow_500Medium } from '@expo-google-fonts/barlow/500Medium';
import { Ionicons } from '@expo/vector-icons';
import { useFonts } from 'expo-font';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Keyboard, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import Svg from 'react-native-svg';
import { KeyboardScroll, KeyboardScrollHandle, revealOnFocus } from '../components/KeyboardScroll';
import { CardScene, Postcard } from '../components/Postcard';
import { useReduceMotion } from '../components/TripMap';
import { Button, Input, T } from '../components/ui';
import { CARD_W, CREDIT, cardCredit, cardHeight, cardName, dayChoices, dayKey, handLine, moreDays, wrapWords } from '../core/postcard';
import { pinAsPlace } from '../core/pins';
import { deviceLocale } from '../core/units';
import { catalogue, matchCatalogue, asPlace, searchCatalogue } from '../services/catalogue';
import { placeFromParam, usePlaceGallery } from '../services/placeGallery';
import { usePins } from '../services/pins';
import { CardPicture, Drawn, Idea, LITTLE, chooseOwn, clearOld, hasPicture, ideaFromSaved, ideaOf, makePicture, picturedIdeas, pictureFor, planIt, sendPicture, stampMap, thumbOf, typed } from '../services/postcard';
import { mapState } from '../state/mapState';
import { toast } from '../state/store';
import { cardShadow, radius, useTheme } from '../theme';

/** The card is laid out this wide and shown smaller, so an iPhone's picture of it is sharp (services/postcard.ts). */
const LAID = 500;

/**
 * "Let's go": somewhere, a day, and a postcard that says so. As good for once round the block as for
 * the other side of the world. The picture is made here and goes only where the person sends it.
 */
export default function LetsGo() {
  const t = useTheme(), { width, fontScale } = useWindowDimensions(), still = useReduceMotion(), L = deviceLocale();
  const { p, saved } = useLocalSearchParams<{ p?: string; saved?: string }>();
  const [fonts, fontsFailed] = useFonts({ Barlow_500Medium, Caveat_700Bold: require('../../assets/fonts/Caveat_700Bold.ttf') });
  const now = useMemo(() => new Date(), []), choices = useMemo(() => dayChoices(now, L), [now]);
  const pins = usePins();
  const [came, setCame] = useState<Idea | null>(() => { const x = placeFromParam(p); return x ? ideaOf(x) : null; });
  const [picked, setPicked] = useState<Idea | null>(null);
  const [writing, setWriting] = useState(false), [words, setWords] = useState('');
  const [day, setDay] = useState<Date | null>(() => (choices.find((c) => c.date && (c.date.getDay() === 6 || c.date.getDay() === 0)) ?? choices[1]).date);
  const [more, setMore] = useState(false), [names, setNames] = useState('');
  const [own, setOwn] = useState<{ key: string; uri: string } | null>(null);
  const [pic, setPic] = useState<{ key: string; pic: CardPicture | null } | null>(null);
  const [stamp, setStamp] = useState<{ key: string; got: Awaited<ReturnType<typeof stampMap>> } | null>(null);
  const [busy, setBusy] = useState(false), [planned, setPlanned] = useState<Record<string, string>>({});
  const scroll = useRef<KeyboardScrollHandle>(null), svg = useRef<Svg>(null), drawn = useRef<string | null>(null), tilt = useRef(new Animated.Value(1)).current;

  useEffect(() => { clearOld(); if (saved) ideaFromSaved(saved).then((x) => x && setCame(x)).catch(() => {}); }, [saved]);

  const ideas = useMemo(() => {
    const mine = pins.pins.slice().reverse().map((x) => ideaOf(pinAsPlace(x))), near = mapState.userPos, shown = picturedIdeas(near);
    const close = near ? searchCatalogue({ near, photo: true }, 6).filter((e) => (e.distance ?? 1e9) < 150_000).map((e) => ideaOf(asPlace(e))) : [];
    const seen = new Set<string>(), first = [...mine.filter(hasPicture), ...mine.filter((i) => !hasPicture(i))].slice(0, 6);
    const lead = !came && !(first[0] && hasPicture(first[0])) ? shown.slice(0, 1) : []; // open on a photo, not a drawing
    return [...(came ? [came] : []), ...lead, ...first, ...(mine.length ? [] : shown.slice(0, 2)), LITTLE[0], LITTLE[1], ...close, ...shown, LITTLE[2], LITTLE[3]]
      .filter((i) => !seen.has(i.key) && !seen.has(i.name) && (seen.add(i.key), seen.add(i.name), true));
  }, [came, pins.pins]);
  const waiting = !!saved && !came;
  const base = writing ? (words.trim() ? typed(cardName(words)) : null) ?? picked ?? ideas[0] : picked ?? ideas[0];
  const idea: Idea = own?.key === base.key ? { ...base, own: own.uri } : base;
  const found = useMemo(() => (writing && words.trim().length > 2 ? matchCatalogue(words, 12).filter((m) => !m.close).slice(0, 4).map((m) => m.item) : []), [writing, words]);
  const regionOf = (id: string) => catalogue().regions.find((r) => r.id === id)?.name;

  const picKey = `${idea.key}|${idea.own ?? ''}`;
  useEffect(() => {
    let on = true;
    pictureFor(idea).catch(() => null).then((x) => { if (on) { drawn.current = null; setPic({ key: picKey, pic: x }); } });
    return () => { on = false; };
  }, [picKey]);
  useEffect(() => {
    let on = true;
    if (idea.spot) stampMap(idea.spot).then((got) => { if (on) setStamp({ key: idea.key, got }); });
    return () => { on = false; };
  }, [idea.key]);
  // a new place lands on the table
  useEffect(() => {
    if (still) { tilt.setValue(1); return; }
    tilt.setValue(0);
    Animated.spring(tilt, { toValue: 1, friction: 6, tension: 60, useNativeDriver: true }).start();
  }, [idea.key, still]);

  const photo = pic?.key === picKey ? pic.pic : null, map = stamp?.key === idea.key && idea.spot ? stamp.got : null;
  const ready = !waiting && (fonts || !!fontsFailed) && pic?.key === picKey && (!idea.spot || stamp?.key === idea.key);
  const line = handLine(names, day, now, L);
  const credit = wrapWords(cardCredit(photo, { map: !!map, drawing: !photo && !!idea.place }), CREDIT.width, CREDIT.size);
  const H = cardHeight(credit.length), cw = Math.min(width - 40, 560), k = cw / LAID;
  const state = useRef({ ready, src: photo?.src ?? null }); state.current = { ready, src: photo?.src ?? null };

  const choose = (i: Idea) => { Keyboard.dismiss(); setWriting(false); setWords(''); setPicked(i); scroll.current?.top(); };
  const send = async () => {
    if (busy) return;
    Keyboard.dismiss(); setBusy(true); scroll.current?.top(); // it has to be on the screen to be drawn
    try {
      const set = () => state.current.ready && (state.current.src == null || drawn.current === String(state.current.src));
      for (let i = 0; i < 80 && !set(); i++) await new Promise((r) => setTimeout(r, 100));
      if (!set()) throw new Error('not ready');
      await new Promise((r) => setTimeout(r, 120));
      const uri = await makePicture(svg.current as unknown as Drawn, { height: H, laid: { width: LAID, height: (LAID * H) / CARD_W }, photo: !!photo });
      await sendPicture(uri);
    } catch { toast('The postcard couldn’t be made. Please try again.', 'alert-circle'); } finally { setBusy(false); }
  };
  const planKey = `${idea.key}|${idea.name}|${day ? dayKey(day) : ''}`, planId = planned[planKey];
  const planning = useRef(false);
  const plan = async () => {
    if (planId) { router.push({ pathname: '/trip/[id]', params: { id: planId } }); return; }
    if (planning.current) return;
    planning.current = true;
    try { const id = await planIt(idea, day); setPlanned((x) => ({ ...x, [planKey]: id })); toast('It’s in My Trips', 'checkmark-circle'); } catch { toast('That couldn’t be saved. Please try again.', 'alert-circle'); } finally { planning.current = false; }
  };
  const usePhoto = async () => {
    try { const uri = await chooseOwn(); if (uri) { setOwn({ key: base.key, uri }); scroll.current?.top(); } } catch { toast('That photo couldn’t be used. Try another.', 'alert-circle'); }
  };

  const dayOn = day ? dayKey(day) : 'someday', other = !choices.some((c) => c.key === dayOn);
  const tile = (on: boolean) => ({ minHeight: 50, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 15, justifyContent: 'center' as const, backgroundColor: on ? t.text : t.cardAlt });
  const heading = (s: string) => <T variant="displaySm" style={{ fontSize: 21, lineHeight: 26 }}>{s}</T>;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardScroll ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24, gap: 22 }}>
        <T variant="display" cap={1.2} style={{ fontSize: 50, lineHeight: 54, letterSpacing: -1 }}>Let’s go.</T>

        <Animated.View accessible accessibilityRole="image" accessibilityLabel={`Your postcard. ${idea.name}? ${line} ${credit.join(' ')}`}
          style={{ width: cw, height: (cw * H) / CARD_W, alignSelf: 'center', borderRadius: 6, backgroundColor: '#FFFDF8', ...cardShadow(t), shadowOpacity: 0.3, elevation: 10,
            transform: [{ translateY: tilt.interpolate({ inputRange: [0, 1], outputRange: [-26, 0] }) }, { rotate: tilt.interpolate({ inputRange: [0, 1], outputRange: ['-7deg', '-2deg'] }) }] }}>
          <View style={{ width: LAID, height: (LAID * H) / CARD_W, transformOrigin: 'top left', transform: [{ scale: k }] }}>
            {fonts || fontsFailed ? (
              <Postcard drawing={svg} width={LAID} name={idea.name} line={line} credit={credit} photo={photo?.src ?? null} scene={idea.scene} stamp={map && idea.spot ? { ...map, spot: idea.spot } : null}
                onPhoto={() => { drawn.current = String(photo?.src); }} onPhotoFailed={() => setPic({ key: picKey, pic: null })} />
            ) : null}
          </View>
        </Animated.View>

        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
            {heading('Where?')}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 20, maxWidth: '100%', flexShrink: 1 }}>
              <TextLink icon={writing ? 'close' : 'create-outline'} label={writing ? 'Back' : 'Type it'} onPress={() => { setWriting((x) => !x); setWords(''); }} />
              <TextLink icon="image-outline" label="My photo" spoken={`Use my own photo for ${idea.name}`} onPress={usePhoto} />
            </View>
          </View>
          {writing ? (
            <View style={{ gap: 8 }}>
              <Input label="Anywhere at all" value={words} onChangeText={setWords} placeholder="e.g. Nan’s, or Kangaroo Island" maxLength={48} autoFocus returnKeyType="done" {...revealOnFocus(scroll)} />
              {found.map((e) => (
                <Pressable key={e.id} onPress={() => choose(ideaOf(asPlace(e)))} accessibilityRole="button" accessibilityLabel={`Use ${e.name}, ${regionOf(e.region) ?? ''}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingHorizontal: 14, paddingVertical: 6, borderRadius: radius.md, backgroundColor: t.card, borderWidth: 1, borderColor: t.border }}>
                  <Ionicons name="location" size={20} color={t.accentText} /><View style={{ flex: 1 }}><T style={{ fontWeight: '700' }}>{e.name}</T><T variant="small">{regionOf(e.region) ?? ''}</T></View>
                </Pressable>
              ))}
            </View>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 6, gap: 14 }}>
              {ideas.map((i) => <IdeaTile key={i.key} idea={i} on={i.key === idea.key} onPress={() => choose(i)} size={fontScale > 1.3 ? 118 : 96} />)}
            </ScrollView>
          )}
        </View>

        <View style={{ gap: 10 }}>
          {heading('When?')}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 9 }}>
            {choices.map((c) => (
              <Pressable key={c.key} onPress={() => { setDay(c.date); setMore(false); }} accessibilityRole="radio" accessibilityState={{ selected: c.key === dayOn }} accessibilityLabel={c.label} style={tile(c.key === dayOn)}>
                <T style={{ fontWeight: '700' }} color={c.key === dayOn ? t.bg : t.text}>{c.label}</T>
              </Pressable>
            ))}
            <Pressable onPress={() => setMore((x) => !x)} accessibilityRole="button" accessibilityState={{ expanded: more }} accessibilityLabel={other && day ? `Another day, ${day.toLocaleDateString(L, { weekday: 'long', day: 'numeric', month: 'long' })}` : 'Another day'} style={tile(other)}>
              <T style={{ fontWeight: '700' }} color={other ? t.bg : t.text}>{other && day ? day.toLocaleDateString(L, { weekday: 'short', day: 'numeric', month: 'short' }) : 'Another day'}</T>
            </Pressable>
          </View>
          {more ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}>
              {moreDays(now).slice(2).map((d) => { const on = dayKey(d) === dayOn; return (
                <Pressable key={dayKey(d)} onPress={() => setDay(d)} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={d.toLocaleDateString(L, { weekday: 'long', day: 'numeric', month: 'long' })}
                  style={{ minWidth: 62, minHeight: 78, paddingHorizontal: 8, paddingVertical: 8, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? t.text : t.cardAlt }}>
                  <T variant="small" cap={1.3} color={on ? t.bg : t.text}>{d.toLocaleDateString(L, { weekday: 'short' })}</T>
                  <T cap={1.3} style={{ fontFamily: 'Barlow_700Bold', fontSize: 23, lineHeight: 28 }} color={on ? t.bg : t.text}>{String(d.getDate())}</T>
                  <T variant="small" cap={1.3} color={on ? t.bg : t.text}>{d.toLocaleDateString(L, { month: 'short' })}</T>
                </Pressable>
              ); })}
            </ScrollView>
          ) : null}
        </View>

        <View style={{ gap: 10 }}>
          {heading('Who’s coming?')}
          <Input label="Only written on the card, if you like" value={names} onChangeText={setNames} placeholder="e.g. Maya & Tom" maxLength={40} autoCapitalize="words" autoComplete="off" returnKeyType="done" {...revealOnFocus(scroll)} />
        </View>

        <Pressable onPress={plan} accessibilityRole="button" accessibilityLabel={planId ? 'Open it in My Trips' : `Keep ${idea.name} as a trip on this phone`}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, padding: 14, borderRadius: radius.lg, backgroundColor: t.card, borderWidth: 1, borderColor: t.border, opacity: pressed ? 0.8 : 1 })}>
          <Ionicons name={planId ? 'checkmark-circle' : 'bookmark-outline'} size={26} color={t.primary} />
          <View style={{ flex: 1 }}><T style={{ fontWeight: '800' }}>{planId ? 'It’s in My Trips' : 'Keep it as a trip'}</T><T variant="small">{planId ? 'Open it' : 'On this phone, just for you'}</T></View>
          <Ionicons name="chevron-forward" size={18} color={t.muted} />
        </Pressable>
      </KeyboardScroll>
      <View style={{ paddingHorizontal: 18, paddingTop: 10, paddingBottom: 14, backgroundColor: t.bg }}>
        <Button title="Send the postcard" icon="paper-plane" kind="cta" size="lg" loading={busy} onPress={send} style={{ borderRadius: 18, minHeight: 60 }} />
      </View>
    </View>
  );
}

function TextLink({ icon, label, spoken, onPress }: { icon: any; label: string; spoken?: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={spoken ?? label} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 48, alignSelf: 'flex-start', opacity: pressed ? 0.6 : 1 })}>
      <Ionicons name={icon} size={20} color={t.primary} /><T cap={1.6} style={{ fontWeight: '700' }} color={t.primary}>{label}</T>
    </Pressable>
  );
}

function IdeaTile({ idea, on, onPress, size }: { idea: Idea; on: boolean; onPress: () => void; size: number }) {
  const t = useTheme(), pic = thumbOf(idea, usePlaceGallery(idea.own ? null : idea.place));
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={idea.name} style={{ width: size, gap: 7 }}>
      <View style={{ width: size, height: size, borderRadius: 18, overflow: 'hidden', backgroundColor: t.cardAlt }}>
        {pic ? <Image source={pic as any} style={{ width: size, height: size }} contentFit="cover" cachePolicy="disk" /> : <Svg width={size} height={size} viewBox="260 0 954 954"><CardScene id={idea.scene} /></Svg>}
      </View>
      {on ? <View pointerEvents="none" style={{ position: 'absolute', left: -5, top: -5, width: size + 10, height: size + 10, borderRadius: 23, borderWidth: 3.5, borderColor: t.text }} /> : null}
      <T cap={1.4} numberOfLines={2} center style={{ fontSize: 14, lineHeight: 18, fontWeight: '700' }}>{idea.name}</T>
    </Pressable>
  );
}
