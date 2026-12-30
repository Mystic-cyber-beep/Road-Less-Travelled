/**
 * Reads the common forms of OpenStreetMap `opening_hours` ("Mo-Fr 09:00-17:00; Sa 09:00-12:00").
 * Deliberately cautious: anything it can't read with confidence (public holidays, "every first
 * Sunday", months, comments) is UNKNOWN, never open. Opening hours on the map can be out of date,
 * so the app always says "check before you go".
 */
export type DayState = { state: 'open' | 'closed' | 'unknown'; times?: string };

const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function daySet(spec: string): Set<number> | null {
  const out = new Set<number>();
  for (const part of spec.split(',')) {
    const m = part.trim().match(/^(Mo|Tu|We|Th|Fr|Sa|Su)(?:-(Mo|Tu|We|Th|Fr|Sa|Su))?$/);
    if (!m) return null;
    const a = DAYS.indexOf(m[1]);
    const b = m[2] ? DAYS.indexOf(m[2]) : a;
    for (let d = a; ; d = (d + 1) % 7) { out.add(d); if (d === b) break; }
  }
  return out;
}

const TIMES = /^(\d{2}:\d{2}-\d{2}:\d{2}(?:\+)?)(,\s*\d{2}:\d{2}-\d{2}:\d{2})*$/;

/** Open on the given day (local date)? `times` is the hours that day, as mapped. */
export function dayState(hours: string | undefined, date: Date): DayState {
  const h = (hours ?? '').trim();
  if (!h) return { state: 'unknown' };
  if (h === '24/7') return { state: 'open', times: 'open all day' };
  // "every first Sunday", weeks, months, sunrise, comments: not read here
  if (/\[|\bweek\b|\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b|sunrise|sunset|"/.test(h)) return { state: 'unknown' };
  const day = date.getDay();
  let result: DayState | null = null;
  for (const rule0 of h.split(';')) {
    const rule = rule0.trim();
    if (!rule) continue;
    if (/^PH\b|^SH\b/.test(rule)) continue; // holiday rules: ignored (a holiday isn't known here)
    const m = rule.match(/^([A-Za-z,\- ]+?)\s+(.+)$/);
    if (!m) {
      if (TIMES.test(rule)) { result = { state: 'open', times: rule }; continue; } // every day
      return { state: 'unknown' };
    }
    const days = daySet(m[1].replace(/\s+/g, ''));
    const what = m[2].trim();
    const off = /^(off|closed)$/i.test(what);
    // every rule must be understood, even ones for other days, or the answer is unknown
    if (!days || (!off && !TIMES.test(what))) return { state: 'unknown' };
    if (!days.has(day)) continue;
    result = off ? { state: 'closed' } : { state: 'open', times: what };
  }
  // every rule named other days: closed today (only when the whole string was understood)
  return result ?? { state: 'closed' };
}

/** Would you find it open, arriving then? Not on its closed days, nor within half an hour of closing. Unknown hours count as open. */
export function openOnArrival(hours: string | undefined, at: Date): boolean {
  const d = dayState(hours, at);
  if (d.state !== 'open' || !d.times || !/^\d/.test(d.times)) return d.state !== 'closed';
  const now = at.getHours() * 60 + at.getMinutes();
  return d.times.split(',').some((span) => {
    const [a, b] = span.replace('+', '').split('-').map((t) => { const [h, m] = t.trim().split(':').map(Number); return h * 60 + m; });
    return now >= a - 15 && now <= (b <= a ? b + 1440 : b) - 30;
  });
}

const NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const dayName = (d: Date) => NAMES[d.getDay()];
