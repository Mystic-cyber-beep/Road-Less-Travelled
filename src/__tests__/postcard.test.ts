import { STAMP, markDay, onStamp, ringLetters, stampView, wideBox } from '../core/postcard';
import { publicSpot, sharedLine, stampMap, wideSpot } from '../services/stamp';

const osm = { id: 'osm:n1', lonlat: [138.1855, -35.5225] as [number, number] }, home = { id: 'wish:1', lonlat: [138.6012, -34.9301] as [number, number] };

test('a private place never gets a pin, not even among public ones', () => {
  expect(publicSpot(osm)?.at).toEqual([osm.lonlat]);
  expect(publicSpot(home)).toBeNull();
  expect(publicSpot(osm, home)).toBeNull();
  expect(publicSpot()).toBeNull();
});
test('"roughly where" is the same for everywhere in the square, and holds none of the points', () => {
  const a = wideSpot([home.lonlat])!, b = wideSpot([[138.9, -34.6]])!;
  expect(a.show).toBe('nothing');
  expect(a.at).toEqual(b.at);
  expect(a.at).not.toContainEqual(home.lonlat);
  expect(stampView(a.at)).toEqual(stampView(b.at));
  expect(wideBox([[138, -35]])).toEqual([[138, -35], [138.5, -34.5]]); // on a corner: still a whole square
  expect(wideSpot([])).toBeNull();
});
test('a drive is one line of at most 160 points, from its first to its last', () => {
  const way = Array.from({ length: 5000 }, (_, i): [number, number] => [138 + i / 5000, -35 + Math.sin(i / 9) / 40]), s = sharedLine(way)!;
  expect(s.show).toBe('line'); expect(s.at.length).toBeLessThanOrEqual(160);
  expect([s.at[0], s.at[s.at.length - 1]]).toEqual([way[0], way[4999]]);
  expect(sharedLine([[1, 2]])).toBeNull();
});
test('a map card is drawn to its own shape', () => {
  for (const size of [STAMP, { w: 600, h: 400 }, { w: 600, h: 750 }]) {
    const v = stampView([osm.lonlat], size);
    expect(v.h / v.w).toBeCloseTo(size.h / size.w);
    expect(onStamp(v, osm.lonlat, size)).toEqual([size.w / 2, size.h / 2]);
    const up = { ...size, lift: 0.14 };
    expect(onStamp(stampView([osm.lonlat], up), osm.lonlat, up)[1]).toBeCloseTo(size.h * 0.36, 0);
  }
});
test('one place on many cards asks for its map once', async () => {
  const real = global.fetch, ask = jest.fn(async () => { throw new Error('offline'); });
  global.fetch = ask as never;
  try {
    expect(await Promise.all([stampMap([[10, 50]]), stampMap([[10, 50]]), stampMap([[10, 50]])])).toEqual([null, null, null]);
    const urls = ask.mock.calls.map((c: any[]) => c[0]); expect(urls.length).toBeGreaterThan(0); expect(new Set(urls).size).toBe(urls.length); // each square of it once
  } finally { global.fetch = real; }
});
test('what a stamp sends: whole map squares of about 30 km or more from the map\u2019s own server, never a point', async () => {
  const real = global.fetch, asked: string[] = [], given: unknown[] = [];
  global.fetch = (async (url: string, init: object) => {
    asked.push(url); given.push(...Object.keys(init ?? {}));
    return { ok: true, json: async () => ({ tiles: ['https://tiles.openfreemap.org/planet/v1/{z}/{x}/{y}.pbf'] }), arrayBuffer: async () => new ArrayBuffer(0) };
  }) as never;
  try {
    const squares = async (s: { at: [number, number][] }) => { asked.length = 0; await stampMap(s.at); return asked.filter((u) => /pbf$/.test(u)).sort(); };
    const one = await squares(publicSpot(osm)!), drive = await squares(sharedLine([[138.5123, -35.0123], [138.6456, -34.9345]])!), rough = await squares(wideSpot([home.lonlat])!);
    for (const u of [...one, ...drive, ...rough]) {
      const m = /^https:\/\/tiles\.openfreemap\.org\/planet\/20261227_080001_pt\/(\d+)\/(\d+)\/(\d+)\.pbf$/.exec(u);
      expect(m).not.toBeNull(); expect(Number(m![1])).toBeLessThanOrEqual(10);
    }
    expect([one.length, drive.length, rough.length].every((n) => n > 0)).toBe(true);
    expect([...new Set(given)]).toEqual(['signal']); // no name, account or anything else goes with it
  } finally { global.fetch = real; }
});
test('the postmark: the day in plain words, the town round the top when it can be set', () => {
  expect(markDay(new Date(2026, 11, 12), 'en-AU')).toEqual(['Sat', '12 Dec', '2026']);
  expect(markDay(new Date(2026, 11, 12), 'en-AU', true)).toEqual(['', 'Dec', '2026']); // no day given away
  const r = ringLetters('Normanville', 72, 24)!;
  expect(r.map((l) => l.ch).join('')).toBe('Normanville');
  expect(r[0].x).toBeLessThan(0); expect(r[0].turn).toBeCloseTo(-r[r.length - 1].turn, -1);
  expect(r.every((l) => Math.abs(Math.hypot(l.x, l.y) - 72) < 0.05)).toBe(true);
  expect(ringLetters('Llanfairpwllgwyngyllgogerychwyrndrobwll', 72, 24)).toBeNull();
  expect(ringLetters('القاهرة', 72, 24)).toBeNull();
  expect(ringLetters(' ', 72, 24)).toBeNull();
});
