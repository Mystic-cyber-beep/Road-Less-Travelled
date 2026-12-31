import { newMetres } from './newRoad';
import { effectivePurpose, Purpose } from './purpose';
import type { Motif, PaletteName } from '../components/art';

/** A month of your exploring: the raw material for Memories and recaps. */
export interface MemJourney {
  id: string; started_at: number; ended_at: number | null; distance_m: number; new_m: number; title: string | null;
  route: string | null; places: string | null; purpose: string | null; activity: string; photos: string | null; note: string | null;
}
export interface MemPlace { id: string; title: string; category: string; visited_at: number; photos: string | null }

export interface MonthMemory {
  key: string; // 2026-12
  year: number; month: number; // month 0-11
  drives: MemJourney[]; walks: MemJourney[]; places: MemPlace[];
  drivenM: number; newM: number; walkedM: number;
  purposeM: Record<Purpose, number>;
  towns: string[];
  photos: { uri: string; journeyId?: string; placeId?: string }[];
  patches: string[]; // achievement ids collected this month
  /** the single longest drive */
  best: MemJourney | null;
}

const monthKey = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const parse = <T,>(s: string | null, d: T): T => { try { return s ? JSON.parse(s) : d; } catch { return d; } };

export function monthMemories(journeys: MemJourney[], places: MemPlace[], unlocked: Record<string, number>): MonthMemory[] {
  const by = new Map<string, MonthMemory>();
  const get = (t: number) => {
    const key = monthKey(t);
    let m = by.get(key);
    if (!m) {
      const d = new Date(t);
      by.set(key, (m = { key, year: d.getFullYear(), month: d.getMonth(), drives: [], walks: [], places: [], drivenM: 0, newM: 0, walkedM: 0,
        purposeM: { adventure: 0, everyday: 0, work: 0 }, towns: [], photos: [], patches: [], best: null }));
    }
    return m;
  };
  for (const j of [...journeys].sort((a, b) => a.started_at - b.started_at)) {
    const m = get(j.started_at);
    if (j.activity === 'walk') { m.walks.push(j); m.walkedM += j.distance_m; }
    else {
      m.drives.push(j); m.drivenM += j.distance_m; m.newM += newMetres(j);
      m.purposeM[effectivePurpose(j).purpose] += j.distance_m;
      if (!m.best || j.distance_m > m.best.distance_m) m.best = j;
    }
    for (const p of parse<string[]>(j.places, [])) if (!m.towns.includes(p)) m.towns.push(p);
    for (const ph of parse<{ local?: string; remote?: string }[]>(j.photos, [])) {
      const uri = ph.local ?? ph.remote;
      if (uri) m.photos.push({ uri, journeyId: j.id });
    }
  }
  for (const p of places) {
    const m = get(p.visited_at);
    m.places.push(p);
    for (const ph of parse<{ local?: string; remote?: string }[]>(p.photos, [])) {
      const uri = ph.local ?? ph.remote;
      if (uri) m.photos.push({ uri, placeId: p.id });
    }
  }
  for (const [id, at] of Object.entries(unlocked)) get(at).patches.push(id);
  return [...by.values()].sort((a, b) => b.key.localeCompare(a.key));
}

/** A year's story, from its months. */
export function yearRecap(months: MonthMemory[], year: number) {
  const ms = months.filter((m) => m.year === year);
  const sum = (f: (m: MonthMemory) => number) => ms.reduce((s, m) => s + f(m), 0);
  const towns = [...new Set(ms.flatMap((m) => m.towns))];
  const busiest = [...ms].sort((a, b) => b.newM - a.newM)[0] ?? null;
  const best = ms.map((m) => m.best).filter(Boolean).sort((a, b) => b!.distance_m - a!.distance_m)[0] ?? null;
  const purposeM: Record<Purpose, number> = { adventure: 0, everyday: 0, work: 0 };
  for (const m of ms) for (const k of Object.keys(purposeM) as Purpose[]) purposeM[k] += m.purposeM[k];
  return {
    year, months: ms.length,
    drives: sum((m) => m.drives.length), walks: sum((m) => m.walks.length),
    drivenM: sum((m) => m.drivenM), newM: sum((m) => m.newM), walkedM: sum((m) => m.walkedM),
    places: sum((m) => m.places.length), photos: sum((m) => m.photos.length), patches: ms.flatMap((m) => m.patches),
    towns, busiest, best, purposeM,
  };
}

/** Each month gets its own illustration, by season (southern hemisphere by default) and mood. */
export function monthArt(month: number, south = true): { motif: Motif; palette: PaletteName } {
  const season = Math.floor(((south ? (month + 6) % 12 : month) + 1) / 3) % 4; // 0 winter, 1 spring, 2 summer, 3 autumn
  return [
    { motif: 'peaks', palette: 'night' },
    { motif: 'waterfall', palette: 'meadow' },
    { motif: 'coast', palette: 'ocean' },
    { motif: 'hills', palette: 'desert' },
  ][season] as { motif: Motif; palette: PaletteName };
}
