/**
 * Totals that count the same stretch of time once.
 *
 * The same trip can have been recorded twice (an automatic and a hand-started journey, or a trip
 * left running while another was recorded). Nobody was on two trips at once, so where recordings
 * overlap (for distance, by more than a minute; for time, at all) the busier one counts for that stretch, spread evenly over its own
 * length. The journeys themselves are never merged, changed or hidden.
 */
export interface Timed { started_at: number; ended_at: number | null }

/** Longer than this isn't one trip but a wrong date (some phones report old GPS times): simply added. */
const DAY = 24 * 3600_000;
const TOUCHING = 60_000; // trips that merely touch (one ends as the next starts) are separate

export function countOnce<T extends Timed>(rows: T[], value: (r: T) => number, touching = TOUCHING): { total: number; overlapping: number } {
  let total = 0, overlapping = 0;
  const spans: T[] = [];
  for (const r of rows) {
    if (r.ended_at && r.ended_at > r.started_at && r.ended_at - r.started_at <= DAY) spans.push(r);
    else total += value(r);
  }
  spans.sort((a, b) => a.started_at - b.started_at || a.ended_at! - b.ended_at!);
  for (let i = 0; i < spans.length;) {
    let end = spans[i].ended_at!, j = i + 1;
    while (j < spans.length && spans[j].started_at < end - touching) end = Math.max(end, spans[j++].ended_at!);
    const group = spans.slice(i, j);
    i = j;
    if (group.length === 1) { total += value(group[0]); continue; }
    overlapping += group.length;
    const cuts = [...new Set(group.flatMap((r) => [r.started_at, r.ended_at!]))].sort((a, b) => a - b);
    for (let k = 1; k < cuts.length; k++) {
      let rate = 0;
      for (const r of group) if (r.started_at <= cuts[k - 1] && r.ended_at! >= cuts[k]) rate = Math.max(rate, value(r) / (r.ended_at! - r.started_at));
      total += rate * (cuts[k] - cuts[k - 1]);
    }
  }
  return { total, overlapping };
}
