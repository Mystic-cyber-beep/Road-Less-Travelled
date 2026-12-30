import * as fs from 'fs';
import * as path from 'path';

const root = path.join(__dirname, '../..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('the version for the stores', () => {
  it('leaves out everything unfinished; the test build keeps it', () => {
    const load = (v?: string) => {
      const was = process.env.EXPO_PUBLIC_STORE;
      if (v) process.env.EXPO_PUBLIC_STORE = v; else delete process.env.EXPO_PUBLIC_STORE;
      let m: typeof import('../config/release');
      jest.isolateModules(() => { m = require('../config/release'); });
      if (was === undefined) delete process.env.EXPO_PUBLIC_STORE; else process.env.EXPO_PUBLIC_STORE = was;
      return m!;
    };
    expect(Object.values(load('1').SHOW)).toEqual([false, false, false, false, false, false]);
    expect(Object.values(load().SHOW)).toEqual([true, true, true, true, true, true]);
  });

  it('every screen of an unfinished part is closed off by the router, not only its buttons', () => {
    const layout = read('src/app/_layout.tsx');
    const closed = (guard: string) => [...(layout.match(new RegExp(`<Stack\\.Protected guard=\\{SHOW\\.${guard}\\}>([\\s\\S]*?)</Stack\\.Protected>`)) ?? ['', ''])[1].matchAll(/name="([^"]+)"/g)].map((m) => m[1]);
    const screens = fs.readdirSync(path.join(root, 'src/app'), { recursive: true }).map(String).map((f) => f.replace(/\\/g, '/')).filter((f) => f.endsWith('.tsx')).map((f) => f.replace(/\.tsx$/, ''));
    expect(screens.filter((s) => /(^|\/)live(\/|$)/.test(s)).filter((s) => !closed('live').includes(s))).toEqual([]);
    expect(screens.filter((s) => /^(gems|gem-submit|photo-add|post-|route)/.test(s) || s === 'pins/shared').filter((s) => !closed('community').includes(s))).toEqual([]);
    expect(screens.filter((s) => /^trip\//.test(s)).sort()).toEqual(closed('trips').sort());
    expect(read('src/app/(tabs)/journeys.tsx')).toMatch(/SHOW\.trips \? \(\s*<Pressable (testID="journeys-trips" )?onPress=\{\(\) => router\.push\('\/trip'\)/);
    // playing a day, or one journey, from Journeys: every way in is behind the same switch
    for (const f of ['src/app/(tabs)/journeys.tsx', 'src/app/journey/[id].tsx']) {
      const ways = read(f).split("'/trip/play'");
      expect(ways).toHaveLength(2);
      expect(ways[0].slice(-420)).toContain('SHOW.trips &&');
    }
    // the work report: one quiet way in, from the Work filter in Journeys
    expect(screens.filter((s) => /^work-report/.test(s)).sort()).toEqual(closed('workReport').sort());
    const ways = screens.filter((s) => !s.startsWith('work-report')).flatMap((s) => read(`src/app/${s}.tsx`).split("'/work-report'").slice(0, -1).map((before) => [s, before.slice(-160)]));
    expect(ways).toHaveLength(1);
    expect(ways[0][0]).toBe('(tabs)/journeys');
    expect(ways[0][1]).toContain("SHOW.workReport && filter === 'work'");
    expect(closed('testTools').sort()).toEqual(['brand', 'spotlight-admin', 'test-server']);
    // and each name is a real screen, so a renamed one can't slip out
    for (const s of ['live', 'community', 'testTools', 'workReport'].flatMap(closed)) expect(screens).toContain(s);
  });

  it('no wording calls the catalogue a test, and the Feed is only mentioned where there is one', () => {
    const files = fs.readdirSync(path.join(root, 'src'), { recursive: true }).map(String).filter((f) => f.endsWith('.tsx'));
    const lines = files.flatMap((f) => read(`src/${f}`).split('\n').map((l) => `${f}: ${l.trim()}`)).filter((l) => !/: (\/\/|\*|\/\*|\{\/\*)/.test(l));
    expect(lines.filter((l) => /test catalogue/i.test(l))).toEqual([]);
    expect(lines.filter((l) => /\b(the Feed|feed photo)\b/.test(l) && !/SHOW\.community/.test(l) && !l.startsWith('app/spotlight-admin'))).toEqual([]);
  });

  it('can never put sample trips or boards on a phone', () => {
    expect(read('src/services/sampleData.ts').match(/SAMPLE_DATA !== '1' \|\| STORE\) return;/g)).toHaveLength(2);
    expect(read('src/services/bootstrap.ts')).toMatch(/SAMPLE_DATA === '1' && process\.env\.EXPO_PUBLIC_STORE !== '1'\) require\('\.\/sampleData'\)/);
  });

  it('asks for background location in the words Google requires, before the phone does', () => {
    // said by the one place that asks for it, straight before it does (order tested in permissionsAndPlaces.test.ts)
    expect(read('src/services/tracking.ts')).toMatch(/collects location data to [^"]*even when the app is closed or not in use/);
    // and the first screens never ask for it
    for (const f of ['src/app/onboarding.tsx', 'src/services/firstRun.ts']) expect(read(f)).not.toMatch(/requestTrackingPermissions|requestBackground|requestMotion|POST_NOTIFICATIONS|enableAutoTrack/);
  });

  it('the public pages can’t go out with details missing', () => {
    const owner = JSON.parse(read('docs/legal/owner.json'));
    const missing = Object.values(owner).some((v) => !v);
    for (const d of ['privacy', 'terms', 'support', 'delete-account']) expect(/\[(operator|email|server region|date)\]|Not published yet/.test(read(`site/rlt/${d}/index.html`))).toBe(missing);
    expect(read('.github/workflows/android.yml')).toContain('build-legal.mjs --check');
  });
});
