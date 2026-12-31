import { onForget } from '../state/forget';
import type { Subject } from '../components/FeedCard';
import type { FeedPost } from '../core/communityPosts';
import { madeUp } from '../core/feedWords';
import { tidyWords, wordsOf } from '../core/postWords';
import { fewWords } from '../core/freshFeed';
import { LonLat, haversine } from '../core/geo';
import type { PinSource } from '../core/pins';
import { PLACE_KINDS, Place, PlaceKind } from '../core/places';
import { store } from '../state/store';
import { deviceLocale } from '../theme';
import { Discovery, categoryOf, listDiscoveries } from './discoveries';
import type { Lead } from './leads';
import { directionsTo } from './placeActions';
import type { GalleryPhoto } from './placeGallery';
import { familyDiscoveries, photoUrl } from './sync';

/**
 * Real people's posts for the Feed. Nothing is published and nobody new can see anything: yours are the places you saved,
 * on your own phone; your family's are only the ones they already share with you (the server decides that); anyone else's
 * are the Feed's own approved posts. A made-up sample is never one of them.
 */
export interface Who { kind: 'you' | 'family' | 'explorer'; name: string; color: string; emoji: string | null; /** the month, never the day */ when: string; /** who can see this */ seenBy: string | null }

const month = (at: number) => new Date(at).toLocaleDateString(deviceLocale(), { month: 'long', year: 'numeric' });
const kindOf = (category: string): PlaceKind => (category in PLACE_KINDS ? category : category === 'history' ? 'heritage' : category === 'food' ? 'cafe' : 'scenic') as PlaceKind;

function lead(d: Discovery, photos: GalleryPhoto[], who: Who, here: LonLat | null): Lead {
  const place: Place = { id: `${d.mine ? 'mine' : 'family'}:${d.id}`, kind: kindOf(d.category), name: d.title, lonlat: [d.lon, d.lat], source: 'curated', info: {} } as Place, pin: PinSource = { kind: 'place', place }, why = fewWords(d.note, 110);
  return { key: place.id, placeId: place.id, name: d.title, where: '', kind: categoryOf(d.category).label, icon: 'location', words: why, said: !!why, why, note: tidyWords(d.note ?? ''), photos, m: here ? haversine(here, place.lonlat) : null, from: here, road: null, post: null, pin, shut: null, liked: false, pinned: false, go: () => directionsTo(place), lead: 0, big: true, spot: place.lonlat, who, at: d.visited_at } as Lead;
}

/** Your own places that have a photo on this phone. */
export async function yourPosts(here: LonLat | null): Promise<Lead[]> {
  const { me, cloud } = store.get();
  return (await listDiscoveries()).flatMap((d) => {
    const mine = d.photos.flatMap((p, i): GalleryPhoto[] => (p.local ? [{ key: `mine:${d.id}:${i}`, uri: p.local, credit: 'Your photo', short: 'Your photo' }] : []));
    return d.wish || !mine.length ? [] : [lead(d, mine, { kind: 'you', name: 'You', color: me.color, emoji: me.emoji, when: month(d.visited_at), seenBy: d.shared && cloud.familyId ? 'You and your family' : 'Only you see this' }, here)];
  });
}

/** What your family share with you, newest first. Asked for in the background and only kept in memory, as everywhere else in the app. */
let family: Discovery[] = [], signed = new Map<string, string>(), asking: Promise<boolean> | null = null;
onForget(() => { family = []; signed = new Map(); asking = null; });
export const familyPosts = (here: LonLat | null): Lead[] => family.flatMap((d) => {
  const m = store.get().members.find((x) => x.userId === d.user_id); if (!m) return [];
  const photos = d.photos.flatMap((p, i): GalleryPhoto[] => { const uri = p.remote && signed.get(p.remote); return uri ? [{ key: `family:${d.id}:${i}`, uri, credit: `Photo: ${m.name}`, short: `Photo: ${m.name}` }] : []; });
  return photos.length ? [lead(d, photos, { kind: 'family', name: m.name, color: m.color, emoji: m.emoji, when: month(d.visited_at), seenBy: 'Shared with your family' }, here)] : [];
});
/** True once something new has come. Never waited for. */
export function askFamily(): Promise<boolean> {
  return (asking ??= (async () => {
    const rows = (await familyDiscoveries()).filter((d) => !d.wish && d.photos?.length).map((d): Discovery => ({ ...d, visited_at: Date.parse(d.visited_at), photos: d.photos.map((p: string) => ({ remote: p })), mine: false })).sort((a, b) => b.visited_at - a.visited_at).slice(0, 12);
    const urls = new Map<string, string>();
    await Promise.all(rows.flatMap((d) => d.photos.slice(0, 3)).map(async (p) => { const u = p.remote ? await photoUrl(p.remote).catch(() => null) : null; if (u) urls.set(p.remote!, u); }));
    const news = rows.map((r) => r.id).join() !== family.map((r) => r.id).join();
    family = rows; signed = urls;
    return news;
  })().catch(() => false).finally(() => { asking = null; }));
}

/** A sample post borrows the place's own photo: who really took it, in full, or null when it is the poster's own. */
export const borrowed = (p: FeedPost, g?: GalleryPhoto): string | null => (g?.short && g.short !== `Photo: ${p.authorName}` && g.short !== p.photoCredit ? g.credit : null);

/** Approved posts by real people, as the Feed already lets this person see them. */
export const explorerPosts = (feed: FeedPost[], subjects: (id: string) => Subject | undefined): Lead[] => feed.filter((p) => p.photo && !madeUp(p) && !/^Test post/i.test(p.caption)).flatMap((p) => {
  const s = subjects(p.id); if (!s?.photos.length) return [];
  const note = wordsOf(p);
  return [{ ...s, why: fewWords(note, 110), note, lead: 0, big: true, spot: s.pin?.place.lonlat, who: { kind: p.mine ? 'you' : 'explorer', name: p.mine ? 'You' : p.authorName, color: store.get().me.color, emoji: null, when: p.month, seenBy: borrowed(p, s.photos[0]) } } as Lead];
});
