/**
 * Where the pieces of the map come from. OpenFreeMap has a list that says so, and every map used to ask for it first; if that one
 * request failed there was a map with no land, streets or names for as long as it was open. So the address is in the style itself.
 *
 * It carries the date the map was made, and OpenFreeMap answers an older date with today's map (looked at on 2 Jan 2027), so a steady address
 * is never an old map. Steady is also better with no reception: the phone keeps what it has seen under the address it came from, and the
 * list's own address changes every week. services/mapTiles.ts looks once a day whether it still holds.
 */
export const MAP_LIST = 'https://tiles.openfreemap.org/planet';
export const FIRST_ADDRESS = `${MAP_LIST}/20261227_080001_pt/{z}/{x}/{y}.pbf`;

export const isAddress = (v: unknown): v is string => typeof v === 'string' && /^https:\/\/tiles\.openfreemap\.org\/planet\/(?:[\w-]+\/)*\{z\}\/\{x\}\/\{y\}\.pbf$/.test(v);
/** The same but for its date. */
export const sameKind = (a: string, b: string) => { const plain = (s: string) => s.replace(/\/\d{8}_\d{6}_/, '/date_'); return plain(a) === plain(b); };

let at = FIRST_ADDRESS;
export const tilesAt = () => at;
/** Only while the app opens, before any map: a map whose style changes is loaded again in front of them. */
export const setTilesAt = (v: unknown) => { if (isAddress(v)) at = v; };
/** The map's own source, for every style of ours. Whose map it is the app says itself, on every one (components/PictureCredit.tsx). */
export const mapSource = () => ({ type: 'vector' as const, tiles: [at], minzoom: 0, maxzoom: 14 });
/** The style an area is saved for offline by: its pieces have to be kept under the address our maps ask for. The phone's side of the map puts it in (patches/, AskAgain.kt and MLRNAskAgain.m). */
export const savedBy = (style: string) => `${style}?rlt-tiles=${encodeURIComponent(at)}`;
