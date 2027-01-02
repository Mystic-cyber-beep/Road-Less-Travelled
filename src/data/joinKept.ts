/**
 * Somebody's settings were put aside, more was made on the phone with nobody signed in, and now they are back: both are kept.
 * Lists are joined; where only one can be (home, a photo of a place, how somebody looks), their own wins, unless both say when
 * they were changed and the other is newer. `whose.test.ts` fails for a setting of an account's that is in neither list here.
 *
 *   list   what isn't in theirs goes before it (these begin with the newest)      set    goes after it
 *   map    one of each name                                                       lists  a list for each name
 *   theirs only theirs, even if they never said: what shows more, or changes what a report says, without a word. So it is for
 *          anybody who has used an account on this phone before, also with nothing of this kind of their own (accountThings.ts,
 *          comeBack). At a true first sign-in nothing is joined at all, and everything they set stays
 *   words  one of each name, both texts of it                                     noted  as `map`, with both of its notes
 *   all    every list and name in it, however deep (the practice communities)     {…}    each part its own way, the rest as for one
 */
export type Join = 'list' | 'set' | 'map' | 'lists' | 'all' | 'words' | 'noted' | 'theirs' | { [part: string]: Join };
export const JOINS: Record<string, Join> = {
  'own:places': 'map', 'steps:days': { days: 'map' }, 'closer:been': 'set', smallSteps: { said: 'set', streets: 'map' }, 'discover:dealt': 'set', tripLight: { seen: 'set' },
  'pins:covers': 'map', 'pins:links': 'lists', 'pins:pending': 'list', 'pins:closed': 'map', 'pins:wishImported': 'set',
  'outings:saved': 'list', 'adventures:saved': 'list', 'adventures:drafts': 'list', 'drives:kept': 'list',
  'work:report': { clients: 'set', shifts: 'set', limits: 'map', trips: 'noted', notes: 'words', travelFor: 'map', travel: 'map', apart: 'set', initials: 'theirs', places: 'theirs', noClients: 'theirs', shared: 'theirs', homePaid: 'theirs', travelPaid: 'theirs' }, // client and job numbers are theirs; everybody else is given the next one (core/workReport.ts, numbered)
  'work:calendar': { read: 'theirs', write: 'theirs', taken: 'map', check: 'set', wrote: 'map' }, 'work:addresses': 'list', 'work:forms': { forms: 'list', answers: 'all' },
  'feed:places:recent': 'list', 'feed:liked': 'set', 'feed:seen:v1': 'map', 'gems:nearby:dismissed': 'set', 'places:reports:v1': 'list', 'contrib:test': 'list', 'gems:test': 'list',
  'social:test:v1': 'all', 'community:test:v1': 'all', 'pins:shared:test:v1': 'all', 'spotlight:test:v1': 'all',
  'live:kept': { codes: 'map', sharing: 'set', own: 'set', stops: 'set', places: 'set' }, 'live:quiet': 'set', 'live:preview': 'list',
  'roads:left': 'map', 'photos:held': 'set', 'photos:online:v1': 'set', 'photos:left:v1': 'set',
};
/** There can be only one: theirs, if they have one. */
export const ONE = ['mapView', 'nav:going', 'outings:ends', 'home:area', 'hide:number', 'discover:last', 'unlit', 'postcard:asked', 'me', 'map:look', 'contrib:name', 'gems:age', 'pins:lastBoard', 'pins:wishBoard', 'outings:prefs', 'adventures:leg:', 'drives:photo:', 'purpose:prefs', 'food:needs',
  'community:feed:scope', 'feed:places:v1:', 'feed:at', 'community:test:as', 'community:test:seeded', 'pins:shared:as', 'notices', 'headback', 'auto:missed', 'live:adult', 'lastSync', 'ownerless:asked'];

type Any = any; // whatever was stored
const isMap = (x: Any): x is Record<string, Any> => !!x && typeof x === 'object' && !Array.isArray(x);
const listOf = (x: Any): Any[] => (Array.isArray(x) ? x : x == null ? [] : [x]);
/** What makes it the same one: its id (two things can be asked about one id), its address, or all of it. */
function nameOf(x: Any): string {
  if (!isMap(x)) return JSON.stringify(x);
  const id = x.id ?? x.form?.id;
  return JSON.stringify(id != null ? [id, x.do, x.kind] : x.url ? [x.url, x.app] : x);
}
const changed = (x: Any): number => (isMap(x) ? Math.max(0, ...['updatedAt', 'changed', 'edited', 'entered', 'at'].map((k) => (Number.isFinite(x[k]) ? x[k] : 0))) : 0);
const newer = (theirs: Any, now: Any) => (changed(theirs) > 0 && changed(now) > changed(theirs) ? now : theirs);

function lists(theirs: Any, now: Any, first: boolean): Any[] {
  const a = listOf(theirs), b = new Map(listOf(now).map((x) => [nameOf(x), x])), had = new Set(a.map(nameOf));
  const both = a.map((x) => newer(x, b.get(nameOf(x)) ?? x)), more = [...b].filter(([k]) => !had.has(k)).map(([, x]) => x);
  return first ? [...more, ...both] : [...both, ...more];
}
const maps = (theirs: Any, now: Any, each: (a: Any, b: Any) => Any) => {
  if (!isMap(theirs) || !isMap(now)) return theirs ?? now;
  return Object.fromEntries([...new Set([...Object.keys(theirs), ...Object.keys(now)])].map((k) => [k, theirs[k] == null ? now[k] : now[k] == null ? theirs[k] : each(theirs[k], now[k])]));
};
/** What was written both before and since: both, as with a pin's note. */
const words = (a: Any, b: Any) => (typeof a === 'string' && typeof b === 'string' ? [...new Set([a.trim(), b.trim()])].filter(Boolean).join('\n') : a);
const noted = (a: Any, b: Any) => { const x = newer(a, b), note = words(a?.note ?? b?.note, b?.note ?? a?.note); return note ? { ...x, note } : x; };
const all = (a: Any, b: Any): Any => (Array.isArray(a) && Array.isArray(b) ? lists(a, b, false) : isMap(a) && isMap(b) ? maps(a, b, all) : a);

export function join(how: Join | undefined, theirs: Any, now: Any): Any {
  if (how === 'theirs') return theirs;
  if (theirs == null) return now;
  if (now == null || !how) return theirs;
  if (how === 'list' || how === 'set') return lists(theirs, now, how === 'list');
  if (how === 'map') return maps(theirs, now, newer);
  if (how === 'words' || how === 'noted') return maps(theirs, now, how === 'words' ? words : noted);
  if (how === 'lists') return maps(theirs, now, (a, b) => lists(a, b, false));
  if (how === 'all') return all(theirs, now);
  if (!isMap(theirs) || !isMap(now)) return theirs;
  if ((theirs.on ?? null) !== (now.on ?? null)) return now; // live sharing of another server's: only the present one's can be told anything
  return Object.fromEntries([...new Set([...Object.keys(theirs), ...Object.keys(now)])].map((k) => [k, join(how[k], theirs[k], now[k])]));
}

/**
 * The same hours typed twice, signed in and not, are one: the same start, end, break and job (for a client's time: start, end
 * and client). It stays under their id, with what only the other one says, and its notes go to it. Any other difference is not
 * for us to judge: both stay, and the report says which day overlaps (core/workReport.ts, clash).
 */
function sameHours(theirs: Any, now: Any, visits = new Map<string, string>()): [Any, Any] {
  if (!isMap(theirs) || !isMap(now)) return [theirs, now];
  const a = { ...theirs }, b = { ...now }, to = new Map<string, string>();
  for (const [part, parts] of [['shifts', ['start', 'end', 'breakMs', 'job']], ['clients', ['start', 'end', 'who']]] as const) {
    if (!Array.isArray(a[part]) || !Array.isArray(b[part])) continue;
    const key = (x: Any) => JSON.stringify(parts.map((p) => (typeof x[p] === 'string' ? x[p].trim() : x[p] ?? ''))), had = new Map<string, number>(a[part].flatMap((x: Any, i: number) => (isMap(x) ? [[key(x), i] as const] : [])));
    a[part] = [...a[part]];
    b[part] = b[part].filter((x: Any) => {
      const i = isMap(x) ? had.get(key(x)) : undefined;
      if (i == null || a[part][i].id === x.id) return true;
      const { entered: _e, changed: _c, ...rest } = x;
      (part === 'shifts' ? to : visits).set(x.id, a[part][i].id);
      a[part][i] = { ...rest, ...a[part][i] };
      return false;
    });
  }
  if (isMap(b.notes)) {
    const notes: Record<string, Any> = {};
    for (const [k, v] of Object.entries(b.notes)) { const m = /^shift:([^|]*)(.*)$/s.exec(k), id = m && to.get(m[1]), as = id ? `shift:${id}${m![2]}` : k; notes[as] = as in notes ? words(notes[as], v) : v; }
    b.notes = notes;
  }
  return [a, b];
}
/** Client times that became one: what is known of the other's in the calendar is known of the one that stays, so it isn't put there twice. */
export function sameVisits(theirs: Any, now: Any, calendar: Any): Any {
  const same = new Map<string, string>(), wrote = isMap(calendar) ? calendar.wrote : null;
  sameHours(theirs, now, same);
  return isMap(wrote) && same.size ? { ...calendar, wrote: { ...wrote, ...Object.fromEntries([...same].flatMap(([from, to]) => (wrote[from] ? [[to, wrote[from]]] : []))) } } : calendar;
}
/** One setting, its own way. */
export const joinKept = (k: string, theirs: Any, now: Any): Any => join(JOINS[k], ...(k === 'work:report' ? sameHours(theirs, now) : ([theirs, now] as [Any, Any])));
/** Settings with a part that is only ever theirs. */
export const GUARDED = Object.keys(JOINS).filter((k) => typeof JOINS[k] === 'object' && Object.values(JOINS[k]).includes('theirs'));
