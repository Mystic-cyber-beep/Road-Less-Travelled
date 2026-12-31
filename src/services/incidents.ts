import { kvGet, kvSet } from '../data/db';

/**
 * What went right and wrong with recording and opening, on this phone only: an event from a fixed
 * list, when, how long it took, and a fixed category. Never places, coordinates, names, trip ids or
 * raw error text (those can contain any of them). Shared only if the person chooses to, after seeing it.
 */
export type Incident = { t: number; e: IncidentKind; ms?: number; d?: string };
export type IncidentKind = 'opened' | 'open-failed' | 'stall' | 'start' | 'start-failed' | 'live-stop-waiting' | 'finish-saved' | 'parked-walk-began' | 'walk-drive-began' | 'finish-failed'
  | 'start-slow' | 'trip-stopped-saved' | 'trip-left-saved' | 'location-slow' | 'location-failed' | 'screen-failed' | 'storage-low' | 'fixes-waiting' | 'postcard-failed';

export const INCIDENT_TEXT: Record<IncidentKind, string> = {
  opened: 'App opened',
  'open-failed': 'App couldn’t open its saved data',
  stall: 'App stopped responding for a moment',
  start: 'Trip started',
  'start-failed': 'Trip couldn’t start',
  'start-slow': 'Starting a trip was slow',
  'live-stop-waiting': 'Stopped sharing; telling the server as soon as there’s reception',
  'finish-saved': 'Trip saved',
  'walk-drive-began': 'Drove off from a walk: the walk was saved, and the drive recorded from there',
  'parked-walk-began': 'Parked and walked away: the drive was saved, and the walk recorded from there',
  'finish-failed': 'Trip couldn’t be saved (it kept recording)',
  'trip-stopped-saved': 'Trip saved by itself after stopping',
  'trip-left-saved': 'Unfinished trip from earlier saved up to its last point',
  'location-slow': 'Phone’s location service was slow to answer',
  'location-failed': 'Phone’s location service refused',
  'screen-failed': 'A screen couldn’t be drawn',
  'storage-low': 'Phone storage was low',
  'fixes-waiting': 'Phone couldn’t store part of a trip yet (kept, and tried again)',
  'postcard-failed': 'Couldn’t tell whether a trip has a postcard',
};

/** An error as one of a few fixed categories; its own words are never kept. */
export function faultKind(e: unknown): string {
  const m = String((e as any)?.message ?? e ?? '');
  if (/SQLITE_FULL|disk is full|ENOSPC|no space/i.test(m)) return 'phone storage full';
  if (/SQLITE_BUSY|locked/i.test(m)) return 'storage busy';
  if (/corrupt|not a database/i.test(m)) return 'storage damaged';
  if (/sqlite|database/i.test(m)) return 'storage error';
  if (/answering|timed? ?out|too long/i.test(m)) return 'no answer in time';
  if (/ForegroundServiceStartNotAllowed|background/i.test(m)) return 'blocked in the background';
  if (/permission|unauthori[sz]ed/i.test(m)) return 'permission missing';
  if (/disabled|unavailable|services/i.test(m)) return 'location turned off';
  if (/network|fetch|connection/i.test(m)) return 'network';
  return 'other error';
}

const KEY = 'diag:incidents:v1';
const KEEP = 80, STALLS = 40;
/** The newest, but a bad day's freezes never push out when trips were started and saved. */
const fewer = (l: Incident[]) => { let more = l.filter((i) => i.e === 'stall').length - STALLS; return l.filter((i) => i.e !== 'stall' || more-- <= 0).slice(-KEEP); };
let waiting: Incident[] = [];
let saving: Promise<void> | null = null;

/** Never waits, never throws. If storage is the problem, the note is kept until storage works again. */
export function note(e: IncidentKind, more: { ms?: number; d?: string } = {}) {
  waiting.push({ t: Date.now(), e, ...(more.ms != null ? { ms: Math.round(more.ms) } : {}), ...(more.d ? { d: more.d } : {}) });
  if (waiting.length > KEEP) waiting = fewer(waiting);
  saving ??= save().finally(() => { saving = null; });
}

async function save() {
  await Promise.resolve(); // notes made together are saved together
  while (waiting.length) {
    const batch = waiting;
    waiting = [];
    try {
      await kvSet(KEY, fewer([...(await kvGet<Incident[]>(KEY, [])), ...batch]));
    } catch {
      waiting = fewer([...batch, ...waiting]);
      return;
    }
  }
}

export async function incidents(): Promise<Incident[]> {
  await saving;
  return [...(await kvGet<Incident[]>(KEY, []).catch(() => [])), ...waiting];
}

/** A last safeguard on the whole report: anything that looks like a position, address, link or id is removed. */
export function redact(text: string): string {
  return text
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, '[link]')
    .replace(/\S+@\S+\.\S+/g, '[email]')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f-]{13,}\b/gi, '[id]')
    .replace(/(?<![\d.])-?\d{1,3}\.\d{3,}\b/g, '[number]')
    .replace(/\b(?:eyJ|sk_|pk_|sb_|sbp_)[\w.-]{8,}/g, '[key]')
    .replace(/\/(?:data|storage|var|Users)\/\S+/g, '[file]');
}

const stamp = (t: number) => new Date(t).toISOString().slice(0, 19).replace('T', ' ');

export function describeIncidents(list: Incident[]): string[] {
  return list.map((i) => `${stamp(i.t)} ${INCIDENT_TEXT[i.e] ?? i.e}${i.d ? ` (${i.d})` : ''}${i.ms != null ? ` · ${(i.ms / 1000).toFixed(1)} s` : ''}`);
}
