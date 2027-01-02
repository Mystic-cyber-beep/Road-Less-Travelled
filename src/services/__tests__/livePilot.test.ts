/** The small test on the family's own server: a store build with the sharing screens, and no made-up people. */
const load = (env: Record<string, string>) => {
  const was = { ...process.env }; Object.assign(process.env, env);
  let r: any, l: any;
  jest.isolateModules(() => { r = require('../../config/release'); l = require('../live'); });
  process.env = was; return { r, l };
};

test('only a build made for the test gets the screens; nothing else unfinished comes with them', () => {
  expect(load({ EXPO_PUBLIC_STORE: '1' }).r.SHOW.live).toBe(false);
  const { SHOW } = load({ EXPO_PUBLIC_STORE: '1', EXPO_PUBLIC_LIVE_PILOT: '1' }).r;
  expect(SHOW).toEqual({ community: false, live: true, testTools: false, trips: false, films: false, today: true, come: false, workReport: false, workCalendar: false, posterMaps: true, postcards: true, planned: false, drives: false });
});

test('a part that isn’t proven can be left out of a test build by name, and nothing else goes with it', () => {
  const { SHOW } = load({ EXPO_PUBLIC_LEAVE_OUT: 'posterMaps, films' }).r;
  expect(SHOW).toEqual({ community: true, live: true, testTools: true, trips: true, films: false, today: true, come: true, workReport: true, workCalendar: true, posterMaps: false, postcards: true, planned: true, drives: true });
  const shop = load({ EXPO_PUBLIC_STORE: '1', EXPO_PUBLIC_LEAVE_OUT: 'postcards' }).r.SHOW;
  expect([shop.posterMaps, shop.postcards, shop.community]).toEqual([true, false, false]);
});

test('switched off, or signed out, it says so and never falls back to made-up people', async () => {
  const { l } = load({ EXPO_PUBLIC_STORE: '1', EXPO_PUBLIC_LIVE_PILOT: '1' });
  await expect(l.createSession({ kind: 'share', minutes: 60 })).rejects.toThrow(/live_(off|signed_out)/);
  await expect(l.peekInvite('ABCDEFGHJKLMNPQR')).rejects.toThrow(/live_(off|signed_out)/);
  expect(l.liveState().sessions).toEqual([]);
  expect(l.liveProblem(new Error('live_off'))).toMatch(/isn’t on for you/); // whoever isn't named is told only that
});

test('which builds may really share: the trial’s, the live test’s and the practice phones’, and no other', () => {
  expect(load({}).r.LIVE_REAL).toBe(false); expect(load({ EXPO_PUBLIC_STORE: '1' }).r.LIVE_REAL).toBe(false); expect(load({ EXPO_PUBLIC_STORE: '1', EXPO_PUBLIC_SAMPLE_DATA: '1' }).r.LIVE_REAL).toBe(false);
  expect(load({ EXPO_PUBLIC_LIVE_PILOT: '1' }).r.LIVE_REAL).toBe(true); expect(load({ EXPO_PUBLIC_SAMPLE_DATA: '1' }).r.LIVE_REAL).toBe(true);
});

test('the phone and the server mean the same version of the app', () => {
  expect(require('fs').readFileSync(require('path').join(__dirname, '../../../supabase/livefamily/trial.sql'), 'utf8')).toContain(`mark = '${load({}).r.LIVE_MARK}'`);
});

test('without it, everything is as before', async () => {
  const { l } = load({});
  expect(l.liveProblem(new Error('live_adults_only'))).toMatch(/18 or over/);
});

test('the trial offers no time longer than the two hours the server gives', () => {
  const { PILOT_LENGTHS, PILOT_MAX_MIN } = require('../../core/live');
  for (const l of Object.values(PILOT_LENGTHS).flat() as { min: number }[]) expect(l.min).toBeLessThanOrEqual(PILOT_MAX_MIN);
  const sql = require('fs').readFileSync(require('path').join(__dirname, '../../../supabase/livefamily/trial.sql'), 'utf8');
  expect(PILOT_MAX_MIN).toBe(120); expect(sql).toMatch(/created_at \+ interval '2 hours'/);
});
