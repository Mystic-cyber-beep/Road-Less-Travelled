import type { Report } from './workReport';

const day = (d: string, o: Intl.DateTimeFormatOptions) => new Date(`${d.length === 7 ? `${d}-15` : d}T12:00:00Z`).toLocaleDateString('en-AU', { ...o, timeZone: 'UTC' }).replace(/,/g, '');

/** "Work hours and travel, Mon 4 Jan 2027, Robin": enough to find it again, and nothing about anybody else. */
export function subjectOf(r: Report): string {
  const when = r.kind === 'month' ? day(r.day, { month: 'long', year: 'numeric' }) : `${r.kind === 'week' ? 'week of ' : ''}${day(r.day, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}`;
  return [r.shifts.length ? 'Work hours and travel' : 'Work travel', when, r.name].filter(Boolean).join(', ').replace(/\s+/g, ' ');
}
/** "work-hours-2027-01-04-robin", safe in any file system. */
export function fileName(r: Report): string {
  const who = r.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
  return [r.shifts.length ? 'work-hours' : 'work-travel', r.kind === 'week' ? 'week-of' : r.kind === 'shift' ? (r.shifts.length ? 'shift' : 'trips') : '', r.day, who].filter(Boolean).join('-');
}
export const weekFile = (r: Report) => fileName(r).replace(/^work-(hours|travel)-week-of/, 'work-week');
export const isAddress = (s: string) => /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>.]{2,}$/.test(s.trim());
