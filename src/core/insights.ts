import { newMetres } from './newRoad';
import { Purpose, effectivePurpose } from './purpose';

/** Exploration insights (Wanderer): pure functions of the journey list, all worked out on the phone. */
export interface InsightJourney { started_at: number; distance_m: number; new_m: number; purpose: string | null; places: string | null }

export interface MonthBar { key: string; start: number; adventure: number; everyday: number; work: number; newKm: number }

export function monthlyBars(js: InsightJourney[], now = Date.now(), months = 6): MonthBar[] {
  const d = new Date(now);
  const out: MonthBar[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const s = new Date(d.getFullYear(), d.getMonth() - i, 1).getTime();
    out.push({ key: `${new Date(s).getFullYear()}-${new Date(s).getMonth()}`, start: s, adventure: 0, everyday: 0, work: 0, newKm: 0 });
  }
  for (const j of js) {
    const m = new Date(j.started_at);
    const b = out.find((x) => x.key === `${m.getFullYear()}-${m.getMonth()}`);
    if (!b) continue;
    b[effectivePurpose(j).purpose] += j.distance_m / 1000;
    b.newKm += newMetres(j) / 1000;
  }
  return out;
}

export function favouriteDay(js: InsightJourney[]): { day: number; km: number } | null {
  const byDay = new Array(7).fill(0);
  for (const j of js) if (effectivePurpose(j).purpose === 'adventure') byDay[new Date(j.started_at).getDay()] += newMetres(j) / 1000 + j.distance_m / 10000;
  const max = Math.max(...byDay);
  return max > 0 ? { day: byDay.indexOf(max), km: max } : null;
}

/** Adventures recorded: all of them (a total that only grows) and how many were this calendar month. Never a run that can be lost. */
export function adventureCount(js: InsightJourney[], now = Date.now()): { total: number; month: number } {
  const d = new Date(now), start = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  const own = js.filter((j) => effectivePurpose(j).purpose === 'adventure');
  return { total: own.length, month: own.filter((j) => j.started_at >= start).length };
}

export function topPlaces(js: InsightJourney[], n = 5): { name: string; trips: number }[] {
  const count = new Map<string, number>();
  for (const j of js) {
    let ps: string[] = [];
    try { ps = j.places ? JSON.parse(j.places) : []; } catch {}
    for (const p of new Set(ps)) count.set(p, (count.get(p) ?? 0) + 1);
  }
  return [...count.entries()].map(([name, trips]) => ({ name, trips })).sort((a, b) => b.trips - a.trips || a.name.localeCompare(b.name)).slice(0, n);
}

export function newShare(js: InsightJourney[], since = 0): number | null {
  const r = js.filter((j) => j.started_at >= since);
  const d = r.reduce((s, j) => s + j.distance_m, 0);
  // matching can credit slightly more new road than the recorded distance: never show over 100%
  return d > 0 ? Math.min(1, r.reduce((s, j) => s + newMetres(j), 0) / d) : null;
}

export function purposeKm(js: InsightJourney[]): Record<Purpose, number> {
  const m: Record<Purpose, number> = { adventure: 0, everyday: 0, work: 0 };
  for (const j of js) m[effectivePurpose(j).purpose] += j.distance_m / 1000;
  return m;
}
