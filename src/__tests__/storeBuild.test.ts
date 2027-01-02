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
    // the new look goes to the shops: the glowing Home and maps, a trip's own postcard, and a day as one picture. Nothing else does yet
    expect(Object.entries(load('1').SHOW).filter(([, on]) => on).map(([k]) => k).sort()).toEqual(['postcards', 'posterMaps', 'today']);
    expect(Object.keys(load('1').SHOW)).toHaveLength(13);
    expect(Object.values(load().SHOW)).toEqual(Array(13).fill(true));
    // the family's private iPhone version: four named parts go in, and nothing else can, even when it is asked for
    process.env.EXPO_PUBLIC_PUT_IN = 'posterMaps today trips postcards community live testTools come workReport films planned';
    const family = load('1').SHOW;
    delete process.env.EXPO_PUBLIC_PUT_IN;
    expect(Object.entries(family).filter(([, on]) => on).map(([part]) => part).sort()).toEqual(['postcards', 'posterMaps', 'today', 'trips']);
    // and only when somebody ticks it: no version for a shop names it
    expect(read('.github/workflows/android.yml')).not.toContain('PUT_IN');
    // saving online: only by a ticked box in a run started by hand, on a page of its own, never to the family site (docs/BACKUP_SWITCH_ON.md)
    expect(read('.github/workflows/android.yml').match(/KEEP_ONLINE: [^\n]*/g)).toEqual(["KEEP_ONLINE: ${{ inputs.keep_online && inputs.app_commit && '1' || '' }}"]);
    expect(read('.github/workflows/android.yml')).toContain("if: github.ref_name == 'main' && !inputs.keep_online\n");
    expect(read('.github/workflows/ios.yml').match(/KEEP_ONLINE: [^\n]*/g)).toEqual(["KEEP_ONLINE: ${{ inputs.keep_online && '1' || '' }}"]);
    expect(read('.github/workflows/ios.yml').match(/PUT_IN[^\n]*/g)).toEqual(["PUT_IN: ${{ inputs.family_look && 'posterMaps today trips postcards' || '' }}"]);
    // the made-up trip stays with the test tools
    expect(read('src/app/trip/index.tsx')).toMatch(/SHOW\.testTools \? <BigRow [^>]*DEMO_NAME/);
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
    expect(files.filter((f) => play(f).length).sort()).toEqual(['src/app/(tabs)/index.tsx', 'src/app/journey/[id].tsx', 'src/components/JourneyDays.tsx', 'src/components/TodayPage.tsx', 'src/components/TripWatchTab.tsx']);
    // the last is a part of the Trip page, which the router closes, and of nothing else
    expect(files.filter((f) => read(f).includes('/TripWatchTab'))).toEqual([]); expect(read('src/app/trip/[id].tsx')).toContain('/TripWatchTab');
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
    // and with no Feed, all a postcard can do is be sent by its owner: posting, and what goes with it, is behind that switch
    const maker = read('src/components/PostcardMaker.tsx');
    expect(maker).toContain('canPost = SHOW.community && photos.length > 0');
    for (const l of maker.split('\n').filter((x) => /setStep\('post'\)/.test(x) && !/const back = /.test(x))) expect(l).toMatch(/canPost/);
    expect(screens.filter((s) => /<PostcardMaker[^>]* feed/.test(read(`src/app/${s}.tsx`))).filter((s) => !closed('community').includes(s))).toEqual([]);
    expect(read('src/components/PlacePicture.tsx')).toMatch(/if \(!SHOW\.community \|\|/);
    // the work report: on Profile, for somebody who uses the app for work; and under More in Journeys until that page is done (docs/PAGE_PLAN.md)
    expect(screens.filter((s) => /^work-report/.test(s)).sort()).toEqual(closed('workReport').sort());
    const ways = screens.filter((s) => !s.startsWith('work-report')).flatMap((s) => read(`src/app/${s}.tsx`).split("'/work-report'").slice(0, -1).map((before) => [s, before.slice(-200)]));
    expect(ways.map((x) => x[0]).filter((x) => x !== '(tabs)/journeys')).toEqual(['(tabs)/profile']);
    for (const x of ways) expect(x[1]).toContain('{SHOW.workReport ?');
    expect(closed('testTools').sort()).toEqual(['brand', 'social-admin', 'spotlight-admin']);
    expect(layout).toMatch(/guard=\{SHOW\.testTools \|\| PRACTICE_TRIAL\}>\s*<Stack\.Screen name="test-server" \/>\s*<\/Stack\.Protected>/); // and the practice phones' own (src/__tests__/liveTrialRun.test.ts)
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

  it('the shop words fit their limits, and make no claim the shops refuse', () => {
    const google = read('docs/store/GOOGLE_PLAY_LISTING.md'), apple = read('docs/store/APP_STORE_LISTING.md');
    const under = (md: string, heading: string) => { const m = new RegExp(`^## ${heading}[^\\n]*\\n\`([^\`]+)\``, 'm').exec(md); if (!m) throw new Error(`no ${heading}`); return m[1]; };
    const full = /<!-- full:start -->\n([\s\S]*?)\n<!-- full:end -->/.exec(google)![1];
    expect(under(google, 'App name').length).toBeLessThanOrEqual(30);
    expect(under(google, 'Short description').length).toBeLessThanOrEqual(80);
    expect(under(google, 'Release notes').length).toBeLessThanOrEqual(500);
    expect(full.length).toBeLessThanOrEqual(4000);
    expect(under(apple, 'Name').length).toBeLessThanOrEqual(30);
    expect(under(apple, 'Subtitle').length).toBeLessThanOrEqual(30);
    expect(under(apple, 'Promotional text').length).toBeLessThanOrEqual(170);
    expect(Buffer.byteLength(under(apple, 'Keywords'))).toBeLessThanOrEqual(100);
    const captions = JSON.parse(read('tools/store/shots.json')).flatMap((x: { caption: string[] }) => x.caption).join(' ');
    // nor a word about what the shop version leaves out, or another company's app
    for (const w of [full, under(google, 'Short description'), under(apple, 'Promotional text'), captions]) expect(w).not.toMatch(/#1|\bbest (app|map)\b|\bA?\$\d|Wanderer|\bthe Feed\b|live sharing|Google|Waze|Instagram|TikTok/i);
  });

  it('every shop picture is one the picture run takes', () => {
    const flow = read('tools/live-test/flows/pictures/20-pictures.yaml'), shots = JSON.parse(read('tools/store/shots.json')) as { shot: string }[];
    for (const { shot } of shots) expect(flow).toMatch(new RegExp(`(SHOT: |takeScreenshot: )${shot}\\b(?!-)`));
    expect(shots.length).toBeLessThanOrEqual(8); // Google's most
    expect(new Set(shots.map((x) => x.shot)).size).toBe(shots.length);
  });

  it('the public pages can’t go out with details missing', () => {
    const owner = JSON.parse(read('docs/legal/owner.json'));
    const missing = Object.values(owner).some((v) => !v);
    for (const d of ['privacy', 'terms', 'support', 'delete-account']) expect(/\[(operator|email|server region|date)\]|Not published yet/.test(read(`site/rlt/${d}/index.html`))).toBe(missing);
    expect(read('.github/workflows/android.yml')).toContain('build-legal.mjs --check');
  });
});
