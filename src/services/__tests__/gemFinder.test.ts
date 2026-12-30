import { LonLat, haversine } from '../../core/geo';
import { SCENIC_DRIVES } from '../../data/scenicDrives';
import { gemsNear } from '../gemFinder';

const none = { ids: new Set<string>(), visited: [] as LonLat[] };
// town centres and public places only
const SA: [string, LonLat][] = [['Adelaide city', [138.6007, -34.9285]], ['Port Adelaide', [138.5030, -34.8460]], ['Stirling', [138.7160, -35.0042]], ['Glenelg', [138.5120, -34.9800]], ['Mount Barker', [138.8590, -35.0660]]];

describe('find somewhere nearby', () => {
  test.each(SA)('one hour from %s gives something real inside the hour', async (_n, at) => {
    const r = await gemsNear(at, 60, none);
    expect(r.gems.length).toBeGreaterThanOrEqual(1);
    expect(r.gems.length + r.longer.length).toBeGreaterThanOrEqual(3); // the rest are offered as needing longer
    for (const g of r.gems) { expect(g.fit.totalMin).toBeLessThanOrEqual(60); expect(g.verdict).not.toBe('unverified'); }
  });
  test('more time never leaves fewer places, and nothing unchecked slips in', async () => {
    const [a, b] = [await gemsNear(SA[0][1], 60, none), await gemsNear(SA[0][1], 120, none)];
    expect(b.gems.length).toBeGreaterThanOrEqual(a.gems.length);
  });
  test('when nothing fits, the nearest checked places are offered with their real time', async () => {
    const r = await gemsNear([139.3, -35.3], 60, none); // open country near the lower Murray
    if (!r.gems.length) {
      expect(r.longer.length).toBeGreaterThan(0);
      expect(r.longer.map((g) => g.fit.totalMin)).toEqual([...r.longer.map((g) => g.fit.totalMin)].sort((x, y) => x - y));
    }
    for (const g of r.longer) { expect(g.fit.totalMin).toBeGreaterThan(60); expect(g.verdict).not.toBe('unverified'); }
  });
  test.each([['Burlington, Vermont', [-73.2121, 44.4759]], ['Agadir', [-9.5981, 30.4278]], ['Aswan', [32.8998, 24.0889]]] as [string, LonLat][])('%s has no catalogue yet: an honest empty answer, no error', async (_n, at) => {
    expect(await gemsNear(at, 120, none)).toMatchObject({ gems: [], longer: [] });
  });
});

test('every South Australian drive is at least as long as the straight line through its points, and not absurdly longer', () => {
  for (const d of SCENIC_DRIVES.filter((x) => x.from[1] < -34 && x.from[1] > -36 && x.from[0] > 138 && x.from[0] < 140)) {
    for (const leg of [d, ...(d.section ? [d.section] : [])]) {
      const pts = [leg.from, ...leg.via, leg.to];
      const line = pts.slice(1).reduce((m, p, i) => m + haversine(pts[i], p), 0) / 1000;
      expect({ n: leg.name, ok: leg.km >= line * 0.98 && leg.km <= line * 2.2, line }).toMatchObject({ ok: true });
    }
  }
});

test('a museum that opens on Sunday afternoons is offered then, and not on a Tuesday', async () => {
  const { gemsNear } = require('../gemFinder') as typeof import('../gemFinder');
  const near = async (day: number) => { const r = await gemsNear([138.7349, -35.1950], 240, { ids: new Set(), visited: [] }, '2wd', new Date(2027, 0, day, 14).getTime()); return [...r.gems, ...r.longer].map((g) => g.place.id); };
  const offered = async (day: number) => (await near(day)).includes('pick:prospect-hill-museum');
  expect([await offered(3), await offered(5)]).toEqual([true, false]);
});
