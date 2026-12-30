import { LonLat, haversine } from './geo';
import type { Board, Pin } from './pins';

/**
 * Which board a place belongs on when it is saved with one tap, going only by what is already on this phone: a board
 * named for the area it is in, then one named for its kind ("Waterfalls"), then one whose places are close by, then the
 * board used last. Null when none of them suits: a trip to Bali is no home for a beach in Adelaide.
 */
export interface ToSave { name: string; kind: string; lonlat: LonLat; /** "Fleurieu Peninsula", "Bali": the areas it is in */ areas: string[] }

const KINDS: Record<string, RegExp> = {
  beach: /\bbeach(es)?\b|\bswim|\bsurf/, waterfall: /\b(water)?falls?\b/, lookout: /\blookouts?\b|\bviews?\b/, cafe: /\bcaf[eé]s?\b|\bcoffee\b/,
  camp: /\bcamp/, garden: /\bgardens?\b/, picnic: /\bpicnics?\b/, reserve: /\bparks?\b|\bwalks?\b|\bhik(e|es|ing)\b/, heritage: /\bhistor|\bruins?\b|\bheritage\b/,
  market: /\bmarkets?\b/, thrift: /\bop shops?\b|\bthrift/, farm: /\bfarms?\b/, scenic: /\bdrives?\b|\broads?\b/,
};
const plain = (s: string) => ` ${s.toLowerCase().replace(/[^\p{L}\p{N}é]+/gu, ' ').trim()} `;
const NEAR = 40_000, FAR = 250_000;

export function rightBoard(boards: { board: Board; pins: Pin[] }[], to: ToSave, last: string | null): string | null {
  const areas = to.areas.map(plain).filter((a) => a.trim().length > 2);
  let best: { id: string; n: number } | null = null;
  for (const { board, pins } of boards) {
    const said = plain([board.name, board.region, board.country].filter(Boolean).join(' ')), name = board.name.toLowerCase();
    const kinds = Object.keys(KINDS).filter((k) => KINDS[k].test(name)), at = pins.map((p) => p.place.lonlat);
    if (board.start) at.push(board.start.lonlat);
    const nearest = at.length ? Math.min(...at.map((x) => haversine(x, to.lonlat))) : null, trip = !!board.startsAt || !!board.region || /\b20\d\d\b/.test(name);
    const here = areas.some((a) => said.includes(a)), kind = kinds.includes(to.kind);
    if (kinds.length && !kind) continue; // "Waterfalls" is only for waterfalls, wherever they are
    let n: number;
    if (here) n = 100 + (kind ? 5 : 0);
    else if (kind) n = 80;
    else if (nearest != null && nearest > FAR) continue;
    else if (trip && (nearest == null || nearest > NEAR * 2)) continue; // a trip's board, and nothing says this is part of it
    else if (nearest != null && nearest < NEAR) n = 60 - nearest / 4000;
    else if (board.id === last) n = 30;
    else n = board.system === 'wish' ? 5 : 10;
    if (board.id === last) n += 12; // a tie, or nearly: carry on where you were
    if (!best || n > best.n) best = { id: board.id, n };
  }
  return best?.id ?? null;
}
