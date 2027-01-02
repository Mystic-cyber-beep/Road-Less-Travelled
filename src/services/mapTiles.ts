import { MAP_LIST, isAddress, sameKind, setTilesAt, tilesAt } from '../core/mapTiles';
import { kvGet, kvSet } from '../data/db';

const KEY = 'map:tiles', DAY = 24 * 3600_000;
interface Kept { at: string; looked: number }
const isKept = (k: unknown): k is Kept => !!k && isAddress((k as Kept).at) && Number.isFinite((k as Kept).looked);

/** The last address known to be good, before any map opens. */
export async function loadTilesAt() { const k = await kvGet<unknown>(KEY, null); if (isKept(k)) setTilesAt(k.at); }

const ask = async (url: string, method: 'GET' | 'HEAD') => {
  const c = new AbortController(), timer = setTimeout(() => c.abort(), 12_000);
  try { return await fetch(url, { method, signal: c.signal }); } finally { clearTimeout(timer); }
};
let looking: Promise<void> | null = null;
/**
 * Once a day, after the app has opened: is the address still good? It is changed only when the map has really moved (another kind of address, or
 * the old one says it isn't there), and then from the next opening, so no map that is open is ever loaded again. No answer: as it was, and asked again another time.
 */
export const lookAtTiles = (now = Date.now()): Promise<void> => (looking ??= (async () => {
  const k = await kvGet<unknown>(KEY, null), had = isKept(k) ? k : null;
  if (had && now - had.looked >= 0 && now - had.looked < DAY) return;
  const at = had?.at ?? tilesAt(), r = await ask(MAP_LIST, 'GET'), today = r.ok ? (await r.json())?.tiles?.[0] : null;
  if (!isAddress(today)) return;
  const gone = today !== at && (!sameKind(today, at) || [404, 410].includes((await ask(at.replace('{z}', '0').replace('{x}', '0').replace('{y}', '0'), 'HEAD')).status));
  await kvSet(KEY, { at: gone ? today : at, looked: now } satisfies Kept);
})().catch(() => {}).finally(() => { looking = null; }));
