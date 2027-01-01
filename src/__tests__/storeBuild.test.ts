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
    expect(Object.values(load('1').SHOW)).toEqual(Array(13).fill(false));
    expect(Object.values(load().SHOW)).toEqual(Array(13).fill(true));
    // the family's private iPhone version: four named parts go in, and nothing else can, even when it is asked for
    process.env.EXPO_PUBLIC_PUT_IN = 'posterMaps today trips postcards community live testTools come workReport films planned';
    const family = load('1').SHOW;
    delete process.env.EXPO_PUBLIC_PUT_IN;
    expect(Object.entries(family).filter(([, on]) => on).map(([part]) => part).sort()).toEqual(['postcards', 'posterMaps', 'today', 'trips']);
    // and only when somebody ticks it: no version for a shop names it
    expect(read('.github/workflows/android.yml')).not.toContain('PUT_IN');
    expect(read('.github/workflows/ios.yml').match(/PUT_IN[^\n]*/g)).toEqual(["PUT_IN: ${{ inputs.family_look && 'posterMaps today trips postcards' || '' }}"]);
    // the made-up trip stays with the test tools
    expect(read('src/app/trip/index.tsx')).toMatch(/SHOW\.testTools \? row\('demo'/);
  });

  it('every screen of an unfinished part is closed off by the router, not only its buttons', () => {
    const layout = read('src/app/_layout.tsx');
    const closed = (guard: string) => [...(layout.match(new RegExp(`<Stack\\.Protected guard=\\{SHOW\\.${guard}\\}>([\\s\\S]*?)</Stack\\.Protected>`)) ?? ['', ''])[1].matchAll(/name="([^"]+)"/g)].map((m) => m[1]);
    const screens = fs.readdirSync(path.join(root, 'src/app'), { recursive: true }).map(String).map((f) => f.replace(/\\/g, '/')).filter((f) => f.endsWith('.tsx')).map((f) => f.replace(/\.tsx$/, ''));
    expect(screens.filter((s) => /(^|\/)live(\/|$)/.test(s)).filter((s) => !closed('live').includes(s))).toEqual([]);
    expect(screens.filter((s) => /^(gems|gem-submit|photo-add|post-|route)/.test(s) || s === 'pins/shared').filter((s) => !closed('community').includes(s))).toEqual([]);
    expect(screens.filter((s) => /^(cool-drive|share-drive)/.test(s)).sort()).toEqual(closed('drives').sort());
    expect(screens.filter((s) => /^trip\//.test(s)).sort()).toEqual(closed('trips').sort());
    expect(read('src/app/(tabs)/journeys.tsx')).toMatch(/SHOW\.trips \? <Button testID="journeys-trips"[^\n]*go\('\/trip'\)/);
    // playing a day, or one journey: every way in, anywhere in the app, is behind the same switch
    const play = (f: string) => read(f).split("'/trip/play'").slice(0, -1).map((before) => before.slice(-420));
    const files = ['src/app', 'src/components', 'src/services'].flatMap((d) => fs.readdirSync(path.join(root, d), { recursive: true }).map((f) => `${d}/${String(f).replace(/\\/g, '/')}`)).filter((f) => /\.tsx?$/.test(f) && !/__tests__|^src\/app\/trip\//.test(f));
    expect(files.filter((f) => play(f).length).sort()).toEqual(['src/app/(tabs)/index.tsx', 'src/app/journey/[id].tsx', 'src/components/JourneyDays.tsx', 'src/components/TodayPage.tsx']);
    expect(read('src/components/TodayPage.tsx')).toContain('playable = SHOW.trips && isDay'); expect(play('src/components/TodayPage.tsx')).toHaveLength(1);
    for (const before of play('src/components/TodayPage.tsx')) expect(before).toContain('playable ?');
    for (const f of ['src/app/(tabs)/index.tsx', 'src/app/journey/[id].tsx']) for (const before of play(f)) expect(before).toContain('SHOW.trips &&');
    const today = read('src/components/TodayPage.tsx');
    expect(today).toContain('playable = SHOW.trips && ');
    expect(play('src/components/TodayPage.tsx').every((before) => before.includes('{playable ? ('))).toBe(true);
    const days = read('src/components/JourneyDays.tsx');
    expect(days).toContain('play = SHOW.trips && f.done');
    expect(days.split('\n').filter((l) => /playDay\(/.test(l)).every((l) => l.includes('{play ?'))).toBe(true);
    // a trip's postcard: closed off, and no way in without the switch
    expect(closed('postcards')).toEqual(['postcard']);
    for (const f of files.filter((x) => read(x).includes("'/postcard'"))) expect(read(f)).toMatch(/SHOW\.postcards && [^\n]*'\/postcard'/);
    // the work report: on Profile, for somebody who uses the app for work; and under More in Journeys until that page is done (docs/PAGE_PLAN.md)
    expect(screens.filter((s) => /^work-report/.test(s)).sort()).toEqual(closed('workReport').sort());
    const ways = screens.filter((s) => !s.startsWith('work-report')).flatMap((s) => read(`src/app/${s}.tsx`).split("'/work-report'").slice(0, -1).map((before) => [s, before.slice(-200)]));
    expect(ways.map((x) => x[0]).filter((x) => x !== '(tabs)/journeys')).toEqual(['(tabs)/profile']);
    for (const x of ways) expect(x[1]).toContain('{SHOW.workReport ?');
    expect(closed('testTools').sort()).toEqual(['brand', 'social-admin', 'spotlight-admin', 'test-server']);
    // and each name is a real screen, so a renamed one can't slip out
    for (const s of ['live', 'community', 'testTools', 'workReport', 'postcards'].flatMap(closed)) expect(screens).toContain(s);
  });

  it('no wording calls the catalogue a test, and the Feed is only mentioned where there is one', () => {
    const files = fs.readdirSync(path.join(root, 'src'), { recursive: true }).map(String).filter((f) => f.endsWith('.tsx'));
    const lines = files.flatMap((f) => read(`src/${f}`).split('\n').map((l) => `${f}: ${l.trim()}`)).filter((l) => !/: (\/\/|\*|\/\*|\{\/\*)/.test(l));
    expect(lines.filter((l) => /test catalogue/i.test(l))).toEqual([]);
    expect(lines.filter((l) => /\b(the Feed|feed photo)\b/.test(l) && !/SHOW\.community/.test(l) && !/^(app\/(spotlight|social)-admin|core\/socialShare)/.test(l))).toEqual([]);
  });

  it('can never put sample trips or boards on a phone', () => {
    expect(read('src/services/sampleData.ts').match(/SAMPLE_DATA !== '1' \|\| STORE\) return;/g)).toHaveLength(3);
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
