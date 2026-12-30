import { useEffect, useMemo, useState } from 'react';
import type { Subject } from '../components/FeedCard';
import { leading } from '../core/bigFeed';
import { LonLat, decodePolyline, haversine } from '../core/geo';
import type { PinSource } from '../core/pins';
import { PLACE_KINDS, Place } from '../core/places';
import { getDb } from '../data/db';
import { store, useApp } from '../state/store';
import { feedPlaces, shutWords } from './feedMix';
import { feedRoad } from './feedRoads';
import { PinsState, boardsWith } from './pins';
import { directionsTo } from './placeActions';
import { catalogueGallery, fileKey, leadPhoto } from './placeGallery';

/** A real place with a photo that makes you want to go, and why, in a few words. No people in here at all. */
export interface Lead extends Subject { lead: number; big: boolean; why: string }
interface Pick { name: string; why: string; short?: string; id?: string; kind?: string; lonlat?: LonLat }
const PICKS = require('../data/feedLead.json') as Pick[];

/** Only places whose photo was picked by eye and that have a line of their own: a plain street never gets in. */
export function leads(here: LonLat | null, liked: Set<string>, pins: PinsState): Lead[] {
  const all = feedPlaces(here, 1);
  return leading(PICKS.flatMap((k, lead): Lead[] => {
    const own = k.id ? { id: k.id, name: k.name, kind: k.kind, lonlat: k.lonlat } as Place : null, f = own ? null : all.find((x) => x.name === k.name);
    const place = own ?? f?.place; if (!place) return [];
    const first = leadPhoto(place); if (!first) return [];
    const seen = new Set<string>(), photos = [first, ...(f?.photos ?? []), ...catalogueGallery(place)].filter((g) => { const x = fileKey(g.key); return seen.has(x) ? false : !!seen.add(x); });
    const pin: PinSource = { kind: 'place', place }, shut = shutWords(place);
    return [{ key: place.id, placeId: place.id, name: k.short ?? k.name, where: f?.area ?? '', kind: PLACE_KINDS[place.kind]?.label ?? '', icon: 'location', words: k.why, said: true, why: k.why, photos, m: here ? haversine(here, place.lonlat) : null,
      road: feedRoad({ place: place as any }), post: null, pin, shut, liked: liked.has(place.id), pinned: boardsWith(pin, pins).length > 0, go: () => directionsTo(place), lead, big: !shut }];
  }));
}

/** Your own roads: the map after your first day out, and now. Read on this phone, shown to nobody else. Null until there has been a second day. */
export function useMapThenNow(): { then: LonLat[][]; now: LonLat[][] } | null {
  const v = useApp((s) => s.dataVersion), [m, setM] = useState<{ at: number; line: LonLat[] }[]>([]);
  useEffect(() => {
    let live = true;
    (async () => {
      const js = await (await getDb()).getAllAsync<{ started_at: number; route: string }>("SELECT started_at, route FROM journeys WHERE user_id = ? AND status = 'complete' AND route IS NOT NULL ORDER BY started_at DESC LIMIT 400", store.get().me.id);
      const xs = js.flatMap((j) => { try { const line = decodePolyline(j.route); return line.length > 1 ? [{ at: j.started_at, line }] : []; } catch { return []; } });
      if (live) setM(xs.filter((x) => haversine(x.line[0], xs[0].line[0]) < 120_000));
    })().catch(() => {});
    return () => { live = false; };
  }, [v]);
  return useMemo(() => { const day = (at: number) => new Date(at).toDateString(), first = m.length ? day(m[m.length - 1].at) : '', then = m.filter((x) => day(x.at) === first), now = m.filter((x) => day(x.at) !== first); return then.length && now.length ? { then: then.map((x) => x.line), now: now.map((x) => x.line) } : null; }, [m]);
}
