import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { ReactNode, useEffect, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { SHOW } from '../config/release';
import { idsOf } from '../core/canonical';
import { bigSize } from '../core/bigType';
import { Scene, artLook, deepOf, placeStill, sceneOf } from '../core/placePoster';
import { PLACE_KINDS, Place } from '../core/places';
import { CREDIT, Look, lookAs, lookOf, mix } from '../core/posterMap';
import { Contribution, ownPhotoFor } from '../services/contributions';
import { GalleryPhoto, hasKnownPhoto, placeParam } from '../services/placeGallery';
import { publicSpot, useStill } from '../services/placePosters';
import { useApp } from '../state/store';
import { BIG_FONT, useTheme } from '../theme';
import { PlacePhoto } from './PlacePhoto';
import { T } from './ui';

/** What goes under a picture made from the map: that it is one, and whose map it is. */
export const ART_CREDIT = `Drawn from the map, not a photo. ${CREDIT}`;
/** The same while it is only flat shapes, before the map's picture is made. */
export const DRAWN_CREDIT = 'A drawing, not a photo';
export const ART_LINK = 'https://www.openstreetmap.org/copyright';
/** A drawing, not a photo: by night when the app is dark. */
const useNight = (): boolean | 'afterdark' => { const t = useTheme(); return useApp((s) => s.palette) === 'afterdark' ? 'afterdark' : t.dark; };
export const useArtLook = (): Look => lookAs(artLook(useNight()));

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
  noCount?: boolean;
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

function OwnPhoto({ own, place, width, height, radius = 0, onPress, onLongPress }: PlacePictureProps & { own: Contribution }) {
  return (
    <View style={{ width, height, borderRadius: radius, overflow: 'hidden' }}>
      <Pressable onPress={onPress} onLongPress={onLongPress} disabled={!onPress && !onLongPress} accessibilityRole={onPress ? 'button' : 'image'} accessibilityLabel={`Your photo of ${place.name ?? 'this place'}`}>
        <Image source={{ uri: own.local }} style={{ width, height }} contentFit="cover" />
      </Pressable>
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#0000008C', paddingHorizontal: 10, paddingVertical: 4 }}>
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
  const { fontScale } = useWindowDimensions(), l = useArtLook(), night = useNight();
  const still = useStill(place, night, !wait), [bad, setBad] = useState<string | null>(null), [nameH, setNameH] = useState(0);
  const k = PLACE_KINDS[place.kind] ?? { label: 'Saved place', icon: 'pin' }, name = place.name ?? k.label;
  const small = width < 220 || height < 170, pad = small ? 11 : 18, pic = still && still !== bad ? still : null;
  // the name is up in the sky, as on a travel poster, and the land starts under it
  const words = bare ? 0 : (nameH || height * 0.3) + pad, up = Math.min(0.82, Math.max(spot ?? 0.46, bare ? 0 : (words + (height - words) * 0.42) / height)), at = placeStill(width, height, up);
  const mark = Math.round(Math.max(24, Math.min(64, Math.min(width, height) * 0.17))), size = bigSize(name, width - pad * 2, { max: small ? 25 : Math.min(58, height * 0.2), min: small ? 14 : 24, lines: 3, scale: Math.min(fontScale, 1.15) });
  useEffect(() => { onMap?.(!!pic); }, [!!pic]);
  const said = `${name}. ${k.label}. ${sub ? `${sub}. ` : ''}${pic ? 'A picture drawn from the map' : 'A drawing'}, not a photo`;
  const sun = Math.round(Math.min(width, height) * (small ? 0.2 : 0.18)), foot = height > 110;
  return (
    <View style={{ width, height, borderRadius: radius, overflow: 'hidden', backgroundColor: l.sky[2] }}>
      <Pressable onPress={onPress} onLongPress={onLongPress} delayLongPress={350} disabled={!onPress && !onLongPress} accessible={!bare || !!onPress} accessibilityRole={onPress ? 'button' : 'image'} accessibilityLabel={said}
        style={{ position: 'absolute', left: 0, top: 0, width, height }}>
        {pic ? <Image source={{ uri: pic }} style={{ position: 'absolute', left: at.left, top: at.top, width: at.width, height: at.height }} contentFit="cover" transition={220} onError={() => setBad(pic)} />
          : <Drawn l={l} scene={sceneOf(place.kind)} width={width} height={height} from={at.horizon} />}
        <LinearGradient pointerEvents="none" colors={[l.sky[0], l.sky[1], l.sky[2], `${l.sky[2]}00`]} locations={[0, (at.horizon / at.clear) * 0.55, at.horizon / at.clear, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: at.clear }} />
        <View pointerEvents="none" style={{ position: 'absolute', left: width * 0.76 - sun / 2, top: Math.max(bare ? 0 : words - (small ? 14 : 22), at.horizon - sun * 0.98), width: sun, height: sun, borderRadius: sun / 2, backgroundColor: l.sun }} />
        <Mark l={l} icon={k.icon as any} size={mark} x={width / 2} y={at.spotY} />
        {bare ? null : (
          <>
            <View pointerEvents="none" onLayout={(e) => setNameH(e.nativeEvent.layout.height)} style={{ position: 'absolute', left: pad, right: pad, top: pad, gap: small ? 1 : 4 }}>
              <T cap={1.15} numberOfLines={4} style={{ color: l.skyText, fontFamily: BIG_FONT, fontSize: size, lineHeight: Math.round(size * 1.04), letterSpacing: -size / 50 }}>{name}</T>
              {small && height < 190 ? null : <T cap={1.25} numberOfLines={2} style={{ color: l.skyText, fontSize: small ? 12 : 15.5, lineHeight: small ? 16 : 21, fontWeight: '700' }}>{sub ?? k.label}</T>}
            </View>
            <LinearGradient pointerEvents="none" colors={[`${deepOf(l)}00`, `${deepOf(l)}B8`, `${deepOf(l)}EE`]} locations={[0, 0.42, 1]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: invite && !small ? 120 : small ? 40 : 64 }} />
            {foot ? <T cap={1.2} numberOfLines={2} style={{ position: 'absolute', left: pad, right: pad, bottom: small ? 6 : 8, color: '#FFFFFF', fontSize: small ? 9 : 10.5, lineHeight: small ? 11 : 14 }}>{!pic ? DRAWN_CREDIT : small ? CREDIT : ART_CREDIT}</T> : null}
          </>
        )}
      </Pressable>
      {!bare && !small && invite ? <View style={{ position: 'absolute', left: 14, right: 14, bottom: 30 }}><AddFirstPhoto place={place} /></View> : null}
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

/** A round sign on a post, standing on the very spot. */
function Mark({ l, icon, size, x, y }: { l: Look; icon: keyof typeof Ionicons.glyphMap; size: number; x: number; y: number }) {
  const night = l.id === 'dark', post = size * 0.42, w = Math.max(2.5, size * 0.09);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: x - size / 2, top: y - size - post, width: size, alignItems: 'center' }}>
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: night ? '#FFC24A' : '#D3371A', borderWidth: w, borderColor: '#FFF6E6', alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={Math.round(size * 0.48)} color={night ? l.edge : '#FFF6E6'} />
      </View>
      <View style={{ width: w, height: post, backgroundColor: '#FFF6E6' }} />
      <View style={{ width: w * 2.6, height: w * 1.3, borderRadius: w, marginTop: -w * 0.6, backgroundColor: '#FFF6E6' }} />
    </View>
  );
}

/** Flat shapes in the poster's colours, for the kind of place. Not a map: there is none on this phone yet. */
function Drawn({ l, scene, width: w, height: h, from }: { l: Look; scene: Scene; width: number; height: number; from: number }) {
  const H = h - from, Y = (f: number) => from + f * H; // measured down from the horizon
  const wave = (y: number, a: number) => `M0 ${Y(y)}C${w * 0.25} ${Y(y - a)} ${w * 0.35} ${Y(y + a)} ${w * 0.55} ${Y(y)}S${w * 0.85} ${Y(y - a)} ${w} ${Y(y + a * 0.4)}V${h}H0Z`;
  const night = l.id === 'dark', green = l === lookOf('dark'), wood = green ? '#1B4A3A' : l.wood, far = mix(wood, l.sky[2], 0.35), near = mix(wood, '#0B2F34', night ? 0.35 : 0.28), sea = green ? '#0B4157' : l.sea, road = night ? '#FFC24A' : l.major;
  return (
    <Svg width={w} height={h} accessible={false}>
      <Rect x={0} y={from} width={w} height={H} fill={l.land} />
      {scene === 'town' ? <><Path d={`M${w * 0.5} ${Y(0)}L${w * 0.5} ${Y(0)}L${w * 0.86} ${h}H${w * 0.42}Z`} fill={road} /><Path d={`M0 ${Y(0.34)}L${w} ${Y(0.24)}V${Y(0.29)}L0 ${Y(0.41)}ZM0 ${Y(0.72)}L${w} ${Y(0.56)}V${Y(0.66)}L0 ${Y(0.86)}Z`} fill={l.minor} /></> : null}
      {scene === 'coast' ? <><Path d={wave(0.06, 0.02)} fill={sea} /><Path d={wave(0.4, 0.05)} fill={mix(sea, '#FFFFFF', 0.16)} /><Path d={wave(0.6, 0.06)} fill={l.sand} /></> : null}
      {scene === 'hills' ? <><Path d={`M0 ${Y(0.2)}L${w * 0.28} ${Y(-0.02)}L${w * 0.52} ${Y(0.2)}L${w * 0.78} ${Y(0.02)}L${w} ${Y(0.16)}V${h}H0Z`} fill={far} /><Path d={wave(0.32, 0.1)} fill={wood} /><Path d={wave(0.64, 0.1)} fill={near} /></> : null}
      {scene === 'green' ? <><Path d={wave(0.08, 0.05)} fill={far} /><Path d={wave(0.32, 0.08)} fill={wood} /><Path d={wave(0.64, 0.08)} fill={near} /></> : null}
      {scene === 'water' ? <><Path d={wave(0.08, 0.06)} fill={wood} /><Path d={`M${w * 0.47} ${Y(0.08)}H${w * 0.55}C${w * 0.5} ${Y(0.4)} ${w * 0.8} ${Y(0.6)} ${w * 0.78} ${h}H${w * 0.3}C${w * 0.44} ${Y(0.7)} ${w * 0.4} ${Y(0.4)} ${w * 0.47} ${Y(0.08)}Z`} fill={sea} /></> : null}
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
/** Shade under a screen's own words, starting just above them: a photo keeps more of itself showing than a poster needs to. */
export function WordShade({ shade, shown, height, words }: { shade: string; shown: Shown; height: number; words: number }) {
  const photo = shown === 'photo', rise = photo ? 90 : 56, h = Math.min(height, words + rise);
  return <LinearGradient pointerEvents="none" colors={[`${shade}00`, `${shade}${photo ? '9E' : 'D9'}`, `${shade}${photo ? 'E6' : 'FF'}`]} locations={[0, Math.min(0.5, (rise + 6) / Math.max(1, h)), 1]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: h }} />;
}
/** The words and the shade that go with what PictureBehind is showing. `shade` is six digits, to add an alpha to. */
export function useBehind(photo: GalleryPhoto | null, shown: Shown) {
  const l = useArtLook();
  if (shown === 'photo' && photo) return { credit: photo.credit, link: photo.link as string | undefined, linkLabel: photo.link ? '. Opens the photo’s page and licence' : '', shade: '#08120F' };
  return { credit: shown === 'map' ? ART_CREDIT : DRAWN_CREDIT, link: shown === 'map' ? ART_LINK : undefined, linkLabel: shown === 'map' ? '. Opens whose map it is' : '', shade: deepOf(l) };
}
