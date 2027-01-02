import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import type { Diet } from '../core/eat';
import { LonLat, haversine } from '../core/geo';
import { Asked, readAsked, tidyAddress } from '../core/nearWords';
import type { Pin } from '../core/pins';
import { Place, SearchOptions } from '../services/geocode';
import { namesSorted } from '../services/catalogue';
import { loadPins } from '../services/pins';
import { Found, FoundPlace, LookedUp, Things, blend, searchAll, searchApp, searchMap, searchSaved, sortNames, thingsKept, thingsNote, together } from '../services/placeSearch';

const NONE: Found = { list: [], sure: true, spellings: [] };
export interface PlaceSearch {
  found: Found;
  state: 'idle' | 'busy' | 'done' | 'offline';
  /** what to tell the person about the answer (nothing found, only similar names, no connection), or null */
  note: string | null;
  /** the same, when it came late to rows already there: it goes under them, never above, so nothing moves from under a finger */
  after: string | null;
  /** it did come late, and Try again and other spellings go under the rows with it */
  late: boolean;
  /** the search key, or Try again: asks at once, and may use the slower spare service too */
  /** what was understood by the words */
  asked: Asked;
  press: () => void;
  /** the food needs the list was made for (somewhere to eat) */
  needs: Diet[];
  /** rows moved a moment ago, so a tap now was meant for what was there before */
  justChanged: () => boolean;
}

/**
 * Searching as someone types, the same on every screen: saved places and places in the app at once, then the map search
 * after a pause, forgiving of spelling, with older answers stopped. It never chooses for the person.
 * `near` puts nearby results first; `me` is only for showing distances. `tidy` drops or reorders map
 * results a screen can't use, `mine` does the same for saved and built-in places, `ask` is a screen's
 * own way to the map search (it must keep the same promises), and `known` says the screen has its own answer above the list.
 */
export function usePlaceSearch(q: string, o: { near?: LonLat | null; me?: LonLat | null; /** `near` is the middle of the map, not where they are */ round?: boolean; tidy?: (list: Place[]) => Place[]; mine?: (p: Place & Partial<FoundPlace>) => boolean; ask?: (typed: string, o: SearchOptions) => Promise<LookedUp>; known?: boolean; /** the screen has rows of its own there from the start */ rows?: boolean; off?: boolean; /** understand "petrol", "chemist in Hahndorf" and "take me to" too, not only names */ things?: boolean } = {}): PlaceSearch {
  const [found, setFound] = useState<Found>(NONE);
  /** how the search for `q` went: what it says is only true of those words */
  const [went, setWent] = useState<{ q: string; as: 'busy' | 'done' | 'offline'; late?: boolean }>({ q: '', as: 'done' });
  const [pressed, setPressed] = useState(0);
  const answered = useRef(0), movedAt = useRef(0), rows = useRef<readonly FoundPlace[]>([]), opts = useRef(o);
  opts.current = o;
  const [things, setThings] = useState<string | null>(null), /** what was said over the rows as they came */ [over, setOver] = useState<string | null>(null), [needs, setNeeds] = useState<Diet[]>([]);
  const pins = useRef<readonly Pin[]>([]);
  const show = (f: Found, says: string | null = null) => {
    const was = rows.current;
    rows.current = f.list;
    // more under the rows already there moves none of them
    if (!was.length || was.some((p, i) => f.list[i]?.id !== p.id)) { movedAt.current = Date.now(); setOver(says); }
    setFound(f);
  };
  const text = q.trim(), asked = useMemo((): Asked => (o.things ? readAsked(text) : { text: tidyAddress(text) }), [text, !!o.things]);
  // "home" and "work" are the screen's own to answer
  const off = o.off || text.length < 2 || !!asked.own;

  // the names are sorted for searching while the keyboard opens, not at the first letter
  useEffect(() => { if (o.off) return; loadPins().then((s) => { pins.current = s.pins; }).catch(() => {}); const h = setTimeout(() => { sortNames(); }, 300); return () => clearTimeout(h); }, [!!o.off]);

  useEffect(() => {
    if (off) { answered.current = pressed; show(NONE); setThings(null); setWent({ q, as: 'done' }); return; }
    if (asked.at) { const p: FoundPlace = { id: 'at', name: 'The spot you typed', detail: text, kind: 'place', lonlat: asked.at, close: false, distance: opts.current.me ? haversine(opts.current.me, asked.at) : null }; answered.current = pressed; show({ list: [p], sure: true, spellings: [] }); setThings(null); setWent({ q, as: 'done' }); return; }
    const now = pressed !== answered.current;
    answered.current = pressed;
    const stop = new AbortController();
    const { near, me, round, tidy = (x: Place[]) => x, mine = () => true, ask = (t: string, so: SearchOptions) => searchMap(t, near ?? undefined, so) } = opts.current;
    const name = asked.text, want = asked.near, byName = !want?.only;
    let app: ReturnType<typeof searchApp> = [], got: Things | null = null, names: Found | null = null;
    const paint = () => { if (stop.signal.aborted) return; if (got) { const all = together(got, names), says = thingsNote(got, asked.price, !!all.list.length); show(all, all.list.length ? says : null); setNeeds(got.needs ?? []); setThings(says); } else if (names) { show(names); setThings(null); } };
    setWent({ q, as: 'busy' }); setThings(null);
    // only the ones that fit: similar names wait to see if the map has the real one
    const first = setTimeout(async () => {
      if (!namesSorted()) { await sortNames(); if (stop.signal.aborted) return; }
      app = byName ? [...searchSaved(name, pins.current), ...searchApp(name)].filter((a) => mine(a.place)) : [];
      names = blend(name, app.filter((a) => !a.close), null, me);
      show(names);
      thingsKept(asked, near, me, round).then((t) => { if (t?.list.length && !got) { got = t; paint(); } }).catch(() => {});
    }, now ? 0 : 120);
    const then = setTimeout(async () => {
      if (!namesSorted()) { await sortNames(); await null; if (stop.signal.aborted) return; }
      const cut = await searchAll(asked, { app, near, me, round, signal: stop.signal, pressed: now, tidy, ask }, (x) => { names = x.names ?? names; got = x.things ?? got; paint(); });
      if (!stop.signal.aborted) setWent({ q, as: cut ? 'offline' : 'done', late: !!rows.current.length && Date.now() - movedAt.current > 100 });
    }, now ? 10 : want ? 600 : 400);
    return () => { clearTimeout(first); clearTimeout(then); stop.abort(); };
  }, [q, off, pressed, o.things ? o.me?.[0].toFixed(2) : 0, o.things ? o.me?.[1].toFixed(2) : 0, o.near?.[0].toFixed(1), o.near?.[1].toFixed(1)]);

  const state = off ? 'idle' : went.q === q ? went.as : 'busy';
  const n = found.list.length, settled = state === 'done' || state === 'offline';
  const full = !settled ? null
    : things ? things
    : state === 'offline' ? (n ? `Can’t reach the map search. These are ${found.sure ? '' : 'similar names '}from the places in the app.` : 'Can’t reach the map search. Check your connection and try again.')
      : o.known ? null
        : !n ? `Nothing found for “${text}”. Check the spelling, or add the town or country.`
          : found.number ? `The map has the street but not number ${found.number}, so this goes to the street.`
          : !found.sure ? `Nothing called exactly “${text}”. Is it one of these?` : null;
  const late = settled && (!!went.late || !!o.rows), note = late || state === 'busy' ? over : full, after = late && full !== over ? full : null;
  // Android reads the note out by itself (a live region); iPhone has to be told
  useEffect(() => {
    if (!settled || Platform.OS !== 'ios') return;
    AccessibilityInfo.announceForAccessibility(full ?? `${n} ${n === 1 ? 'place' : 'places'} found`);
  }, [found, settled]);
  return { found, state, note, after, late, asked, needs, press: () => setPressed((x) => x + 1), justChanged: () => Date.now() - movedAt.current < 500 };
}
