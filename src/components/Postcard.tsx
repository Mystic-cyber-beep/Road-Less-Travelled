import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, PanResponder, Pressable, StyleProp, StyleSheet, View, ViewStyle, useWindowDimensions } from 'react-native';
import Svg, { G } from 'react-native-svg';
import { MAP_CREDIT, PHOTO, STAMP, markDay, ringLetters } from '../core/postcard';
import type { SceneId } from '../core/postcard';
import { deviceLocale } from '../core/units';
import { Spot, Stamp, useStamp } from '../services/stamp';
import { useApp } from '../state/store';
import { HAND_FONT, cardShadow, useTheme } from '../theme';
import { CardScene, INK, MapArt, PAPER_WHITE, PostmarkArt, PushPin, StampArt, stampLook } from './PostcardArt';
import { T } from './ui';

/**
 * The postcard: how a place looks anywhere in the app. The photo comes first and has nothing written on it; its name,
 * a line in handwriting, a stamp made from its own map and the postmark are on the white below. Turn it over for the
 * big map and the rest. (The card with its name across the photo is only for one somebody makes to send: PostcardArt.)
 *
 *   <Postcard name="Rapid Bay" width={w} photo={{ src: uri, credit: 'Photo: zac, CC BY-SA 4.0' }}
 *     spot={publicSpot(place)} line="You come over the hill and just stop talking." day={at} town="Fleurieu" onPress={open} />
 *
 * Privacy: `spot` only comes from services/stamp.ts. publicSpot() is null for anything private, and the card then has a
 * drawn stamp; wideSpot() shows only roughly where. `name`, `town` and the words are printed as given, so leave a
 * private place's town out if it says too much.
 */
export interface PostcardProps {
  name: string;
  /** the whole card's width, from about 150 */
  width: number;
  /** the picture's height over its width: 0.67 is a postcard, 1.25 is upright */
  ratio?: number;
  /** `credit` has to be said, so it can't be forgotten: null for the person's own photo */
  photo?: { src: number | string | { uri: string; headers?: Record<string, string> }; credit: string | null } | null;
  /** without a photo, show the place's own map across the whole card */
  map?: boolean;
  /** without either: which drawing */
  scene?: SceneId;
  spot?: Spot | null;
  /** the handwritten line */
  line?: string | null;
  /** the day somebody was there, or is going: the postmark. Leave it out for "one day"; `month` prints only the month and year */
  day?: number | Date | { month: number | Date } | null;
  town?: string | null;
  /** lying a little crooked, always the same way for the same name; or degrees; or false for straight */
  tilt?: boolean | number;
  /** the person looking has been there, or likes it: the postmark is solid red and says so, with or without a day */
  mark?: 'been' | 'liked' | null;
  /** saved: held up with a pin, which stands about 30 above the card */
  pinned?: boolean;
  /**
   * The other side: a big map, the handwritten line again and `text` in plain letters. `spot` is for a map that shows
   * more than the stamp does, such as sharedLine() for a drive.
   */
  back?: { /** the handwritten line, when it is only on this side */ line?: string | null; text?: string | null; facts?: (string | null | undefined | false)[]; children?: ReactNode; spot?: Spot | null } | null;
  onPress?: () => void;
  /** pressing twice quickly; a single press then waits a quarter of a second to see */
  onDoublePress?: () => void;
  /** a sideways swipe turns a card that has a back; false where swiping does something else */
  swipe?: boolean;
  /** drawn on the photo. Not for people's own photos: Kara wants those left alone */
  over?: ReactNode | ((w: number, h: number) => ReactNode);
  onPhotoFailed?: () => void;
  /** what a screen reader says instead of the card's own words */
  label?: string;
  /** it sits inside a button that has its own label: the card then says nothing itself */
  inButton?: boolean;
  /** only where the credits are shown as soon as it is opened, for small cards in a wall */
  creditElsewhere?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Only the back, for a screen that shows the photo its own way and does the turning: `onTurn` is its turn button. */
export const PostcardBack = ({ onTurn, ...p }: Omit<PostcardProps, 'onPress' | 'onDoublePress' | 'swipe' | 'over'> & { onTurn: () => void }) => <Card tilt={false} {...p} back={p.back ?? {}} swipe={false} onTurn={onTurn} />;
export const Postcard = (p: PostcardProps) => <Card {...p} />;

function Card({ onTurn, name, width, ratio = 0.67, photo, map, scene = 'road', spot, line, day, town, tilt = true, mark: stamped, pinned, back, onPress, onDoublePress, swipe = true, over, onPhotoFailed, label, inButton, creditElsewhere, style }: PostcardProps & { onTurn?: () => void }) {
  const t = useTheme(), { fontScale } = useWindowDimensions(), look = stampLook(useApp((s) => s.palette), t.dark), L = deviceLocale();
  const [turned, setTurned] = useState(!!onTurn), [failed, setFailed] = useState<unknown>(null), [tall, setTall] = useState(0);
  const flip = useRef(new Animated.Value(0)).current, turning = useRef(false);
  useEffect(() => { stillNow(); }, []); // ask before the first turn

  const small = width < 240, pad = Math.max(6, Math.round(width * 0.024)), w = width - pad * 2, h = Math.round(w * ratio);
  const src = photo?.src ?? null, id = src && typeof src === 'object' ? src.uri : src, shown = src != null && failed !== id;
  const month = day != null && typeof day === 'object' && 'month' in day ? new Date(day.month) : null, date = month ?? (day != null ? new Date(day as number | Date) : null);
  const said = stamped === 'been' ? 'Been' : stamped === 'liked' ? 'Loved' : null, dated = date ? markDay(date, L, !!month) : null;
  const marks: [string, string, string] | null = dated ? [said ?? dated[0], dated[1], dated[2]] : said ? ['', said, ''] : null;
  const mapH = Math.round(w * Math.min(0.8, Math.max(0.55, ratio * 0.75))); // the back's map
  const mapSize = useMemo(() => ({ w: 600, h: Math.round(600 * (turned ? mapH / w : ratio)) }), [turned, mapH, w, ratio]);
  const stamp = useStamp(spot), far = back?.spot ?? spot, wide = useStamp(turned ? far : map && !shown ? spot : null, mapSize);
  const drawing = (s: Spot, m: Stamp) => ({ ...m, spot: s.show === 'nothing' ? [] : s.at, line: s.show === 'line' });
  const credit = [photo && shown ? photo.credit : null, stamp || wide ? '© OpenStreetMap' : null].filter(Boolean).join(' · '), canTurn = !!back;

  const turn = onTurn ?? (() => {
    if (turning.current) return;
    turning.current = true;
    const go = (toValue: number, then: () => void) => Animated.timing(flip, { toValue, duration: 150, useNativeDriver: true }).start(then);
    const done = () => { turning.current = false; };
    if (stillNow()) { setTurned((x) => !x); done(); return; }
    go(1, () => { setTurned((x) => !x); flip.setValue(-1); go(0, done); });
  });

  const full = date ? date.toLocaleDateString(L, month ? { month: 'long', year: 'numeric' } : { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : null;
  const says = label ?? [name, line, town, full, stamped === 'been' ? 'You’ve been here' : stamped === 'liked' ? 'You love this' : null, pinned ? 'Saved' : null, creditElsewhere ? null : credit].filter(Boolean).join('. ');
  const degrees = tilt === true ? lean(name) : tilt || 0;
  const single = onPress ?? (canTurn ? turn : undefined), waiting = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (waiting.current) clearTimeout(waiting.current); }, []);
  const press = !onDoublePress ? single : () => {
    if (waiting.current) { clearTimeout(waiting.current); waiting.current = null; onDoublePress(); return; }
    waiting.current = setTimeout(() => { waiting.current = null; single?.(); }, 250);
  };
  const turnNow = useRef(turn); turnNow.current = turn;
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 1.8,
    onPanResponderRelease: (_, g) => { if (Math.abs(g.dx) > 36) turnNow.current(); },
  }), []);

  /** The stamp, with the postmark's ink run across it. On a small card only the stamp: the day is in words there. */
  const post = (sw: number, mw: number, ring: boolean) => {
    const sh = Math.round((sw * EDGE.h) / EDGE.w), over = Math.round(mw * 0.14), inked = !!marks && mw > 0;
    return (
      <View style={{ width: inked ? sw + mw - over : sw, height: Math.max(sh, inked ? mw : 0) }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Svg width={sw} height={sh} viewBox={`-26 -26 ${EDGE.w} ${EDGE.h}`} style={{ position: 'absolute', right: 0, top: 0, transform: [{ rotate: '4deg' }] }}>
          <StampArt look={look} edge="#F0E1C8" stamp={stamp && spot ? drawing(spot, stamp) : null} />
        </Svg>
        {inked ? (
          <Lands on={!!said} from={2.1} style={{ position: 'absolute', left: 0, bottom: 0 }}>
            <Svg width={mw} height={mw} viewBox="-100 -100 200 200" style={{ transform: [{ rotate: '-9deg' }] }}><PostmarkArt day={marks!} town={ring ? town : null} red={!!said} /></Svg>
          </Lands>
        ) : null}
      </View>
    );
  };
  const turner = canTurn ? (
    <Pressable onPress={turn} accessibilityRole="button" accessibilityLabel={turned ? `Turn ${name} back to the front` : `Turn ${name} over`}
      style={({ pressed }) => ({ position: 'absolute', right: 2, bottom: 0, width: 48, height: 48, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}>
      <Ionicons name="sync" size={22} color={INK} />
    </Pressable>
  ) : null;
  const print = (x: string) => <T cap={1.6} color={QUIET} style={{ fontSize: 12, lineHeight: 16 }}>{x}</T>;
  const hand = small ? 19 : 25;
  const written = line ? <T cap={1.5} color={INK} style={{ fontFamily: HAND_FONT, fontSize: hand, lineHeight: Math.round(hand * 1.1), marginTop: 4 }}>{line}</T> : null, under = fontScale > 1.3; // large text: the whole width for it
  const front = (
    <View style={{ padding: pad, paddingBottom: small ? 8 : 6 }}>
      <View style={{ width: w, height: h, borderRadius: 2, overflow: 'hidden', backgroundColor: '#123B45' }}>
        {shown ? <Image source={(typeof src === 'string' ? { uri: src } : src) as any} recyclingKey={String(id)} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="disk" onError={() => { setFailed(id); onPhotoFailed?.(); }} accessible={false} />
          : map && spot && wide ? <Svg width={w} height={h} viewBox={`0 0 ${mapSize.w} ${mapSize.h}`}><MapArt look={look} stamp={drawing(spot, wide)} size={mapSize} /></Svg>
            : <Svg width={w} height={h} viewBox={`0 0 ${PHOTO.w} ${PHOTO.h}`} preserveAspectRatio="xMidYMid slice"><G><CardScene id={scene} /></G></Svg>}
        {shown && over ? <View pointerEvents="none" style={StyleSheet.absoluteFill}>{typeof over === 'function' ? over(w, h) : over}</View> : null}
      </View>
      <View style={{ flexDirection: 'row', gap: small ? 6 : 12, paddingTop: small ? 8 : 11, paddingHorizontal: small ? 2 : 5 }}>
        <View style={{ flex: 1 }}>
          <T variant="displaySm" cap={1.4} color={INK} style={small ? { fontSize: 16, lineHeight: 19 } : undefined}>{name}</T>
          {town ? <T variant="small" color={QUIET}>{town}</T> : null}
          {small && (dated || said) ? <T variant="small" color={said ? RED_INK : QUIET} style={said ? { fontWeight: '700' } : undefined}>{[said, dated && [dated[1], dated[2]].join(' ')].filter(Boolean).join(', ')}</T> : null}
          {under ? null : written}
        </View>
        {small ? post(36, 0, false) : post(52, 66, false)}
      </View>
      {under && written ? <View style={{ paddingHorizontal: small ? 2 : 5 }}>{written}</View> : null}
      {(credit && !creditElsewhere) || canTurn ? <View style={{ minHeight: canTurn ? 40 : 0, justifyContent: 'center', paddingTop: 4, paddingLeft: small ? 2 : 5, paddingRight: canTurn ? 50 : 0 }}>{credit && !creditElsewhere ? print(credit) : null}</View> : null}
    </View>
  );
  const facts = (back?.facts ?? []).filter((x): x is string => !!x), backLine = back?.line ?? line, text = back?.text && back.text !== backLine ? back.text : null;
  const ring = !small && !!town && !!ringLetters(town, RING.r, RING.size);
  // the back: a big map, then the words. It grows as tall as its words need; nothing is cut off
  const behind = turned ? (
    <View style={{ minHeight: tall, padding: pad, paddingBottom: 6 }}>
      <View style={{ width: w, height: mapH, borderRadius: 2, overflow: 'hidden', backgroundColor: '#123B45' }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {far && wide ? <Svg width={w} height={mapH} viewBox={`0 0 ${mapSize.w} ${mapSize.h}`} preserveAspectRatio="xMidYMid slice"><MapArt look={look} stamp={drawing(far, wide)} size={mapSize} /></Svg>
          : <Svg width={w} height={mapH} viewBox={`0 0 ${PHOTO.w} ${PHOTO.h}`} preserveAspectRatio="xMidYMid slice"><G><CardScene id={scene} /></G></Svg>}
      </View>
      <View style={{ paddingHorizontal: small ? 2 : 8, paddingTop: 12, gap: 9, flexGrow: 1 }}>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1, gap: 6 }}>
            {backLine ? <T cap={1.5} color={INK} style={{ fontFamily: HAND_FONT, fontSize: hand + 1, lineHeight: Math.round(hand * 1.15) }}>{backLine}</T> : <T variant="displaySm" cap={1.4} color={INK} style={small ? { fontSize: 16, lineHeight: 19 } : undefined}>{name}</T>}
          </View>
          {small ? post(36, 0, false) : post(60, ring ? 98 : 78, ring)}
        </View>
        {text ? <T color={INK}>{text}</T> : null}
        {[[backLine ? name : null, town].filter(Boolean).join(', '), full, ...facts].filter((x): x is string => !!x).map((x, i) => <Ruled key={i}><T variant="small" color={INK} style={i ? undefined : { fontWeight: '700' }}>{x}</T></Ruled>)}
        {back?.children}
      </View>
      <View style={{ minHeight: 48, marginTop: 6, paddingLeft: small ? 2 : 8, paddingRight: 50, justifyContent: 'center' }}>
        {photo?.credit && !creditElsewhere ? print(photo.credit) : null}
        {wide || stamp ? print(MAP_CREDIT) : null}
      </View>
    </View>
  ) : null;

  return (
    <Animated.View {...(canTurn && swipe ? pan.panHandlers : null)} style={[{ width, alignSelf: 'flex-start', borderRadius: 5, backgroundColor: PAPER_WHITE, ...cardShadow(t), shadowOpacity: 0.26 }, style,
      { transform: [{ perspective: 1100 }, { rotateY: flip.interpolate({ inputRange: [-1, 0, 1], outputRange: ['-90deg', '0deg', '90deg'] }) }, { rotate: `${degrees}deg` }] }]}>
      {turned ? behind : press
        ? <Pressable onPress={press} onLayout={(e) => setTall(e.nativeEvent.layout.height)} accessibilityRole="button" accessibilityLabel={says} accessibilityHint={onPress ? undefined : 'Turns the card over'} style={({ pressed }) => pressed && { opacity: 0.92 }}>{front}</Pressable>
        : <View accessible={!inButton} accessibilityRole={inButton ? undefined : 'image'} accessibilityLabel={inButton ? undefined : says}>{front}</View>}
<View pointerEvents="none" style={{ position: 'absolute', left: Math.round(width * 0.07), top: pad - (small ? 34 : 40) }}>
        <Lands on={!!pinned} from={1.7} drop={-34}>{pinned && !turned ? <Svg width={small ? 24 : 28} height={small ? 34 : 39} viewBox="0 0 60 84"><PushPin /></Svg> : null}</Lands>
      </View>
      {turner}
    </Animated.View>
  );
}

/** Comes down onto the card when `on` turns true while it is being looked at; already on, it is just there. */
function Lands({ on, from, drop = 0, style, children }: { on: boolean; from: number; drop?: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const v = useRef(new Animated.Value(1)).current, was = useRef(on);
  if (on && !was.current && !stillNow()) v.setValue(0); // before it is first drawn, so it never shows in place and then jumps
  useEffect(() => {
    if (on && !was.current && !stillNow()) Animated.spring(v, { toValue: 1, friction: 5, tension: 170, useNativeDriver: true }).start();
    was.current = on;
  }, [on]);
  return <Animated.View style={[style, { opacity: v.interpolate({ inputRange: [0, 0.35], outputRange: [0, 1], extrapolate: 'clamp' }), transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [drop, 0] }) }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [from, 1] }) }] }]}>{children}</Animated.View>;
}

/** The phone's "reduce motion" setting, asked for once for every card there is. */
let still: boolean | null = null;
const stillNow = () => {
  if (still === null) {
    still = false;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => { still = v; }).catch(() => {});
    AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => { still = v; });
  }
  return still;
};

const Ruled = ({ children }: { children: ReactNode }) => <View style={{ borderBottomWidth: 1.5, borderColor: '#D9C9B4', paddingBottom: 3 }}>{children}</View>;
const QUIET = '#5F4A40', RED_INK = '#A92C10';
/** The stamp's drawing with its punched edge and shadow round it, and the postmark's ring of letters. */
const EDGE = { w: STAMP.w + 60, h: STAMP.h + 64 }, RING = { r: 72, size: 24 };
/** Between 1 and 2.2 degrees to either side: the same card always lies the same way. */
const lean = (s: string) => { let n = 7; for (const c of s) n = (n * 31 + c.charCodeAt(0)) % 997; return (n % 2 ? 1 : -1) * (1 + (n % 13) / 10); };
