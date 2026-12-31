jest.mock('expo-router', () => ({ router: {} }));
import { needsPlaces } from '../../config/feedLook';
import { MAP_BY, underPicture } from '../../core/bigFeed';
import { pictureUp } from '../../core/pinWall';
import { newPin } from '../../core/pins';
import { leads, lookFrom, marked } from '../leads';
import type { PinsState } from '../pins';
import { makeWallScroll } from '../wallScroll';

const home: [number, number] = [138.6, -34.9], none = new Set<string>();

describe('My Pins only keeps the pictures near the screen', () => {
  const H = 800, CARD = 640, at = (i: number) => ({ y: i * CARD, h: CARD }), count = (y: number, laid = true) => Array.from({ length: 24 }, (_, i) => i).filter((i) => pictureUp(i, laid ? at(i) : null, { y, h: laid ? H : 0 }));
  test('the first drawing puts up three, not all twenty-four', () => expect(count(0, false)).toEqual([0, 1, 2]));
  test('a new one further down waits until it is known where it is', () => expect(pictureUp(30, null, { y: 9000, h: H })).toBe(false));
  test('wherever the page is, the ones on it and two screens either side are up, and never more than eight', () => {
    for (let y = 0; y <= CARD * 24 - H; y += 50) {
      const up = count(y);
      for (let i = 0; i < 24; i++) if (at(i).y < y + H * 3 && at(i).y + CARD > y - H * 2) expect(up).toContain(i);
      expect(up.length).toBeLessThanOrEqual(8);
    }
  });
  test('one far behind is put down, and comes back on the way up', () => { expect(count(0)).toContain(0); expect(count(CARD * 12)).not.toContain(0); expect(count(CARD * 2)).toContain(0); });
  test('scrolling tells the pictures', () => {
    const s = makeWallScroll(); let heard = 0; const stop = s.listen(() => { heard++; });
    s.onScroll({ nativeEvent: { contentOffset: { y: 700 }, layoutMeasurement: { height: H } } } as any);
    expect(heard).toBe(1); expect(s.screen).toEqual({ y: 700, h: H }); stop();
  });
});

describe('finding every place’s photos is done once', () => {
  const found = leads(home, none, null), pin = newPin({ kind: 'place', place: found[2].pin.place as any }, 'p1', 1);
  const pins = { ready: true, boards: [{ id: 'b', name: 'Someday' }], pins: [pin], entries: [{ boardId: 'b', pinId: 'p1', addedAt: 1, dayId: null, ord: 0 }], days: [] } as unknown as PinsState;
  const plain = (xs: any[]) => xs.map(({ go, ...x }) => x);
  test('marking gives what looking again would have', () => {
    const liked = new Set([found[0].key]);
    expect(plain(marked(found, liked, pins))).toEqual(plain(leads(home, liked, pins)));
    expect(marked(found, none, pins).filter((x) => x.pinned)).toHaveLength(1);
  });
  test('only the card that changed is a new one', () => {
    const a = marked(found, none, pins);
    expect(a.filter((x, i) => x !== found[i])).toHaveLength(1);
    const b = marked(found, none, { ...pins, pins: [...pins.pins] }); // the pins are read again each time the page is opened
    expect(b.every((x, i) => x === a[i])).toBe(true);
    expect(marked(found, none, null).every((x, i) => x === found[i])).toBe(true);
  });
  test('it looks again only when you have gone a kilometre', () => {
    const near: [number, number] = [138.605, -34.9], far: [number, number] = [138.7, -34.9];
    expect(lookFrom(null, home)).toBe(home); expect(lookFrom(home, near)).toBe(home); expect(lookFrom(home, far)).toBe(far);
    expect(lookFrom(home, null)).toBe(home); expect(lookFrom(null, null)).toBeNull();
  });
});

describe('the road doesn’t find the older look’s places as well', () => {
  const road = { look: 'road' as const, exploring: false, view: 'feed', focused: false, picked: false, scope: 'all', bare: false };
  test('not for the road itself', () => expect(needsPlaces(road)).toBe(false));
  test('but for every page that shows them', () => {
    for (const x of [{ look: 'print' as const }, { exploring: true }, { view: 'mine' }, { focused: true }, { picked: true }, { scope: 'nearby' }, { bare: true }]) expect(needsPlaces({ ...road, ...x })).toBe(true);
  });
});

describe('nobody is credited for a photo that isn’t there', () => {
  const free = { short: 'Sam Example · CC BY 4.0', credit: 'Photo: Sam Example · CC BY 4.0' };
  test('its photographer while it shows', () => { expect(underPicture(free, null)).toEqual({ text: 'Photo: Sam Example', more: true }); expect(underPicture({ short: '', credit: 'Your photo, private to you' }, null)).toEqual({ text: 'Your photo, private to you', more: false }); });
  test('the map when the photo won’t load, or there is none', () => { expect(underPicture(free, MAP_BY)).toEqual({ text: MAP_BY, more: false }); expect(underPicture(null, null)).toEqual({ text: MAP_BY, more: false }); });
  test('a drawing is said to be one', () => expect(underPicture(free, 'A drawing, not a photo')).toEqual({ text: 'A drawing, not a photo', more: false }));
});

test('the speed run names what memory each tab’s first opening left', () => {
  const { execFileSync, spawnSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), tools = path.join(__dirname, '../../../tools/live-test');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'speed-')), put = (n: string, s: string) => fs.writeFileSync(path.join(d, n), s), mem = (n: string, mb: number) => put(`memory-${n}.txt`, `  Native Heap   ${mb * 512}  1\n  TOTAL PSS:   ${mb * 1024}  TOTAL RSS: 1`);
  const tabs = ['journeys', 'feed', 'discover', 'pins', 'profile', 'home'], marks = ['1 open 1', '2 open 2'], log = ['2.5 I [rlt] home-shown {}'];
  ['first', 'again'].forEach((r, i) => tabs.forEach((t, j) => { const at = 10 + i * 10 + j; marks.push(`${at} tab ${r} ${t}`); log.push(`${at}.5 I [rlt] tab-shown {"ms":100}`); }));
  put('marks.txt', [...marks, '40 scroll', '50 scrolled'].join('\n')); put('log.txt', log.join('\n')); put('process.txt', 'same');
  put('frames-feed.txt', 'Total frames rendered: 100\nJanky frames: 1 (1%)\n90th percentile: 20ms');
  mem('early', 700); mem('late', 720); mem('tab-0-before', 400); tabs.forEach((t, i) => mem(`tab-${i + 1}-${t}`, 450 + i * 10));
  const run = () => spawnSync('python3', [path.join(tools, 'speed.py'), d, path.join(tools, 'speed-limits.json')], { encoding: 'utf8' }), r = run();
  expect(r.stdout).toContain('PASS 21-speed');
  const got = JSON.parse(fs.readFileSync(path.join(d, 'speed.json'), 'utf8'));
  expect(Object.keys(got.more.memory_tabs)).toEqual(['before', ...tabs]);
  expect(got.more.memory_tabs.journeys).toEqual({ all: 450, native: 225, more: 50 }); expect(got.more.memory_tabs.pins.more).toBe(10);
  expect(Object.keys(got.measured)).not.toContain('memory_tabs'); // never judged
  // one reading lost: the next tab isn't said to have cost what two did
  fs.rmSync(path.join(d, 'memory-tab-3-discover.txt')); put('memory-tab-5-profile.txt', 'the phone said nothing'); run();
  const less = JSON.parse(fs.readFileSync(path.join(d, 'speed.json'), 'utf8')).more.memory_tabs;
  expect(Object.keys(less)).toEqual(['before', 'journeys', 'feed', 'pins', 'home']); expect(less.feed.more).toBe(10); expect(less.pins).toEqual({ all: 480, native: 240 }); expect(less.home).not.toHaveProperty('more');
  execFileSync('bash', ['-n', path.join(tools, 'speed.sh')]); fs.rmSync(d, { recursive: true });
});

test('everything pinned is in My Pins and nowhere else: the Feed has no short list of its own that could look like a lost pin', () => {
  const read = (f: string) => require('fs').readFileSync(require('path').join(__dirname, '../..', f), 'utf8') as string;
  expect(read('components/FeedParts.tsx')).toMatch(/title="My Pins" chevron=\{false\} onPress=\{onPins\}/);
  expect(read('app/(tabs)/feed.tsx')).toMatch(/onPins=\{\(\) => \{ setChoosing\(false\); router\.dismissTo\('\/boards'\); \}\}/);
  for (const f of ['components/FeedParts.tsx', 'app/(tabs)/feed.tsx', 'components/ExploreGrid.tsx']) expect(read(f)).not.toMatch(/'saved'|Nothing saved yet/);
});
