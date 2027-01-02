/**
 * What the map shows near a place (src/data/mapFacts.json, made by tools/roads/around.sh from OpenStreetMap): toilets, a playground,
 * named paths. Nobody here has checked it, so it is always said as the map's, with its date, always "near", and never where our own
 * checked facts already speak of the same thing. What the map doesn't show is not known, and nothing is said.
 */
export const MAP_THINGS = ['toilets', 'playground', 'tables', 'barbecues', 'water'] as const;
export type MapThing = (typeof MAP_THINGS)[number];
/** A path with its whole length in metres; or only its name, when it carries on past here. */
export interface NearOnMap { has?: MapThing[]; paths?: ([string, number] | [string])[] }
export interface MapFacts { about: string; credit: string; licence: string; /** the day the map is from */ date: string | null; places: Record<string, NearOnMap> }

const WORDS: Record<MapThing, [string, /** our own facts already say something of it */ RegExp]> = {
  toilets: ['toilets', /\btoilets?\b/i], playground: ['a playground', /\b(play ?grounds?|playspace|play area|flying fox)\b/i], tables: ['picnic tables', /\b(picnic|tables?)\b/i],
  barbecues: ['a barbecue', /\b(barbecues?|bbqs?)\b/i], water: ['drinking water', /\b(drinking water|water (tap|refill|bottle)|(no|carry|bring|take)( \w+)? water)\b/i],
};
const list = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);
/**
 * Up to two sentences, or null. `known`: everything checked about the place, which wins. `shut`: something there is closed, so no path
 * is offered: it may be the closed one. `only`: one thing that was asked about.
 */
export function mapSays(m: NearOnMap | null | undefined, date: string | null, known: string, shut: boolean, only?: MapThing[] | 'paths'): string | null {
  if (!m || !date) return null;
  const has = only === 'paths' ? [] : (m.has ?? []).filter((x) => WORDS[x] && (!only || only.includes(x)) && !WORDS[x][1].test(known)), low = known.toLowerCase();
  const paths = shut || (only && only !== 'paths') ? [] : (m.paths ?? []).filter(([n]) => !low.includes(n.toLowerCase())).slice(0, 2);
  const way = ([n, len]: [string, number] | [string]) => { const the = /^the /i.test(n) ? n.replace(/^The /, 'the ') : `the ${n}`; return len ? `${the}, ${len < 1000 ? `${len} metres` : len === 1000 ? '1 kilometre' : `${len / 1000} kilometres`} long` : `part of ${the}`; };
  const said = [has.length ? list(has.map((x) => WORDS[x][0])) : null, paths.length ? `${paths.length > 1 ? 'these paths' : 'a path'}: ${paths.map(way).join('; and ')}` : null].filter(Boolean);
  return said.length ? `The map, as of ${date}, shows ${said.join(' near there. It also shows ')}${paths.length ? '' : ' near there'}.`.replace(/(these paths|a path): /, '$1 near there: ') : null;
}
