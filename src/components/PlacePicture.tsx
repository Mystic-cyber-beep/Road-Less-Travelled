import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { ReactNode, useEffect, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { SHOW } from '../config/release';
import { idsOf } from '../core/canonical';
import { nameSize } from '../core/closer';
import { SPOT, Scene, deepOf, lookFor, placeStill, sceneOf } from '../core/placePoster';
import { PLACE_KINDS, Place } from '../core/places';
import { CREDIT, Look, lookOf, mix } from '../core/posterMap';
import { Contribution, ownPhotoFor } from '../services/contributions';
import { GalleryPhoto, hasKnownPhoto, placeParam } from '../services/placeGallery';
import { publicSpot, useStill } from '../services/placePosters';
import { useApp } from '../state/store';
import { PlacePhoto } from './PlacePhoto';
import { T } from './ui';

/** What goes under a picture made from the map: that it is one, and whose map it is. */
export const ART_CREDIT = `Drawn from the map, not a photo. ${CREDIT}`;
/** The same while it is only flat shapes, before the map's picture is made. */
export const DRAWN_CREDIT = 'A drawing, not a photo';
export const ART_LINK = 'https://www.openstreetmap.org/copyright';
export const lookOfPlace = (p: Place): Look => { const s = publicSpot(p); return lookOf(lookFor(s?.id ?? p.id, s?.kind ?? p.kind)); };
const CREAM = '#FFF6E6';

export interface PlacePictureProps {
  place: Place; width: number; height: number; radius?: number;
  onPress?: () => void; onLongPress?: () => void;
  /** a photo an earlier card in the same list leads with (as in PlacePhoto) */
  avoid?: string | null;
  /** a line under the name on a drawn picture, such as where it is */
  sub?: string;
  /** "Been here? Add the first photo" on a drawn picture. On by default where there's room */
  invite?: boolean;
  /** passed on to PlacePhoto when there is a photo */
  noCount?: boolean; bareCredit?: boolean; shade?: ReactNode;
}

/**
 * A place's checked, credited photo when there is one. Otherwise a poster of that very spot, drawn from the map, with its
 * name: never a grey box, and never anything that could be taken for a photo.
 */
export function PlacePicture({ sub, invite, ...p }: PlacePictureProps) {
  const known = hasKnownPhoto(p.place) || !!p.place.route || p.place.id.startsWith('scenic:');
  const own = useOwnPhoto(p.place, !known);
  if (own) return <OwnPhoto {...p} own={own} />;
  return <PlacePhoto {...p} fallback={(failed) => <PlaceArt {...p} sub={sub} invite={invite ?? !known} wait={known && !failed} />} />;
}

/** Their own photo of this place, if they've added one on this phone. */
export function useOwnPhoto(place: Place, want = true): Contribution | null {
  const v = useApp((s) => s.dataVersion), [own, setOwn] = useState<Contribution | null>(null), ids = idsOf(place);
  useEffect(() => {
    if (!want) { setOwn(null); return; }
    let live = true;
    ownPhotoFor(ids).then((x) => { if (live) setOwn(x); }).catch(() => {});
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids.join(), v, want]);
  return own && ids.includes(own.placeId) ? own : null;
}
export const ownCredit = (c: Contribution) => `Photo: ${c.creditName}, kept on this phone`;

function OwnPhoto({ own, place, width, height, radius = 0, onPress, onLongPress, shade, bareCredit }: PlacePictureProps & { own: Contribution }) {
  return (
    <View style={{ width, height, borderRadius: radius, overflow: 'hidden' }}>
      <Pressable onPress={onPress} onLongPress={onLongPress} disabled={!onPress && !onLongPress} accessibilityRole={onPress ? 'button' : 'image'} accessibilityLabel={`Your photo of ${place.name ?? 'this place'}`}>
        <Image source={{ uri: own.local }} style={{ width, height }} contentFit="cover" />
      </Pressable>
      {shade}
      <View pointerEvents="none" style={bareCredit ? { position: 'absolute', left: 20, right: 20, bottom: 6 } : { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#0000008C', paddingHorizontal: 10, paddingVertical: 4 }}>
        <T cap={1.4} numberOfLines={2} style={{ color: '#fff', fontSize: width < 200 ? 9 : 11 }}>{ownCredit(own)}</T>
      </View>
    </View>
  );
}

/**
 * The drawn picture by itself. `bare`: no words at all, for a screen that sets the name over it; that screen must show
 * the credit (see onMap), and can put AddFirstPhoto where it suits.
 */
export function PlaceArt({ place, width, height, radius = 0, onPress, onLongPress, sub, invite, bare, wait, spot, onMap }: Pick<PlacePictureProps, 'place' | 'width' | 'height' | 'radius' | 'onPress' | 'onLongPress' | 'sub' | 'invite'> & {
  bare?: boolean; /** a photo is on its way: don't make a picture meanwhile */ wait?: boolean; /** told when the picture made from the map is showing, so a `bare` screen can credit it (ART_CREDIT, else DRAWN_CREDIT) */ onMap?: (yes: boolean) => void; /** how far down the card the place should be, 0 to 1 */ spot?: number;
}) {
  const { fontScale } = useWindowDimensions();
  const still = useStill(place, !wait), [bad, setBad] = useState<string | null>(null);
  const l = lookOfPlace(place), deep = deepOf(l), k = PLACE_KINDS[place.kind] ?? { label: 'Saved place', icon: 'bookmark' }, name = place.name ?? k.label;
  const small = width < 220 || height < 170, up = spot ?? (bare ? SPOT : small ? 0.24 : Math.min(SPOT, 0.3)), at = placeStill(width, height, up), pic = still && still !== bad ? still : null;
  useEffect(() => { onMap?.(!!pic); }, [!!pic]);
  const mark = Math.round(Math.max(26, Math.min(56, Math.min(width, height) * 0.17)));
  const size = nameSize(name, width - (small ? 24 : 36), fontScale, small ? 21 : Math.min(54, height * 0.17)), lines = small ? 3 : 4;
  const markY = Math.max(mark / 2 + 8, pic ? at.spotY : height * up);
  const said = `${name}. ${k.label}. ${sub ? `${sub}. ` : ''}${pic ? 'A picture drawn from the map' : 'A drawing'}, not a photo`;
  return (
    <View style={{ width, height, borderRadius: radius, overflow: 'hidden', backgroundColor: l.land }}>
      <Pressable onPress={onPress} onLongPress={onLongPress} delayLongPress={350} disabled={!onPress && !onLongPress} accessible={!bare || !!onPress} accessibilityRole={onPress ? 'button' : 'image'} accessibilityLabel={said}
        style={{ position: 'absolute', left: 0, top: 0, width, height }}>
        {pic ? <Image source={{ uri: pic }} style={{ position: 'absolute', left: at.left, top: at.top, width: at.width, height: at.height }} contentFit="cover" transition={220} onError={() => setBad(pic)} />
          : <Drawn l={l} scene={sceneOf(place.kind)} width={width} height={height} />}
        <Mark l={l} deep={deep} icon={k.icon as any} size={mark} x={width / 2} y={markY} />
        {bare ? null : (
          <>
            <LinearGradient pointerEvents="none" colors={[`${deep}00`, `${deep}D9`, deep]} locations={[0, 0.42, 1]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: height * 0.78 }} />
            <View pointerEvents="none" style={{ position: 'absolute', left: small ? 12 : 18, right: small ? 12 : 18, bottom: small ? 8 : invite && SHOW.community ? 62 : 12, gap: small ? 2 : 4 }}>
              <T cap={1.15} numberOfLines={lines} style={{ color: CREAM, fontFamily: 'Barlow_700Bold', fontSize: size, lineHeight: Math.round(size * 1.02), letterSpacing: -size / 45 }}>{name}</T>
              {small && height < 150 ? null : <T cap={1.25} numberOfLines={1} style={{ color: CREAM, fontSize: small ? 12 : 15, fontWeight: '700' }}>{sub ?? k.label}</T>}
              <T cap={1.2} numberOfLines={2} style={{ color: CREAM, fontSize: small ? 8 : 10.5, lineHeight: small ? 10 : 14 }}>{!pic ? DRAWN_CREDIT : small ? CREDIT : ART_CREDIT}</T>
            </View>
          </>
        )}
      </Pressable>
      {!bare && !small && invite ? <View style={{ position: 'absolute', left: 14, bottom: 8 }}><AddFirstPhoto place={place} /></View> : null}
    </View>
  );
}

/** Opens the photo screen the app already has. The photo is kept on this phone; nothing is posted. Not in the store build, where that screen isn't. */
export function AddFirstPhoto({ place }: { place: Place }) {
  if (!SHOW.community || !publicSpot(place)) return null;
  return (
    <Pressable onPress={() => router.push({ pathname: '/photo-add', params: { p: placeParam(place) } })} accessibilityRole="button" accessibilityLabel={`Been to ${place.name ?? 'this place'}? Add the first photo`} accessibilityHint="It stays on this phone"
      style={({ pressed }) => [{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4, alignSelf: 'flex-start' }, pressed && { opacity: 0.75 }]}>
      <Ionicons name="camera" size={18} color="#fff" />
      <T cap={1.4} style={{ color: '#fff', fontSize: 14.5, fontWeight: '800', flexShrink: 1 }}>Been here? Add the first photo</T>
    </Pressable>
  );
}

function Mark({ l, deep, icon, size, x, y }: { l: Look; deep: string; icon: keyof typeof Ionicons.glyphMap; size: number; x: number; y: number }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, borderRadius: size / 2, backgroundColor: l.id === 'gulf' ? '#C4260A' : l.id === 'red' ? CREAM : '#FFC24A', borderWidth: Math.max(2, size / 16), borderColor: l.id === 'gulf' ? CREAM : deep, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={icon} size={Math.round(size * 0.52)} color={l.id === 'gulf' ? CREAM : deep} />
    </View>
  );
}

/** Flat shapes in the poster's colours, for the kind of place. Not a map: there is none on this phone yet. */
function Drawn({ l, scene, width: w, height: h }: { l: Look; scene: Scene; width: number; height: number }) {
  const wave = (y: number, a: number) => `M0 ${y * h}C${w * 0.25} ${(y - a) * h} ${w * 0.35} ${(y + a) * h} ${w * 0.55} ${y * h}S${w * 0.85} ${(y - a) * h} ${w} ${(y + a * 0.4) * h}V${h}H0Z`;
  const deepSea = mix(l.sea, '#000000', 0.18), dim = mix(l.wood, l.halo, l.night ? 0.35 : 0.15);
  return (
    <Svg width={w} height={h} accessible={false}>
      <Rect width={w} height={h} fill={scene === 'town' ? l.land : mix(l.land, l.sky[2], 0.35)} />
      {scene === 'town' ? (
        <>
          <Path d={`M${-w * 0.1} ${h * 0.62}L${w * 1.1} ${h * 0.2}M${w * 0.12} ${-h * 0.1}L${w * 0.72} ${h * 1.1}`} stroke={l.major} strokeWidth={w * 0.055} />
          <Path d={`M${-w * 0.1} ${h * 0.3}L${w * 0.75} ${-h * 0.02}M${-w * 0.1} ${h * 0.95}L${w * 1.1} ${h * 0.5}M${w * 0.62} ${-h * 0.1}L${w * 1.2} ${h * 0.95}M${-w * 0.35} ${h * 0.1}L${w * 0.2} ${h * 1.1}`} stroke={l.minor} strokeWidth={w * 0.022} />
        </>
      ) : (
        <>
          <Circle cx={w * 0.74} cy={h * 0.2} r={Math.min(w, h) * 0.13} fill={l.sun} />
          {scene === 'coast' ? <><Path d={wave(0.44, 0.03)} fill={l.sea} /><Path d={wave(0.58, 0.03)} fill={deepSea} /><Path d={wave(0.76, 0.035)} fill={l.sand} /></> : null}
          {scene === 'hills' ? <><Path d={`M0 ${h * 0.5}L${w * 0.28} ${h * 0.3}L${w * 0.52} ${h * 0.5}L${w * 0.78} ${h * 0.34}L${w} ${h * 0.48}V${h}H0Z`} fill={l.wood} /><Path d={wave(0.62, 0.06)} fill={dim} /></> : null}
          {scene === 'green' ? <><Path d={wave(0.46, 0.05)} fill={l.park} /><Path d={wave(0.6, 0.05)} fill={l.wood} /><Path d={wave(0.76, 0.04)} fill={dim} /></> : null}
          {scene === 'water' ? <><Path d={wave(0.36, 0.05)} fill={l.wood} /><Path d={`M${w * 0.44} ${h * 0.36}H${w * 0.6}L${w * 0.68} ${h}H${w * 0.36}Z`} fill={l.sea} /></> : null}
        </>
      )}
    </Svg>
  );
}

export type Shown = 'photo' | 'map' | 'drawn';
/** The picture behind a screen's own big words: the photo, or the drawn one when there is none or it won't load. */
export function PictureBehind({ place, photo, width, height, spot, onShown }: { place: Place; photo: GalleryPhoto | null; width: number; height: number; spot?: number; onShown: (s: Shown) => void }) {
  const [failed, setFailed] = useState<string | null>(null), show = photo && failed !== photo.key;
  useEffect(() => { if (show) onShown('photo'); }, [show]);
  return show ? (
    <Image source={photo.asset ?? { uri: photo.uri }} style={{ position: 'absolute', left: 0, top: 0, width, height }} contentFit="cover" cachePolicy="disk" transition={200} onError={() => setFailed(photo.key)}
      accessible accessibilityRole="image" accessibilityLabel={`Photo of ${place.name ?? 'this place'}${photo.caption ? `. ${photo.caption}` : ''}`} />
  ) : <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}><PlaceArt place={place} width={width} height={height} bare spot={spot} onMap={(m) => onShown(m ? 'map' : 'drawn')} /></View>;
}
/** The words and the shade that go with what PictureBehind is showing. `shade` is six digits, to add an alpha to. */
export function behindInfo(place: Place, photo: GalleryPhoto | null, shown: Shown) {
  if (shown === 'photo' && photo) return { credit: photo.credit, link: photo.link as string | undefined, linkLabel: photo.link ? '. Opens the photo’s page and licence' : '', shade: '#08120F' };
  return { credit: shown === 'map' ? ART_CREDIT : DRAWN_CREDIT, link: shown === 'map' ? ART_LINK : undefined, linkLabel: shown === 'map' ? '. Opens whose map it is' : '', shade: deepOf(lookOfPlace(place)) };
}
