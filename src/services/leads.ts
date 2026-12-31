import { onAccountChange } from '../state/accountChange';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Subject } from '../components/FeedCard';
import { leading } from '../core/bigFeed';
import { NO_TASTE, Taste, forToday, withPeople } from '../core/freshFeed';
import { LonLat, decodePolyline, haversine } from '../core/geo';
import { askRoad } from '../core/lampRoad';
import type { PinSource } from '../core/pins';
import { PLACE_KINDS, Place } from '../core/places';
import { getDb, kvGet, kvSet } from '../data/db';
import { store, useApp } from '../state/store';
import { driveTo } from './curation';
import { feedPlaces, shutWords } from './feedMix';
import { feedRoad } from './feedRoads';
import { Who, askFamily, familyPosts, yourPosts } from './peoplePosts';
import { PinsState, boardsWith } from './pins';
import { directionsTo } from './placeActions';
import { catalogueGallery, fileKey, leadPhoto } from './placeGallery';

/** A real place with a photo that makes you want to go, and why, in a few words.  */
export interface Lead extends Subject { /** where the drive there ends */ spot: LonLat; lead: number; big: boolean; why: string; /** a real person's post, and who may see it */ who?: Who; /** when, for the order only: never shown closer than the month */ at?: number }
interface Pick { name: string; why: string; short?: string; id?: string; kind?: string; lonlat?: LonLat }
const PICKS = require('../data/feedLead.json') as Pick[];

const NONE = new Set<string>();
/** Only places whose photo was picked by eye and that have something of their own to say: a plain street never gets in. */
export function leads(here: LonLat | null, liked: Set<string>, pins: PinsState | null): Lead[] {
  const all = feedPlaces(here, 1);
  return leading(PICKS.flatMap((k, lead): Lead[] => {
    const own = k.id ? { id: k.id, name: k.name, kind: k.kind, lonlat: k.lonlat } as Place : null, f = own ? null : all.find((x) => x.name === k.name);
    const place = own ?? f?.place; if (!place) return [];
    const first = leadPhoto(place); if (!first) return [];
    const seen = new Set<string>(), photos = [first, ...(f?.photos ?? []), ...catalogueGallery(place)].filter((g) => { const x = fileKey(g.key); return seen.has(x) ? false : !!seen.add(x); });
    const pin: PinSource = { kind: 'place', place }, shut = shutWords(place);
    return [{ key: place.id, placeId: place.id, name: k.short ?? k.name, where: f?.area ?? '', kind: PLACE_KINDS[place.kind]?.label ?? '', icon: 'location', words: k.why, said: true, why: k.why, photos, m: here ? haversine(here, place.lonlat) : null, from: here,
      road: feedRoad({ place: place as any }), post: null, pin, shut, liked: liked.has(place.id), pinned: !!pins && boardsWith(pin, pins).length > 0, go: () => directionsTo(place), lead, big: !shut, spot: driveTo(place) }];
  }));
}

/** The same places with your heart and pin on them as they are now. One that hasn't changed is the very same object, so its card isn't drawn again. */
const withMarks = new WeakMap<Lead, Lead>();
export function marked(found: Lead[], liked: Set<string>, pins: PinsState | null): Lead[] {
  return found.map((x) => {
    const l = liked.has(x.key), p = !!pins && boardsWith(x.pin, pins).length > 0, was = withMarks.get(x);
    if (x.liked === l && x.pinned === p) return x;
    if (was?.liked === l && was.pinned === p) return was;
    const now = { ...x, liked: l, pinned: p }; withMarks.set(x, now); return now;
  });
}
/** Where to look for places from: it only moves when you have gone a kilometre, because looking again finds the photos of every one of them. */
export const lookFrom = (was: LonLat | null, now: LonLat | null): LonLat | null => (was && now && haversine(was, now) < 1000 ? was : now ?? was);
/** Ideas for My Pins: found once for about where you are, and only marked again when a pin changes. */
export function useIdeas(on: boolean, here: LonLat | null, pins: PinsState): Lead[] {
  const from = useRef<LonLat | null>(null); from.current = lookFrom(from.current, here); const at = from.current;
  const found = useMemo(() => (on ? leads(at, NONE, null) : []), [on, at]);
  return useMemo(() => marked(found, NONE, pins), [found, pins]);
}

// ——— what is new to you: worked out on this phone, from this phone ———
const SEEN = 'feed:seen:v1';
/** The last day each was looked at, and the last day before that: today's own looking must not change today's order. */
type Days = [last: number, before: number];
export const dayNumber = (now = Date.now()) => Math.floor((now - new Date(now).getTimezoneOffset() * 60_000) / 86_400_000);
let seen: Record<string, Days> | null = null, later: ReturnType<typeof setTimeout> | undefined;
onAccountChange(() => { clearTimeout(later); seen = null; });
/** Looked at today. Written down a moment later, so scrolling never waits for it. */
export function sawToday(keys: string[]) {
  const day = dayNumber(), news = keys.filter((k) => seen && seen[k]?.[0] !== day); if (!news.length || !seen) return;
  for (const k of news) seen[k] = [day, seen[k]?.[0] ?? 0];
  clearTimeout(later); later = setTimeout(() => { kvSet(SEEN, Object.fromEntries(Object.entries(seen!).filter(([, d]) => day - d[0] < 30))).catch(() => {}); }, 900);
}
async function taste(xs: Lead[]): Promise<Taste> {
  seen ??= await kvGet<Record<string, Days>>(SEEN, {}).catch(() => ({}));
  const db = await getDb(), me = store.get().me.id, been = new Set<string>();
  const at = [...await db.getAllAsync<{ lat: number; lon: number }>('SELECT lat, lon FROM discoveries WHERE user_id = ? AND wish = 0', me), ...await db.getAllAsync<{ lat: number; lon: number }>('SELECT lat, lon FROM place_stops WHERE user_id = ? AND lat IS NOT NULL AND lon IS NOT NULL', me)];
  for (const x of xs) {
    const [lon, lat] = x.pin.place.lonlat, dy = 0.0012, dx = dy / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
    if (at.some((p) => haversine([p.lon, p.lat], [lon, lat]) < 250) || await db.getFirstAsync('SELECT 1 AS x FROM explored WHERE user_id = ? AND lat1 BETWEEN ? AND ? AND lon1 BETWEEN ? AND ? LIMIT 1', me, lat - dy, lat + dy, lon - dx, lon + dx)) been.add(x.key);
  }
  const day = dayNumber();
  return { seen: Object.fromEntries(Object.entries(seen).map(([k, d]) => [k, d[0] === day ? d[1] : d[0]])), been, saved: new Set(xs.filter((x) => x.pinned).map((x) => x.key)) };
}

/** Finding every place's photos takes a while, so that is done once for where you are, and never again because a heart or a pin changed half way down. */
/** Today's Feed: places and people's posts, in an order that stays put until tomorrow or a pull to refresh. Null for the moment it takes to read this phone. */
export function useToday({ on, here, turn, liked, pins, real, moved }: { on: boolean; here: LonLat | null | undefined; /** goes up with each pull to refresh */ turn: number; liked: Set<string>; pins: PinsState; /** approved posts by real people */ real: Lead[]; /** has the person started scrolling? then nothing more is slipped in */ moved: { current: boolean } }): Lead[] | null {
  const day = dayNumber(), v = useApp((s) => s.dataVersion), members = useApp((s) => s.members.map((m) => m.userId).join()), [order, setOrder] = useState<Lead[] | null>(null), shown = useRef(order), ready = on && here !== undefined;
  const found = useMemo(() => (ready ? leads(here!, NONE, null) : []), [ready, here]), all = useMemo(() => marked(found, liked, pins), [found, liked, pins]), now = useRef({ all, real }), kept = useRef<{ key: string; t: Taste } | null>(null); now.current = { all, real };
  shown.current = order;
  const realKey = real.map((x) => x.key).join();
  useEffect(() => {
    if (!ready) return;
    let live = true;
    const make = async () => {
      const { all, real } = now.current, key = `${day}:${turn}:${here}`, [t, mine] = await Promise.all([kept.current?.key === key ? kept.current.t : taste(all).catch(() => NO_TASTE), yourPosts(here!).catch(() => [])]);
      kept.current = { key, t }; // saving a place or finishing a trip doesn't move what is on the screen
      const people = [...forToday(mine.map((x, i) => ({ ...x, lead: i })), day + turn, { ...t, been: new Set() }, 4), ...familyPosts(here!).slice(0, 4), ...real.slice(0, 6)].sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
      // somewhere one of you has been and photographed: that photo stands for it, not the famous one
      const places = forToday(all, day + turn * 1000, t).filter((x) => !people.some((p) => haversine(where(p), where(x)) < 250));
      if (live) setOrder(withPeople<Lead>(places, people, Date.now()).map((x, lead) => ({ ...x, lead })));
    };
    make().catch(() => {});
    askFamily().then(() => {
      if (!live) return;
      const theirs = familyPosts(here!).map((x) => x.key), up = (shown.current ?? []).filter((x) => x.who?.kind === 'family').map((x) => x.key);
      // something they stopped sharing goes at once; something new is only slipped in before anybody has started looking
      if (up.some((k) => !theirs.includes(k))) setOrder((o) => o && o.filter((x) => x.who?.kind !== 'family' || theirs.includes(x.key)));
      if (!moved.current && theirs.slice(0, 4).some((k) => !up.includes(k))) make().catch(() => {});
    });
    return () => { live = false; };
  // a new photo of your own shows at once; saving or liking moves nothing
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, here, turn, day, v, realKey, members]);
  return useMemo(() => (order ? stillThere(order, real).map((o) => { const x = all.find((y) => y.key === o.key) ?? real.find((y) => y.key === o.key); const l = x?.liked ?? liked.has(o.key), p = x?.pinned ?? boardsWith(o.pin, pins).length > 0; return o.liked === l && o.pinned === p ? o : { ...o, liked: l, pinned: p }; }) : null), [order, all, real, liked, pins]);
}
const where = (x: Lead): LonLat => x.pin.place.lonlat as LonLat;

/** What is on the page, without the posts this person's feed no longer has: taken down, reported, or by somebody they blocked. The same list when none has gone. */
export function stillThere(order: Lead[], real: Lead[]): Lead[] {
  const up = new Set(real.map((x) => x.key));
  return order.some((x) => x.post && !up.has(x.key)) ? order.filter((x) => !x.post || up.has(x.key)) : order;
}

/** Every finished trip of your own, as lines. Read on this phone and shown to nobody else; null until they have been read. */
export function useMyTrips(on: boolean): LonLat[][] | null {
  const v = useApp((s) => s.dataVersion), [m, setM] = useState<LonLat[][] | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    (async () => {
      const js = await (await getDb()).getAllAsync<{ route: string }>("SELECT route FROM journeys WHERE user_id = ? AND status = 'complete' AND route IS NOT NULL ORDER BY started_at DESC", store.get().me.id);
      const xs = js.flatMap((j) => { try { return (JSON.parse(j.route) as string[]).map((e) => decodePolyline(e)).filter((l) => l.length > 1); } catch { return []; } });
      if (live) setM(xs);
    })().catch(() => {});
    return () => { live = false; };
  }, [v, on]);
  return m;
}
/** Your own roads around where you were last out, for a map of them. Null until there are two to show. */
export const roadsNear = (trips: LonLat[][] | null): LonLat[][] | null => (trips && trips.length > 1 ? trips.slice(0, 400).filter((x) => haversine(x[0], trips[0][0]) < 120_000) : null);

/**
 * Which of these roads you have been down. Worked out here, on this phone, a few bends at a time between other things so a
 * scroll never waits for it; it is not kept with the post and goes nowhere. Null while it isn't known yet.
 */
export function useBeenDown(roads: { key: string; lines: LonLat[][] }[], trips: LonLat[][] | null): Record<string, boolean> | null {
  const [got, setGot] = useState<Record<string, boolean> | null>(null), names = roads.map((r) => r.key).join();
  useEffect(() => {
    if (!trips) return;
    let live = true;
    (async () => {
      const out: Record<string, boolean> = {};
      const rest = () => new Promise((ok) => setTimeout(ok, 16));
      for (const r of roads) {
        await rest();
        let yes = true, since = Date.now();
        for (const l of r.lines) { const ask = askRoad(l, trips); let a; while (live && !(a = ask.next()).done) if (Date.now() - since > 5) { await rest(); since = Date.now(); } if (!live) return; if (!(yes = !!a!.value)) break; }
        out[r.key] = yes;
      }
      if (!live) return;
      setGot(out);
    })();
    return () => { live = false; };
  }, [names, trips]);
  return got;
}
