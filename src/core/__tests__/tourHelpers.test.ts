import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** The picture tour's own helpers (tools/widget-host/run-preview.sh), run against a stand-in phone: what isn't there, a planner's error and a crash must all be told. */
const HERE = path.join(__dirname, '../../../tools/widget-host'), TOUR = fs.readFileSync(path.join(HERE, 'run-preview.sh'), 'utf8');
const part = (from: string, to: string) => { const a = TOUR.indexOf(from), b = TOUR.indexOf(to, a); if (a < 0 || b < 0) throw new Error(`not in the tour any more: ${a < 0 ? from : to}`); return TOUR.slice(a, b); };
const HELPERS = part('# how many so far', '# the emulator image starts'), TABS = part('tab_ms() {', '# Discover may be at its front'), ZOOMED = part('  tab_ms "#tab-discover" "Search any place in the world|Everything near you" "zoomed out: "', '\nfi');
// a phone made of files: what is in front, what is on the page, and its log. adb logcat -e filters whole messages, as Android does
const ADB = `#!/usr/bin/env bash
case "$*" in
  "shell dumpsys window") echo "  mCurrentFocus=$(cat $PHONE/front)";;
  "pull /sdcard/ui.xml "*) cp $PHONE/page.xml "$3";;
  "exec-out screencap -p") echo picture;;
  "logcat -d -e "*) grep -E -- "$4" $PHONE/log; true;;
  "logcat -c") : > $PHONE/log;;
  "shell am start"*) [ -e $PHONE/broken ] || echo "Window{1 u0 app.roadlesstravelled/app.roadlesstravelled.MainActivity}" > $PHONE/front;;
esac
`;
const APP = 'Window{1 u0 app.roadlesstravelled/app.roadlesstravelled.MainActivity}', DESK = 'Window{2 u0 com.google.android.apps.nexuslauncher/com.google.android.apps.nexuslauncher.NexusLauncherActivity}';
const AT = '12-31 10:00:00.000  500  500 E ', fell = (app: string, s = 0) => `${AT.replace('00.000', `0${s}.000`)}AndroidRuntime: FATAL EXCEPTION: main\n${AT.replace('00.000', `0${s}.000`)}AndroidRuntime: Process: ${app}, PID: 500\n`, stuck = (app: string) => `${AT}ActivityManager: ANR in ${app} (${app}/.MainActivity)\n`;
function tour(script: string, phone: { front?: string; page?: string[]; log?: string; broken?: boolean } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tour-')), put = (f: string, s: string) => fs.writeFileSync(path.join(dir, f), s);
  put('front', phone.front ?? APP); put('log', phone.log ?? ''); if (phone.broken) put('broken', '');
  put('page.xml', `<hierarchy>${(phone.page ?? []).map((x, i) => `<node ${x.startsWith('#') ? `resource-id="${x.slice(1)}"` : `text="${x}"`} bounds="[0,${i * 100}][100,${i * 100 + 90}]"/>`).join('')}</hierarchy>`);
  put('adb', ADB); fs.chmodSync(path.join(dir, 'adb'), 0o755); put('clock', '0');
  // its own place for the last look, and a clock that runs a second at each look at it
  put('run.sh', `set -u\nOUT=${dir}/out; mkdir -p $OUT; DIR=${HERE}\n${`${HELPERS}\n${TABS}`.replaceAll('/tmp/', `${dir}/`)}\nsleep() { :; }; date() { local n=$(( $(cat ${dir}/clock) + 1000000000 )); echo $n | tee ${dir}/clock; }\n${script}\n`);
  const r = spawnSync('bash', [path.join(dir, 'run.sh')], { env: { ...process.env, PHONE: dir, PATH: `${dir}:${process.env.PATH}` }, encoding: 'utf8' }), out = (f: string) => { try { return fs.readFileSync(path.join(dir, 'out', f), 'utf8'); } catch { return null; } };
  const all = { code: r.status, said: r.stdout, missed: (out('missed/index.txt') ?? '').split('\n').filter(Boolean), pictures: fs.existsSync(`${dir}/out/missed`) ? fs.readdirSync(`${dir}/out/missed`).filter((f) => f.endsWith('.png')) : [], startup: out('startup-check.txt'), crashes: out('crashes.txt') };
  fs.rmSync(dir, { recursive: true }); return all;
}

test('every script of the tour can be read by bash', () => { for (const f of fs.readdirSync(HERE).filter((x) => x.endsWith('.sh'))) execFileSync('bash', ['-n', path.join(HERE, f)]); });

test('a miss inside the "how quickly" part is counted, with a picture of its own, and its warning is one GitHub sees', () => {
  const r = tour(`tap "^Before$"\n${ZOOMED}\ntap "^After$"; exit 0`, { page: ['#tab-home'] });
  expect(r.missed.map((x) => x.split(' (')[0])).toEqual(['01: ^Before$', '02: #tab-discover', '03: Open my map|What the map shows, 15 s after pressing #tab-home', '04: ^After$']);
  expect(r.pictures).toEqual(['01.png', '02.png', '03.png', '04.png']); expect(r.said).toContain('::warning::the tour missed 4 steps');
  expect(r.startup!.trim().split('\n')).toEqual(['#tab-discover', '#tab-home'].map((x) => `::warning::zoomed out: ${x} did not answer within 15 s after start-up`)); expect(r.said).toMatch(/^::warning::zoomed out: #tab-home/m); expect(r.code).toBe(0);
  const ok = tour(ZOOMED, { page: ['#tab-home', '#tab-discover', 'Search any place in the world', 'Open my map'] }); expect(ok.missed).toEqual([]); expect(ok.startup).toMatch(/^zoomed out: #tab-discover answered in \d+ ms\nzoomed out: #tab-home answered in \d+ ms\n$/); expect(ok.said).not.toContain('::');
});

test('the planner saying it has no start is a miss, and a real answer isn’t', () => {
  const bad = tour('plan_it 1 && echo CARRIED ON', { page: ['#plan-go', 'Location is off. Choose a start above, or open the area'] }); expect(bad.missed).toHaveLength(1); expect(bad.missed[0]).toContain('no start'); expect(bad.said).not.toContain('CARRIED ON');
  const good = tour('plan_it 1 && echo CARRIED ON', { page: ['#plan-go', 'Outings worth the trip'] }); expect(good.missed).toEqual([]); expect(good.said).toContain('CARRIED ON');
});

test('a picture of anything but the app is a miss, unless it is meant to be', () => {
  for (const front of [DESK, 'Window{3 u0 app.roadlesstravelled.widgethost/app.roadlesstravelled.widgethost.MainActivity}', 'Window{4 u0 Application Error: app.roadlesstravelled}', 'null']) {
    const r = tour('open_link life 5 && appshot 12-life 3 && echo CARRIED ON', { front, broken: true }); expect(r.missed).toHaveLength(1); expect(r.missed[0]).toContain(`the app in front, for 12-life (instead: ${front})`); expect(r.said).not.toContain('CARRIED ON');
  }
  expect(tour('appshot a 1 && appshot b 1 away && echo CARRIED ON').said).toContain('CARRIED ON'); expect(tour('appshot 8-after-back 1 away', { front: DESK }).missed).toEqual([]);
  expect(tour('appshot a', { front: 'null' }).missed).toHaveLength(1); expect(tour(`sleep() { echo '${APP}' > $PHONE/front; }; echo null > $PHONE/front; appshot a`).missed).toEqual([]); // only between two pages
});

test('a crash fails the tour however it ends, once each, even when the log was emptied; other apps don’t count', () => {
  const me = 'app.roadlesstravelled', r = tour('appshot a; adb logcat -c; tell; echo LONG PART; exit 0', { log: fell(me) + fell(me, 5) + stuck(me) + fell(`${me}.widgethost`) + stuck('com.google.android.gms') });
  expect(r.code).toBe(1); expect(r.said).toContain('::error::the app crashed 2 times'); expect(r.said).toContain('::warning::the app stopped answering 1 times'); expect(r.said.match(/::error::/g)).toHaveLength(1); expect(r.said.match(/the app crashed 2 times and/g)).toHaveLength(2); expect(r.crashes).not.toMatch(/widgethost|gms/);
  expect(tour('exit 0', { log: `${AT}F DEBUG   : pid: 5, tid: 6, name: mqt_js  >>> ${me} <<<\n` }).code).toBe(1); // a fault in built-in code has no FATAL EXCEPTION
  expect(tour('cat x > $OUT/none', { log: fell(`${me}.widgethost`) + stuck(`${me}.widgethost`) }).said).toContain('the app crashed 0 times and stopped answering 0 times');
  expect([tour('exit 0', { log: stuck(me) }).code, tour('exit 0').code, tour('exit 3', { log: fell(me) }).code, tour('exit 3').code]).toEqual([0, 0, 3, 3]);
});

test('the misses are listed again at the very end, with those of the last part, and warned about only when there are more', () => {
  const r = tour('tap "^One$"; tell; echo LONG PART; tap "^Two$"'), last = r.said.split('LONG PART')[1]; expect(last).toMatch(/2 steps missed:\n01: \^One\$.*\n02: \^Two\$/); expect(last).toContain('::warning::the tour missed 2 steps');
  expect(tour('tap "^One$"; tell').said.match(/::warning::/g)).toHaveLength(1);
  expect(TOUR.indexOf('\ntell #')).toBeGreaterThan(0); expect(TOUR.indexOf('\ntell #')).toBeLessThan(TOUR.indexOf('. "$DIR/auto-drive.sh"'));
});

test('a post still on the feed after it was reported is a miss, from where it was or as far down as it was looked for; so is a page that can’t be read, or isn’t the feed', () => {
  const xml = (...x: string[]) => `<hierarchy>${x.map((n) => (n.startsWith('#') ? `<node resource-id="${n.slice(1)}" bounds="[0,0][1000,2000]"/>` : `<node text="${n}" bounds="[0,0][100,90]"/>`)).join('')}</hierarchy>`;
  // what the feed shows from its top, and after so many swipes
  const gone = (top: string, page: string[], later = '', swipes = 0) => tour(`feed() { echo '${top}' > $PHONE/page.xml; }; swipe_up() { N=$(( \${N:-0} + 1 )); [ $N = ${swipes} ] && echo '${later}' > $PHONE/page.xml; return 0; }; gone_from_feed "^More about X$" && echo GONE`, { page });
  const ok = gone(xml('#feed-list'), ['#feed-list']); expect(ok.missed).toEqual([]); expect(ok.said).toContain('GONE\n');
  for (const [why, r] of [['to be gone', gone(xml('#feed-list'), ['#feed-list', 'More about X'])], ['to be gone', gone(xml('#feed-list', 'More about X'), ['#feed-list'])], ['to be gone', gone(xml('#feed-list'), ['#feed-list'], xml('#feed-list', 'More about X'), 22)],
    ['the feed', gone(xml('#feed-list'), ['#tab-home'])], ['the feed', gone(xml('#feed-list'), ['#feed-list'], 'not a page', 3)], ['the feed', gone('', ['#feed-list'])]] as const) {
    expect(r.missed).toHaveLength(1); expect(r.missed[0]).toContain(why); expect(r.said).not.toContain('GONE\n');
  }
});

test('one under the tab bar is scrolled to before it is pressed', () => {
  const low = [...Array.from({ length: 20 }, (_, i) => `Row ${i}`), 'More about X'];
  expect(tour('bring "^More about X$" && echo THERE', { page: low }).missed).toHaveLength(1); expect(tour('bring "^More about X$" && echo THERE', { page: low.slice(-1) }).said).toContain('THERE');
});
