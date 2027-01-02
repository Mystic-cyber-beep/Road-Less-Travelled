import type { MotionEvent } from './motion';

/**
 * How each automatic drive was noticed, for the problem report: numbers and fixed words, never a place. It says whether the
 * closer looks (core/departure.ts) really happen on a phone, or whether the once-a-minute look or the fence had to do it.
 */
export type Hint = 'movement sensor' | 'in a vehicle' | 'bicycle' | 'walking' | 'steps';
export interface HintSeen { at: number; hint: Hint; /** the first look taken after it */ look?: number }
export interface StartNote {
  /** when the drive began */ t: number;
  by: 'closer look' | 'slow look' | 'fence' | 'woken by movement' | 'unknown';
  hint: Hint | null;
  /** seconds from the hint */ toLook: number | null; toPoint: number | null;
  /** hints since the trip before which came to nothing: they were only pottering about */ idle: number;
  /** seconds from the first point until Android said "in a vehicle"; less than 0 is before it. Null: it hadn't by the time this was known to be a drive */
  vehicle: number | null;
  /** the first word from the movement sensor around then, heard by the app or not: seconds from the first point, less than 0 is before it. Null: none */
  fired?: number | null;
  /** straight-line metres from where they parked; null: not known. `under`: any gap is smaller than the phone can tell, which is this many metres */
  missed: number | null; under?: number;
  sensor: string | null; activity: boolean | null; unrestricted: boolean | null; saver: boolean | null;
}

/** Which hint began this run of closer looks. Android's own events are written down at the same moment; the sensor's are not. */
export function hintOf(q: { since: number; vehicle: boolean; gps?: boolean }, events: MotionEvent[]): Hint {
  const said = events.filter((e) => e.e === 'transition' && e.x === 'enter' && Math.abs(e.t - q.since) <= 5000).map((e) => e.a);
  if (q.vehicle) return said.includes('bicycle') && !said.includes('vehicle') ? 'bicycle' : 'in a vehicle';
  if (said.includes('walking') || said.includes('running')) return 'walking';
  return q.gps ? 'steps' : 'movement sensor';
}

/** The hints of one setting-off, with a new look taken into account. Runs further apart than five minutes aren't one. */
export function seeHint(before: HintSeen[], q: { since: number; vehicle: boolean; gps?: boolean } | null, looks: number[], events: MotionEvent[]): HintSeen[] {
  const last = before[before.length - 1];
  const all = q && last?.at !== q.since ? [...before.filter((h) => q.since - h.at < 5 * 60_000), { at: q.since, hint: hintOf(q, events) }] : before;
  return all.map((h) => (h.look != null ? h : { ...h, look: looks.filter((t) => t >= h.at).sort((a, b) => a - b)[0] }));
}

/**
 * How far apart two places have to be before it is more than both could be wrong by: a phone's own figure is right two times
 * in three and now and then far out, so three times the two together, and never under 60 m.
 */
export const plainlyApart = (a: number, b: number) => Math.max(60, 3 * Math.hypot(a, b));

/** The movement sensor's own log (Motion.kt): what it did, first and last time, and how often. */
export interface SensorEvent { t: number; e: 'fired' | 'looks' | 'no-looks' | 'resting' | 'refused' | 'no-sensor' | 'during' | 'enough' | 'not-asked'; u?: number; n?: number }
const SENSOR_WORDS: Record<SensorEvent['e'], string> = {
  fired: 'the sensor felt movement', looks: 'closer looks on', 'no-looks': 'closer looks not possible', resting: 'felt movement during a rest', refused: 'the phone refused the sensor',
  'no-sensor': 'the phone has no such sensor', during: 'felt movement during closer looks', enough: 'spoke too often: left until the next slow look', 'not-asked': 'moved, but the sensor hadn’t been asked',
};
export function parseSensorLog(raw: string): SensorEvent[] {
  try { const v = JSON.parse(raw); return Array.isArray(v) ? v.filter((x) => typeof x?.t === 'number' && x.e in SENSOR_WORDS) : []; } catch { return []; }
}
export const describeSensor = (x: SensorEvent) => `${new Date(x.t).toISOString().slice(0, 19).replace('T', ' ')} ${SENSOR_WORDS[x.e]}${(x.n ?? 1) > 1 ? ` (${x.n} times)` : ''}`;
/** What a day of it costs: how often it woke the app. */
export function describeSensorDay(raw: string | null): string[] {
  try { const v = JSON.parse(raw ?? 'null'); return typeof v?.n === 'number' ? [`It spoke ${v.n} time${v.n === 1 ? '' : 's'} in the last 24 hours, at most ${v.most} in one hour`] : []; } catch { return []; }
}
/** The first time it felt movement from three minutes before a trip's first point until two after. */
export function firedNear(log: SensorEvent[], first: number): number | null {
  const all = log.filter((x) => x.e === 'fired' || x.e === 'resting' || x.e === 'during').flatMap((x) => [x.t, x.u ?? x.t]).filter((t) => t >= first - 180_000 && t <= first + 120_000).sort((a, b) => a - b);
  return all.length ? Math.round((all[0] - first) / 1000) : null;
}

export const vehicleAfter = (events: MotionEvent[], first: number) => {
  const e = events.find((x) => x.e === 'transition' && x.x === 'enter' && x.a === 'vehicle' && x.t >= first - 5 * 60_000);
  return e ? Math.round((e.t - first) / 1000) : null;
};

const yes = (v: boolean | null, y: string, n: string, q: string) => (v == null ? q : v ? y : n);
export function describeStart(s: StartNote): string {
  const when = new Date(s.t).toISOString().slice(0, 16).replace('T', ' ');
  return [
    `${when} noticed by ${s.by}`,
    s.hint ? `hint: ${s.hint}${s.toLook != null ? `, first look ${s.toLook} s after it` : ', no look after it'}${s.toPoint != null ? `, first point ${s.toPoint < 0 ? `${-s.toPoint} s before it` : `${s.toPoint} s after it`}` : ''}` : 'no hint seen',
    ...(s.idle ? [`${s.idle} earlier hint${s.idle === 1 ? '' : 's'} came to nothing`] : []),
    ...(s.fired === undefined ? [] : [s.fired == null ? 'nothing noted from the sensor' : `the sensor felt movement ${Math.abs(s.fired)} s ${s.fired < 0 ? 'before' : 'after'} the first point`]),
    s.vehicle == null ? 'Android hadn’t said “in a vehicle”' : `Android said “in a vehicle” ${Math.abs(s.vehicle)} s ${s.vehicle < 0 ? 'before' : 'after'} the first point`,
    s.missed != null ? `missed at the start about ${s.missed} m` : s.under ? `missed at the start under ${s.under} m, too little to tell` : 'missed at the start: not known',
    `sensor ${s.sensor ?? 'not asked'}`, yes(s.activity, 'activity allowed', 'activity not allowed', 'activity unknown'),
    yes(s.unrestricted, 'battery unrestricted', 'battery restricted', 'battery unknown') + (s.saver ? ', power saving on' : ''),
  ].join('; ');
}
