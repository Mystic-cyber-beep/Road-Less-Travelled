import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { LonLat } from '../core/geo';
import type { Pin } from '../core/pins';
import { Place, SearchOptions } from '../services/geocode';
import { loadPins } from '../services/pins';
import { Found, FoundPlace, LookedUp, blend, searchApp, searchMap, searchSaved } from '../services/placeSearch';

const NONE: Found = { list: [], sure: true, spellings: [] };
export interface PlaceSearch {
  found: Found;
  state: 'idle' | 'busy' | 'done' | 'offline';
  /** what to tell the person about the answer (nothing found, only similar names, no connection), or null */
  note: string | null;
  /** the search key, or Try again: asks at once, and may use the slower spare service too */
  press: () => void;
  /** the list changed a moment ago, so a tap now was meant for what was there before */
  justChanged: () => boolean;
}

/**
 * Searching as someone types, the same on every screen: saved places and places in the app at once, then the map search
 * after a pause, forgiving of spelling, with older answers stopped. It never chooses for the person.
 * `near` puts nearby results first; `me` is only for showing distances. `tidy` drops or reorders map
 * results a screen can't use, `mine` does the same for saved and built-in places, `ask` is a screen's
 * own way to the map search (it must keep the same promises), and `known` says the screen has its own answer above the list.
 */
export function usePlaceSearch(q: string, o: { near?: LonLat | null; me?: LonLat | null; tidy?: (list: Place[]) => Place[]; mine?: (p: Place & Partial<FoundPlace>) => boolean; ask?: (typed: string, o: SearchOptions) => Promise<LookedUp>; known?: boolean; off?: boolean } = {}): PlaceSearch {
  const [found, setFound] = useState<Found>(NONE);
  /** how the search for `q` went: what it says is only true of those words */
  const [went, setWent] = useState<{ q: string; as: 'busy' | 'done' | 'offline' }>({ q: '', as: 'done' });
  const [pressed, setPressed] = useState(0);
  const answered = useRef(0), changedAt = useRef(0), opts = useRef(o);
  opts.current = o;
  const pins = useRef<readonly Pin[]>([]);
  const show = (f: Found) => { changedAt.current = Date.now(); setFound(f); };
  const text = q.trim(), off = o.off || text.length < 2;

  // the names are sorted for searching while the keyboard opens, not at the first letter
  useEffect(() => { if (o.off) return; loadPins().then((s) => { pins.current = s.pins; }).catch(() => {}); const h = setTimeout(() => searchApp('warm up'), 300); return () => clearTimeout(h); }, [!!o.off]);

  useEffect(() => {
    if (off) { answered.current = pressed; show(NONE); setWent({ q, as: 'done' }); return; }
    const now = pressed !== answered.current;
    answered.current = pressed;
    const stop = new AbortController();
    const { near, me, tidy = (x: Place[]) => x, mine = () => true, ask = (t: string, so: SearchOptions) => searchMap(t, near ?? undefined, so) } = opts.current;
    let app: ReturnType<typeof searchApp> = [];
    setWent({ q, as: 'busy' });
    // only the ones that fit: similar names wait to see if the map has the real one
    const first = setTimeout(() => {
      app = [...searchSaved(text, pins.current), ...searchApp(text)].filter((a) => mine(a.place));
      show(blend(text, app.filter((a) => !a.close), null, me));
    }, now ? 0 : 120);
    const then = setTimeout(async () => {
      try {
        const map = await ask(text, { signal: stop.signal, pressed: now });
        if (stop.signal.aborted) return;
        show(blend(text, app, { ...map, list: tidy(map.list) }, me)); setWent({ q, as: 'done' });
      } catch {
        if (stop.signal.aborted) return;
        show(blend(text, app, null, me)); setWent({ q, as: 'offline' });
      }
    }, now ? 10 : 400);
    return () => { clearTimeout(first); clearTimeout(then); stop.abort(); };
  }, [q, off, pressed, o.near?.[0].toFixed(1), o.near?.[1].toFixed(1)]);

  const state = off ? 'idle' : went.q === q ? went.as : 'busy';
  const n = found.list.length, settled = state === 'done' || state === 'offline';
  const note = !settled ? null
    : state === 'offline' ? (n ? `Can’t reach the map search. These are ${found.sure ? '' : 'similar names '}from the places in the app.` : 'Can’t reach the map search. Check your connection and try again.')
      : o.known ? null
        : !n ? `Nothing found for “${text}”. Check the spelling, or add the town or country.`
          : !found.sure ? `Nothing called exactly “${text}”. Is it one of these?` : null;
  // Android reads the note out by itself (a live region); iPhone has to be told
  useEffect(() => {
    if (!settled || Platform.OS !== 'ios') return;
    AccessibilityInfo.announceForAccessibility(note ?? `${n} ${n === 1 ? 'place' : 'places'} found`);
  }, [found, settled]);
  return { found, state, note, press: () => setPressed((x) => x + 1), justChanged: () => Date.now() - changedAt.current < 250 };
}
