import { LonLat } from '../core/geo';
import { DaysMode, DaysPlan, planMyDays, splitIntoDays } from '../core/boardDays';
import { OutingPrefs, normalizePrefs, withBudget } from '../core/outings';
import { chooseStart } from '../core/pins';
import { kvGet } from '../data/db';
import { addDay, assignToDay, boardPins, loadPins, withEnd } from './pins';

/**
 * "Plan from this board" as days (a holiday board): split the pins into days, or plan the days you
 * already arranged. Saving puts the days on the board's itinerary: additive only. Existing days are
 * reused in order (never renamed or deleted), new ones are added when more are needed, and only the
 * planned pins move; every other pin and day stays exactly as it was.
 */
export interface DaysRequest {
  minutes: number;
  pinIds?: string[];
  start?: { from: LonLat; name: string; pinId?: string } | null;
  finish?: { lonlat: LonLat; name: string } | null;
  here?: LonLat | null;
  /** 'mine': the board's own days; otherwise split the pins */
  mode: DaysMode | 'mine';
  maxDays?: number;
}

export async function planBoardDays(boardId: string, req: DaysRequest): Promise<(DaysPlan & { from: LonLat; startName: string }) | null> {
  const s = await loadPins();
  const board = s.boards.find((b) => b.id === boardId);
  if (!board) return null;
  const all = boardPins(s, boardId);
  const pins = (req.pinIds ? all.filter((p) => req.pinIds!.includes(p.id)) : all).map(withEnd);
  const start = req.start ?? chooseStart(board, all, req.here ?? null);
  if (!start) return null;
  const prefs: OutingPrefs = { ...withBudget(normalizePrefs(await kvGet<Partial<OutingPrefs> | null>('outings:prefs', null)), req.minutes), interests: [] };
  const base = { boardId, boardName: board.name, from: start.from, startName: start.name, startPinId: start.pinId, ...(req.finish ? { finish: req.finish } : {}), pins, prefs };
  const plan = req.mode === 'mine' ? planMyDays(base, s.entries, s.days) : splitIntoDays({ ...base, mode: req.mode, maxDays: req.maxDays });
  return { ...plan, from: start.from, startName: start.name };
}

/** Does the board already have pins arranged in days? (Saving a split would move them.) */
export async function boardHasDays(boardId: string): Promise<boolean> {
  const s = await loadPins();
  const days = new Set(s.days.filter((d) => d.boardId === boardId).map((d) => d.id));
  return s.entries.some((e) => e.boardId === boardId && e.dayId && days.has(e.dayId));
}

/**
 * Put a split onto the board's itinerary: day N of the plan goes on the board's Nth day (made when
 * missing), its pins in driving order. Returns how many days were added.
 */
export async function saveDaysToBoard(boardId: string, plan: Pick<DaysPlan, 'days'>): Promise<number> {
  const s = await loadPins();
  const existing = s.days.filter((d) => d.boardId === boardId).sort((a, b) => a.ord - b.ord);
  let added = 0;
  const withPins = plan.days.filter((d) => d.pinIds.length);
  for (const [i, d] of withPins.entries()) {
    const day = existing[i] ?? (added++, await addDay(boardId, `Day ${i + 1}`));
    // in driving order: each goes to the end of the day (moved off any other day it was on)
    for (const pinId of d.pinIds) await assignToDay(boardId, pinId, day.id);
  }
  return added;
}
