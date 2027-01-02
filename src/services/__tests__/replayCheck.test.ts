import { demoStory } from '../../data/tripDemo';
import { START, advance, chapterFrom, goTo, buildTimeline, openStop, resume, seek } from '../../core/tripStory';

/** The app as it is built for people, or for the walkthrough. */
const build = (practice: boolean) => {
  jest.resetModules();
  const was = process.env.EXPO_PUBLIC_SAMPLE_DATA; if (practice) process.env.EXPO_PUBLIC_SAMPLE_DATA = '1'; else delete process.env.EXPO_PUBLIC_SAMPLE_DATA;
  try { return require('../replayCheck') as typeof import('../replayCheck'); } finally { if (was == null) delete process.env.EXPO_PUBLIC_SAMPLE_DATA; else process.env.EXPO_PUBLIC_SAMPLE_DATA = was; }
};
const src = (f: string) => (require('fs') as typeof import('fs')).readFileSync(require('path').join(__dirname, '../..', f), 'utf8');

test('for people a stop is four seconds, its controls stay as they did, and nothing can change that or is written down', () => {
  const c = build(false); c.slowLooks(true);
  expect(c.STOP_WAIT).toEqual({ empty: 6000, photo: 4000, after: 1500 });
  for (const touched of [true, false]) expect(c.stopWait(c.STOP_WAIT.photo, touched)).toBe(4000);
  for (const back of [true, false]) { expect(c.controlsWait(false, back)).toBe(4500); expect(c.controlsWait(true, back)).toBe(8000); }
  c.wentOn(1, 4000, 4000); c.keptThere(1); expect(c.soFarSaid()).toBeNull();
});

test('the walkthrough has the same times until it asks for slow looks; then only what nobody has touched, and controls fetched back, wait', () => {
  const c = build(true);
  expect([c.stopWait(4000, false), c.controlsWait(true, true), c.controlsWait(false, true)]).toEqual([4000, 8000, 4500]);
  c.slowLooks(true);
  expect(c.stopWait(4000, false)).toBe(600_000); expect(c.stopWait(4000, true)).toBe(4000); // a touch that didn't keep it there would show
  expect([c.controlsWait(true, false), c.controlsWait(false, false), c.controlsWait(true, true)]).toEqual([8000, 4500, 600_000]);
  c.slowLooks(false); expect(c.stopWait(4000, false)).toBe(4000);
  c.wentOn(1, 4012, 4000); c.keptThere(2); expect(c.soFarSaid()).toBe('Stops so far: 1 went on by itself after 4.0 s, meant 4.0 s; 2 was kept by a touch');
  c.replayOpens(); expect(c.soFarSaid()).toBeNull();
});

test('the card and the player use these times, and the long one is only asked for by the test page', () => {
  const card = src('components/TripStopCard.tsx'), play = src('app/trip/play.tsx'), page = src('app/test-server.tsx');
  expect(card).toContain('step = stopWait(real, held === stop.id)'); expect(card).toMatch(/if \(!going\) return; const from = Date\.now\(\), id = setTimeout\(.*, step\); return \(\) => clearTimeout\(id\)/); expect(card).toContain('STOP_WAIT as WAIT');
  expect(play).toContain('controlsWait(!!touch && Date.now() - touch < 2000, away.current)'); expect(play).toContain('if (!on) { away.current = false;');
  expect(page).toMatch(/if \(TEST_BUILD && p\.watch\) \{ slowLooks\(/);
});

test('the walkthrough’s made-up trip: its first stop is ahead of where it is put, and there is time to press Pause after each stop', () => {
  const s = demoStory(), tl = buildTimeline(s.legs, s.stops, { fine: true, open: true });
  const until = (p: typeof START, speed: 2 | 30) => { let ms = 0; while (p.stop == null && p.pos < tl.total) { p = advance(tl, p, 200, speed); ms += 200; } return { stop: p.stop, ms }; };
  const first = until(seek(tl, tl.total * 0.02), 30); expect(first.stop).toBe(0); expect(tl.stops[0].stop.name).toBe('Mount Lofty lookout'); expect(first.ms).toBeLessThan(60_000);
  expect(until(resume(openStop(tl, 0)), 30).ms).toBeGreaterThan(180_000); // "Carry on", then pause.yaml
  for (let i = 0; i < tl.stops.length; i++) expect(until(resume(openStop(tl, i)), 2).ms).toBeGreaterThan(600_000);
});

test('TV view is looked at from the first stop on: then the next stop is the one it asks for. From the roadside stop it never could be', () => {
  const s = demoStory(), tl = buildTimeline(s.legs, s.stops, { fine: true, open: true });
  const found = (from: number, played: number) => { let p = resume(openStop(tl, from)); for (let ms = 0; ms < played; ms += 200) p = advance(tl, p, 200, 2); for (let k = 0; k < 4 && p.stop == null; k++) { const c = chapterFrom(tl, p, 1); if (!c) break; p = goTo(tl, c); } return p.stop == null ? null : tl.stops[p.stop].stop.name; };
  for (const played of [0, 60_000, 900_000]) { expect(found(0, played)).toMatch(/^Campuhan Ridge Walk/); expect(found(2, played)).toBeNull(); }
  const flow = (require('fs') as typeof import('fs')).readFileSync(require('path').join(__dirname, '../../../tools/live-test/flows/19-trips.yaml'), 'utf8'), at = (w: string, from = 0) => { const i = flow.indexOf(w, from); expect([w, i >= 0]).toEqual([w, true]); return i; };
  const tv = at('# TV view: big words'), put = at("tapOn: 'Mount Lofty lookout.*'", tv); expect(put).toBeLessThan(at("text: 'TV view.*'", tv)); expect(flow.slice(tv, put)).not.toContain('platform:');
});
