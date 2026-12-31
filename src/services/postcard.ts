import * as FileSystem from 'expo-file-system/legacy';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { LonLat, haversine } from '../core/geo';
import { Pin, kindForCategory } from '../core/pins';
import { PLACE_KINDS, Place } from '../core/places';
import { CARD_W, SceneId, cardName, looksBlank } from '../core/postcard';
import { DRIVE_PHOTOS } from '../data/drivePhotos.generated';
import { SCENIC_DRIVES } from '../data/scenicDrives';
import { GalleryPhoto, hasKnownPhoto, heroOf, placeGallery } from './placeGallery';
import { isPublic } from './stamp';

/**
 * "Let's go": the picture is made on this phone and handed to the phone's own share sheet. Nothing is
 * uploaded, no contacts are read, and the names on the card are never stored. The picture is drawn
 * afresh, so it carries no camera details or position from any photo in it.
 */
const DIR = () => `${FileSystem.cacheDirectory}postcards/`;

/** What a card can be about. `spot`: only for a public place, so a stamp never points at somebody's home. */
export interface Idea { key: string; name: string; place: Place | null; spot: LonLat[] | null; scene: SceneId; own?: string | null; /** what they call it themselves: on the card only when they press it */ ownName?: string }
export interface CardPicture { src: number | string; credit: string | null }

/** Small counts: nobody has to go far to go somewhere. */
export const LITTLE: Idea[] = ([['block', 'Round the block', 'street'], ['lake', 'The lake', 'lake'], ['park', 'The park', 'park'], ['coffee', 'Coffee', 'coffee']] as const)
  .map(([k, name, scene]) => ({ key: `little:${k}`, name, place: null, spot: null, scene }));
export const typed = (name: string): Idea => ({ key: 'typed', name, place: null, spot: null, scene: 'road' });

/** Places with a photo inside the app, so there is somewhere to dream about on the first day and with no reception. */
const PICTURED: [file: string, name: string, kind: Place['kind'], lonlat: LonLat, id?: string][] = [
  ['Rapid Bay Coastline - South Australia.jpg', 'Rapid Bay', 'beach', [138.1855, -35.5225]],
  ['Sunset over the old jetty , Port Willunga.jpg', 'Port Willunga', 'beach', [138.4585, -35.26]],
  ['Brighton-201212-03.jpg', 'Brighton Jetty', 'beach', [138.51318, -35.01746], 'osm:w29222096'],
  ['ADH Mount Lofty view Adelaide.jpg', 'Mount Lofty Summit', 'lookout', [138.70883, -34.974], 'osm:n312199033'],
  ['View over Tautuku Bay 2.jpg', 'Tautuku Bay', 'beach', [169.433, -46.596]],
  ['Sellick Beach looking north.jpg', 'Sellicks Beach', 'beach', [138.44978, -35.3317], 'osm:n322022911'],
  ['Lake Te Anau from the shore 11.jpg', 'Lake Te Anau', 'scenic', [167.714, -45.417]],
  ['Averøy Atlanterhavsvegen lub 2025-07-26 img20 Storseisundbrua.jpg', 'Atlantic Road', 'scenic', [7.3545, 63.0167]],
];
/** By its id, or the same name in the same spot (a pin saved from another list has another id). */
const pictured = (p: Place) => PICTURED.find((x) => p.id === (x[4] ?? `card:${x[0]}`) || (p.name?.startsWith(x[1]) && haversine(p.lonlat, x[3]) < 1500)) ?? null;
const drivePicture = (file: string): CardPicture | null => {
  const d = DRIVE_PHOTOS.find((x) => x.file === file);
  return d ? { src: d.image, credit: `Photo: ${d.author}, ${d.licence}, via Wikimedia Commons` } : null;
};

/** On a card about a place only its owner has a name for. It is sent as "A place I know?", which gives nothing away. */
export const OWN_SPOT = 'A place I know';
/** A place the app or a post in the feed names, not one of their own, a link's, or an address from a search. */
const named = (p: Place) => !p.name || isPublic(p) || p.id.startsWith('test:');
/** A public place they saved under words of their own: those are kept back too. */
export function keepBack(i: Idea, pins: readonly Pin[]): Idea {
  if (!i.place || i.ownName) return i;
  const ids = [i.place.id, ...(i.place.aliases ?? [])], own = pins.find((p) => p.origin === 'wish' && [p.place.id, ...(p.place.aliases ?? [])].some((x) => ids.includes(x)) && cardName(p.place.name) === i.name);
  if (!own) return i;
  const real = realName(i.place);
  return real === i.name ? i : { ...i, name: real ?? OWN_SPOT, ownName: i.name };
}
const realName = (p: Pick<Place, 'id' | 'aliases'>): string | null => { const n = (require('./catalogue') as typeof import('./catalogue')).catalogueEntryFor(p)?.name; return n ? cardName(n) : null; };

export function ideaOf(p: Place): Idea {
  const d = p.id.startsWith('scenic:') && !p.route ? SCENIC_DRIVES.find((x) => x.id === p.id) : null;
  const way = p.route ?? d, from = d?.from ?? p.lonlat;
  return {
    key: p.id, ...(named(p) ? { name: cardName(p.name ?? PLACE_KINDS[p.kind]?.label ?? 'Out there') } : { name: OWN_SPOT, ownName: cardName(p.name!) }), place: p, spot: !isPublic(p) ? null : way ? [from, ...way.via, way.to] : [p.lonlat],
    scene: p.kind === 'cafe' ? 'coffee' : ['reserve', 'garden', 'picnic'].includes(p.kind) ? 'park' : 'road',
  };
}
/** The pictured places, the nearest first when the phone already knows roughly where it is (it is never asked for here). */
export function picturedIdeas(near: LonLat | null): Idea[] {
  const list = PICTURED.map(([file, name, kind, lonlat, id]): Idea => ideaOf({ id: id ?? `card:${file}`, kind, name, lonlat, source: 'curated', info: {} }));
  return near ? list.sort((a, b) => haversine(near, a.place!.lonlat) - haversine(near, b.place!.lonlat)) : list;
}

/** Somebody's own saved spot: their photo, and the place's real name if it has one. Their own title only if they press it. No map stamp unless it was saved from a public place. */
export async function ideaFromSaved(id: string): Promise<Idea | null> {
  const { getDiscovery } = require('./discoveries') as typeof import('./discoveries');
  const { placeRefFor } = require('./placePhotos') as typeof import('./placePhotos');
  const d = await getDiscovery(id);
  if (!d) return null;
  const lonlat: LonLat = [d.lon, d.lat], ref = await placeRefFor(id), name = cardName(d.title), real = ref ? realName(ref) : null;
  return {
    key: `wish:${id}`, ...(real === name ? { name } : { name: real ?? OWN_SPOT, ownName: name }), scene: 'road', spot: ref ? [lonlat] : null, own: d.photos.find((p: { local?: string }) => p.local)?.local ?? null,
    place: { id: `wish:${id}`, kind: kindForCategory(d.category), name: d.title, lonlat, source: 'community', info: {}, ...(ref ? { wikidata: ref.wikidata, wikipedia: ref.wikipedia, aliases: [ref.id] } : {}) } as Place,
  };
}

/** What a small picture of the idea shows: what is already on the phone or in the list, nothing fetched for it. */
export function thumbOf(i: Idea, gallery: GalleryPhoto[]): number | { uri: string } | null {
  if (i.own) return { uri: i.own };
  const mine = i.place && pictured(i.place), first = mine && drivePicture(mine[0]);
  if (first) return first.src as number;
  const h = i.place ? heroOf(i.place, gallery.filter((g) => !g.contributionId)) : null;
  return h ? h.asset ?? { uri: h.uri } : null;
}
/** Has a photo we already know of: these are offered first. */
export const hasPicture = (i: Idea) => !!i.own || (!!i.place && (!!pictured(i.place) || hasKnownPhoto(i.place)));
/** The photo the card leads with: the person's own, else a licensed one. Other members' photos stay in the app. */
export async function pictureFor(i: Idea): Promise<CardPicture | null> {
  if (i.own) return { src: i.own, credit: null };
  if (!i.place) return null;
  const mine = pictured(i.place), first = mine && drivePicture(mine[0]);
  if (first) return first;
  const h = heroOf(i.place, (await placeGallery(i.place)).filter((g: GalleryPhoto) => !g.contributionId));
  if (!h) return null;
  return { src: h.asset ?? (await nearCopy(h.uri)), credit: h.credit };
}
/** A copy on the phone: the drawing code can't wait for the network, or say who is asking. */
async function nearCopy(uri: string): Promise<string> {
  if (!/^https:/.test(uri)) return uri;
  try {
    await FileSystem.makeDirectoryAsync(DIR(), { intermediates: true }).catch(() => {});
    const r = await FileSystem.downloadAsync(uri, `${DIR()}photo-${Date.now()}.jpg`, { headers: { 'User-Agent': 'RoadLessTravelled/1.0 (destination photos)' } });
    if (r.status === 200) return r.uri;
  } catch { /* the picture's own address is used */ }
  return uri;
}
/** A photo from the phone, made a sensible size. Kept only while the card is being made. */
export async function chooseOwn(): Promise<string | null> {
  const ImagePicker = require('expo-image-picker') as typeof import('expo-image-picker');
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9, exif: false });
  return r.canceled || !r.assets?.[0] ? null : shrink(r.assets[0].uri);
}
async function shrink(uri: string): Promise<string> {
  const ctx = ImageManipulator.manipulate(uri);
  let img = await ctx.renderAsync();
  if (Math.max(img.width, img.height) > 1800) { ctx.resize(img.width >= img.height ? { width: 1800 } : { height: 1800 }); img = await ctx.renderAsync(); }
  return (await img.saveAsync({ compress: 0.9, format: SaveFormat.JPEG })).uri;
}

// ───────────────────────── making and sending it
/** The drawing on the screen, as react-native-svg gives it. */
export interface Drawn { toDataURL(done: (base64?: string) => void, o?: { width: number; height: number }): void }
const draw = (svg: Drawn, o: { width: number; height: number }) => new Promise<string>((ok, no) => {
  const timer = setTimeout(() => no(new Error('slow')), 10_000);
  svg.toDataURL((b) => { clearTimeout(timer); if (b) ok(b); else no(new Error('empty')); }, o);
});
/**
 * The finished picture's file. An iPhone draws in points at its own sharpness, and always at the size the
 * card is laid out (`laid`); Android draws the pixels asked for.
 */
export async function makePicture(svg: Drawn, o: { height: number; laid: { width: number; height: number }; photo: boolean }): Promise<string> {
  const size = Platform.OS === 'ios' ? { width: Math.round(o.laid.width), height: Math.round(o.laid.height) } : { width: CARD_W, height: Math.round(o.height) };
  let png = await draw(svg, size);
  if (looksBlank(png, o.photo)) { // the photo had dropped out of memory: drawing it once brings it back
    await new Promise((r) => setTimeout(r, 700));
    png = await draw(svg, size);
    if (looksBlank(png, o.photo)) throw new Error('blank');
  }
  await FileSystem.makeDirectoryAsync(DIR(), { intermediates: true }).catch(() => {});
  const file = `${DIR()}lets-go.png`, out = `${DIR()}lets-go.jpg`;
  await FileSystem.writeAsStringAsync(file, png, { encoding: FileSystem.EncodingType.Base64 });
  try {
    const img = await ImageManipulator.manipulate(file).renderAsync();
    const small = await img.saveAsync({ compress: 0.92, format: SaveFormat.JPEG });
    await FileSystem.deleteAsync(out, { idempotent: true });
    await FileSystem.moveAsync({ from: small.uri, to: out });
    await FileSystem.deleteAsync(file, { idempotent: true });
    return out;
  } catch { return file; }
}
export async function sendPicture(uri: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error('no sharing');
  const png = uri.endsWith('.png');
  await Sharing.shareAsync(uri, { mimeType: png ? 'image/png' : 'image/jpeg', UTI: png ? 'public.png' : 'public.jpeg', dialogTitle: 'Send the postcard' });
}
/** Yesterday's cards and photo copies go when the screen is next opened. */
export const clearOld = () => FileSystem.deleteAsync(DIR(), { idempotent: true }).catch(() => {});

/** The same choice as a trip of their own, on this phone: a board with the day and the place on it, in My Trips. */
export async function planIt(i: Idea, day: Date | null): Promise<string> {
  const { createBoard, pinTo } = require('./pins') as typeof import('./pins');
  const { makeTrip } = require('./tripStories') as typeof import('./tripStories');
  // a board's dates are whole days, kept as midnight UTC
  const b = await createBoard({ name: i.ownName ?? i.name, startsAt: day ? Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) : null });
  if (i.place) await pinTo([b.id], { kind: 'place', place: i.place });
  await makeTrip(b.id);
  return b.id;
}
