/**
 * Made-up working days for the work report tests and screen checks. The people are invented; the places are public
 * squares, stations and roadhouses. Straight lines at a steady speed, one fix every 5 seconds.
 */
export type Fix = { seg: number; t: number; lat: number; lon: number; acc: number; speed: number };
type At = [number, number]; // lat, lon
export type Step = { to: At; mins: number } | { stop: number } | { pause: number } | { lost: At; mins: number } | { quiet: number };
export interface Trip { id: string; start: number; end: number; purpose: string | null; activity?: string; role?: string; title?: string; note?: string; fixes: Fix[]; status?: string }

export function trip(id: string, start: string, from: At, steps: Step[], o: Partial<Trip> = {}): Trip {
  let t = Date.parse(start), at = from, seg = 0;
  const t0 = t, fixes: Fix[] = [];
  const put = (lat: number, lon: number, speed: number) => fixes.push({ seg, t, lat, lon, acc: 8, speed });
  put(at[0], at[1], 0);
  for (const s of steps) {
    if ('to' in s) {
      const n = s.mins * 12, a = at;
      for (let i = 1; i <= n; i++) { t += 5000; put(a[0] + ((s.to[0] - a[0]) * i) / n, a[1] + ((s.to[1] - a[1]) * i) / n, 12); }
      at = s.to;
    } else if ('stop' in s) for (let i = 1; i <= s.stop * 12; i++) { t += 5000; put(at[0] + (i % 3) * 0.00002, at[1], 0); }
    else if ('pause' in s) { t += s.pause * 60_000; seg++; put(at[0], at[1], 0); }
    else if ('lost' in s) { t += s.mins * 60_000; at = s.lost; put(at[0], at[1], 12); }
    else { t += s.quiet * 60_000; put(at[0], at[1], 0); }
  }
  return { id, start: t0, end: t, purpose: 'work', fixes, ...o };
}

export const PLACE = {
  unley: [-34.9506, 138.6075] as At, norwood: [-34.9211, 138.6306] as At, burnside: [-34.9390, 138.6590] as At, glenelg: [-34.9803, 138.5117] as At, victoriaSquare: [-34.9285, 138.6000] as At,
  prospect: [-34.8830, 138.5940] as At, semaphore: [-34.8390, 138.4830] as At, portAdelaide: [-34.8460, 138.5030] as At,
  ceduna: [-32.1267, 133.6750] as At, yalata: [-31.4800, 131.8400] as At, borderVillage: [-31.6380, 129.0030] as At, eucla: [-31.6760, 128.8860] as At,
};
const P = PLACE;

/** "Robin", support worker: four short visits, one of them by walking with somebody to the shops. 4 January 2027, Adelaide. */
export const supportWorker = () => [
  trip('robin-1', '2027-01-04T08:30:00+10:30', P.unley, [{ to: P.norwood, mins: 14 }]),
  trip('robin-2', '2027-01-04T09:35:00+10:30', P.norwood, [{ to: P.burnside, mins: 11 }]),
  trip('robin-3', '2027-01-04T10:05:00+10:30', P.burnside, [{ to: [-34.9345, 138.6590], mins: 8 }], { activity: 'walk', role: 'passenger' }),
  trip('robin-4', '2027-01-04T11:20:00+10:30', P.burnside, [{ to: [-34.9450, 138.6300], mins: 9 }, { lost: [-34.9500, 138.6120], mins: 6 }, { to: P.unley, mins: 3 }]),
];
/** "Sam", courier: one long recording, 14 drop-offs of 4 minutes, two quick ones of 1 minute, lunch with the recording paused. */
export const courier = () => {
  const steps: Step[] = [];
  for (let i = 0; i < 14; i++) {
    const a: At = [P.prospect[0] + 0.012 * ((i % 4) + 1), P.prospect[1] - 0.009 * (i + 1)];
    steps.push({ to: a, mins: 6 }, { stop: i === 4 || i === 9 ? 1 : 4 });
    if (i === 7) steps.push({ pause: 35 });
  }
  return [trip('sam-1', '2027-01-05T07:55:00+10:30', P.prospect, [...steps, { to: P.portAdelaide, mins: 12 }])];
};
/** "Alex", truck driver: Ceduna to Eucla overnight, over midnight and from Adelaide time into Western Australia's. */
export const truckDriver = () => [
  trip('alex-1', '2027-01-06T21:40:00+10:30', P.ceduna, [{ to: P.yalata, mins: 125 }, { stop: 20 }, { lost: [-31.55, 130.5], mins: 85 }, { to: P.borderVillage, mins: 95 }, { stop: 10 }, { to: P.eucla, mins: 12 }]),
];
/** "Jo": a work trip each side of a school run and a swim that are nobody else's business. */
export const mixedDay = () => [
  trip('jo-work-1', '2027-01-08T08:50:00+10:30', P.victoriaSquare, [{ to: P.prospect, mins: 12 }], { title: 'PRIVATE-NAME visit', note: 'PRIVATE-JOURNAL' }),
  trip('jo-home', '2027-01-08T10:00:00+10:30', P.prospect, [{ to: P.glenelg, mins: 25 }], { purpose: 'everyday', title: 'SECRET swim', note: 'SECRET' }),
  trip('jo-untagged', '2027-01-08T11:30:00+10:30', P.glenelg, [{ to: P.semaphore, mins: 25 }], { purpose: null, title: 'SECRET untagged' }),
  trip('jo-adventure', '2027-01-08T12:30:00+10:30', P.semaphore, [{ to: P.prospect, mins: 20 }], { purpose: 'adventure', title: 'SECRET lookout' }),
  trip('jo-work-2', '2027-01-08T13:15:00+10:30', P.prospect, [{ to: P.victoriaSquare, mins: 13 }]),
];

/** "Kit", night courier, on the night the clocks go back (3 am becomes 2 am, Sunday 4 April 2027): 5 and a half real hours, with a break and a gap in the hour that comes twice. */
export const clocksBack = () => [
  trip('kit-1', '2027-04-03T23:00:00+10:30', P.prospect, [{ to: P.portAdelaide, mins: 200 }, { pause: 30 }, { lost: P.semaphore, mins: 10 }, { to: P.prospect, mins: 90 }]),
];
/** The night they go forward (2 am becomes 3 am, Sunday 3 October 2027): the clock says 4 hours, 3 pass. */
export const clocksForward = () => [trip('kit-2', '2027-10-03T00:30:00+09:30', P.prospect, [{ to: P.semaphore, mins: 60 }, { stop: 30 }, { to: P.prospect, mins: 90 }])];
/** "Lee": a morning job and an evening job on one day, 90 minutes apart, so they look like one shift. */
export const twoJobs = () => [
  trip('lee-am-1', '2027-01-12T07:00:00+10:30', P.unley, [{ to: P.norwood, mins: 15 }]),
  trip('lee-am-2', '2027-01-12T11:00:00+10:30', P.norwood, [{ to: P.unley, mins: 15 }]),
  trip('lee-pm-1', '2027-01-12T12:45:00+10:30', P.unley, [{ to: P.glenelg, mins: 25 }]),
  trip('lee-pm-2', '2027-01-12T16:00:00+10:30', P.glenelg, [{ to: P.unley, mins: 25 }]),
];
/** "Ash": one recording left running. A job, then a private drive to the beach for 40 minutes, then another job. */
export const partPrivate = () => [
  trip('ash-1', '2027-01-13T09:00:00+10:30', P.victoriaSquare, [{ to: P.prospect, mins: 12 }, { stop: 30 }, { to: P.semaphore, mins: 15 }, { stop: 40 }, { to: P.norwood, mins: 24 }, { stop: 20 }, { to: P.unley, mins: 10 }], { title: 'All day' }),
];

/** Two short drives with hours between them: a pick-up and a drop-off, and somebody's whole day in the middle. */
export const pickUpDropOff = () => [
  trip('max-1', '2027-01-14T08:37:00+10:30', P.unley, [{ to: P.norwood, mins: 14 }]),
  trip('max-2', '2027-01-14T14:40:00+10:30', P.norwood, [{ to: P.glenelg, mins: 20 }, { stop: 10 }, { to: P.unley, mins: 20 }]),
];
/** A night shift over midnight, with a trip each side of it. */
export const overnightShift = () => [
  trip('ira-1', '2027-01-15T22:10:00+10:30', P.unley, [{ to: P.prospect, mins: 15 }]),
  trip('ira-2', '2027-01-16T05:30:00+10:30', P.prospect, [{ to: P.unley, mins: 15 }]),
];

/** "Pat": two people at once on Wednesday 3 February 2027 (collect one, collect the other, back for the first, two hours later back for the second), a pick-up after midnight, and a day left recording. */
export const overlappingClients = () => [
  trip('pat-late', '2027-02-02T00:25:00+10:30', P.unley, [{ to: P.norwood, mins: 16 }]),
  trip('pat-1', '2027-02-03T09:00:00+10:30', P.unley, [{ to: P.norwood, mins: 14 }]),
  trip('pat-2', '2027-02-03T09:16:00+10:30', P.norwood, [{ to: P.burnside, mins: 11 }]),
  trip('pat-3', '2027-02-03T10:05:00+10:30', P.burnside, [{ to: P.prospect, mins: 18 }]),
  trip('pat-4', '2027-02-03T13:00:00+10:30', P.prospect, [{ to: P.norwood, mins: 15 }]),
  trip('pat-5', '2027-02-03T15:35:00+10:30', P.norwood, [{ to: P.unley, mins: 14 }]),
  trip('pat-all', '2027-02-05T09:00:00+10:30', P.unley, [{ to: P.norwood, mins: 14 }, { stop: 40 }, { to: P.prospect, mins: 16 }]),
];

/** "Kim": drives to somebody, parks, walks in with them (its own trip, from the car), and drives home later. The drive's recording ran on for some of the walk before the phone knew. */
export const parkedAndWalked = () => {
  const drive = trip('kim-drive', '2027-02-09T09:00:00+10:30', P.unley, [{ to: P.norwood, mins: 14 }]), walk = trip('kim-walk', '2027-02-09T09:14:30+10:30', P.norwood, [{ to: [P.norwood[0] + 0.006, P.norwood[1]], mins: 10 }], { activity: 'walk' });
  return [{ ...drive, fixes: [...drive.fixes, ...walk.fixes.slice(0, 60)] }, walk, trip('kim-home', '2027-02-09T11:35:00+10:30', P.norwood, [{ to: P.unley, mins: 15 }])];
};
