import { APART, COME, Fix, about, betterSpot, circle, heard, howExact, howFarTo, isCome, metInCar, readyToSend, sendAgain, smsUrl, spotOf, stage, stepTogether, textFor, whichWay } from '../comeGetMe';
import { haversine } from '../geo';
import { setUnits } from '../units';

beforeAll(() => setUnits('km'));
// a public place: Victoria Square, Adelaide
const LAT = -34.92866, LON = 138.59986, T = 1_800_000_000_000;
const fix = (acc: number, s = 0, north = 0): Fix => ({ t: T + s * 1000, lat: LAT + north / 111_320, lon: LON, acc });

describe('the best spot so far', () => {
  test('a surer reading wins, a poorer one that agrees only keeps it fresh', () => {
    let b = betterSpot(null, fix(60));
    b = betterSpot(b, fix(18, 2, 12)); expect(b.acc).toBe(18);
    b = betterSpot(b, fix(20, 4, 8)); expect(b).toMatchObject({ acc: 18, t: T + 4000 });
    b = betterSpot(b, fix(90, 6, 30)); expect(b).toMatchObject({ acc: 18, t: T + 4000 }); // too vague to vouch for it
    b = betterSpot(b, fix(6, 8, 3)); expect(b.acc).toBe(6);
    expect(betterSpot(b, fix(3, 1))).toBe(b); // an old one arriving late
  });
  test('walking somewhere else moves it, one wild reading does not', () => {
    const b = betterSpot(null, fix(8));
    expect(betterSpot(b, fix(12, 60, 120)).acc).toBe(12);
    expect(betterSpot(b, fix(400, 60, 900))).toBe(b);
  });
  test('it waits for a good one, but not for ever, and not with a flat battery', () => {
    expect(readyToSend(null, 60_000, true)).toBe(false);
    expect(readyToSend(fix(8), 500, false)).toBe(true);
    expect([500, 7_000, 8_000].map((w) => readyToSend(fix(30), w, false))).toEqual([false, false, true]);
    expect([8_000, 19_000, 20_000].map((w) => readyToSend(fix(300), w, false))).toEqual([false, false, true]);
    expect(readyToSend(fix(300), 0, true)).toBe(true);
  });
  test('sent again when clearly better, somewhere else, or every half minute', () => {
    const sent = { fix: fix(30), at: T };
    expect(sendAgain(sent, fix(10), T + 2_000)).toBe(false);
    expect(sendAgain(sent, fix(10), T + 6_000)).toBe(true);
    expect(sendAgain(sent, fix(28), T + 6_000)).toBe(false);
    expect(sendAgain(sent, fix(28, 6, 60), T + 6_000)).toBe(true);
    expect(sendAgain(sent, fix(30), T + 30_000)).toBe(true);
  });
});

test('how exact is always said, rounded up, and never "exactly here"', () => {
  expect([1, 7.2, 23, 140].map(about)).toEqual([5, 8, 25, 150]);
  expect(howExact(7.2)).toEqual({ words: 'Within about 8 m', level: 'good', tip: null });
  expect(howExact(30).level).toBe('fair');
  expect(howExact(140).words).toBe('Only a rough spot, within about 150 m');
  expect(howExact(null).level).toBe('rough');
  for (const a of [0, 1, 8, 40, 900, null]) expect(howExact(a).words).not.toMatch(/exactly|precise/i);
});

describe('what the person coming is told', () => {
  const m = (o: any) => ({ id: 'a', me: false, host: true, name: 'Ana', color: '#fff', marker: 'walkhat', status: 'in', statusAt: 0, sharing: true, until: null, access: null, pos: null, ...o }) as any;
  test('the sent spot wins over the moving dot; how old it was when sent counts', () => {
    const s = spotOf(m({ access: { lat: LAT, lon: LON, name: null, note: 'By the fountain', at: T, acc: 9, age: 240, low: true }, pos: { lat: 0, lon: 0, acc: 5, at: T + 5000 } }), T + 10_000)!;
    expect(s).toMatchObject({ p: [LON, LAT], acc: 9, at: T - 240_000, heard: T + 5000, note: 'By the fountain', low: true });
    expect(heard(s, 'Ana', T + 10_000).words).toMatch(/still there\. It last had a good spot at/);
    expect(spotOf(m({}), T)).toBeNull();
    expect(spotOf(m({ sharing: false, pos: { lat: 1, lon: 1, at: T } }), T)).toBeNull();
  });
  test('a phone gone quiet says so, and why it might be', () => {
    const s = { p: [LON, LAT] as [number, number], acc: 9, at: T, heard: T, note: null, low: false };
    expect(heard(s, 'Ana', T + 20_000).quiet).toBe(false);
    expect(heard(s, 'Ana', T + 200_000)).toMatchObject({ quiet: true, words: expect.stringMatching(/^Last heard from Ana’s phone .* No signal, or a flat battery\. This is their last spot\.$/) });
    expect(heard({ ...s, low: true }, 'Ana', T + 200_000).words).toContain('Its battery was low.');
  });
  test('the last 200 m, and where the phones stop being able to help', () => {
    expect([900, 201, 200, 40, 14, 5].map((d) => stage(d, 6, 8))).toEqual(['far', 'far', 'close', 'close', 'here', 'here']);
    expect(stage(55, 20, 45)).toBe('here'); // vague phones: sooner
    expect(stage(100, 200, 500)).toBe('close'); // but never from 100 m
  });
  test('the way: by how you face, or by the compass when that is unknown', () => {
    const a: [number, number] = [LON, LAT], east: [number, number] = [LON + 0.001, LAT];
    expect(whichWay(a, east, 90)).toMatchObject({ words: 'straight ahead' });
    expect(whichWay(a, east, 0).words).toBe('to your right');
    expect(whichWay(a, east, 180).words).toBe('to your left');
    expect(whichWay(a, east, 270).words).toBe('behind you');
    expect(whichWay(a, east, null)).toEqual({ words: 'to the east', turn: null });
    expect([3, 62, 148, 1840].map(howFarTo)).toEqual(['5 m', '60 m', '150 m', '1.8 km']);
  });
});

test('it ends by itself only when both ride off together', () => {
  const at = (s: number, north: number, moving = true) => ({ p: [LON, LAT + north / 111_320] as [number, number], moving, at: T + s * 1000 });
  let g = APART;
  for (let s = 0; s <= 70; s += 10) { g = stepTogether(g, at(s, s * 12), at(s, s * 12 + 20), T + s * 1000); expect(metInCar(g, at(s, s * 12).p, T + s * 1000)).toBe(s >= 60); }
  expect(stepTogether(g, at(80, 0, false), at(80, 5, false), T + 80_000)).toBe(APART); // only standing close: we ask instead
  expect(stepTogether(g, at(80, 0), at(80, 900), T + 80_000)).toBe(APART);
});

test('the text message has the numbers, how exact, how old and the words', () => {
  expect(textFor(fix(7.2), 'Under the shelter', T)).toBe('Come and get me. I’m at -34.92866, 138.59986 (within about 8 m). Under the shelter. Paste those numbers into any map.');
  expect(textFor(fix(7.2), '', T + 10 * 60_000)).toMatch(/within about 8 m at .*\d/);
  expect(smsUrl('a & b', 'android')).toBe('sms:?body=a%20%26%20b');
  expect(smsUrl('a', 'ios')).toBe('sms:&body=a');
});

test('only ours is ours, and the circle has the size it says', () => {
  expect(isCome({ kind: 'meet', pickup: 'host_rides', mutual: false, title: COME })).toBe(true);
  expect(isCome({ kind: 'meet', pickup: 'host_rides', mutual: false, title: null })).toBe(false);
  expect(isCome({ kind: 'meet', pickup: 'host_rides', mutual: true, title: COME })).toBe(false);
  for (const p of circle([LON, LAT], 40, 8)) expect(Math.abs(haversine([LON, LAT], p) - 40)).toBeLessThan(0.5);
});
