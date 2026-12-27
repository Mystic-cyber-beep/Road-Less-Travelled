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
    b.newKm += Math.min(j.new_m, j.distance_m) / 1000;
  }
  return out;
}

export function favouriteDay(js: InsightJourney[]): { day: number; km: number } | null {
  const byDay = new Array(7).fill(0);
  for (const j of js) if (effectivePurpose(j).purpose === 'adventure') byDay[new Date(j.started_at).getDay()] += j.new_m / 1000 + j.distance_m / 10000;
  const max = Math.max(...byDay);
  return max > 0 ? { day: byDay.indexOf(max), km: max } : null;
}

/** Weeks in a row (Monday to Sunday) with at least one adventure, counting back from this week or last. */
export function adventureStreak(js: InsightJourney[], now = Date.now()): number {
  const week = (t: number) => { const d = new Date(t); const day = (d.getDay() + 6) % 7; return Math.floor((new Date(d.getFullYear(), d.getMonth(), d.getDate() - day).getTime() + 12 * 3600e3) / (7 * 86400e3)); };
  const weeks = new Set(js.filter((j) => effectivePurpose(j).purpose === 'adventure').map((j) => week(j.started_at)));
  let w = week(now);
  if (!weeks.has(w)) w--;
  let n = 0;
  while (weeks.has(w)) { n++; w--; }
  return n;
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
  return d > 0 ? Math.min(1, r.reduce((s, j) => s + j.new_m, 0) / d) : null;
}

export function purposeKm(js: InsightJourney[]): Record<Purpose, number> {
  const m: Record<Purpose, number> = { adventure: 0, everyday: 0, work: 0 };
  for (const j of js) m[effectivePurpose(j).purpose] += j.distance_m / 1000;
  return m;
}
