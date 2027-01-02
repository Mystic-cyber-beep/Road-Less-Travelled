import { readFileSync } from 'fs';
import { join } from 'path';

const read = (f: string) => readFileSync(join(__dirname, '../..', f), 'utf8');
const pages = read('app/settings/[page].tsx'), profile = read('app/(tabs)/profile.tsx');
const body = (name: string) => { const at = pages.indexOf(`\nfunction ${name}(`); expect(at).toBeGreaterThan(0); return pages.slice(at, pages.indexOf('\n}\n', at)); };

/** Everything Profile has ever held, and the page it is on now. Moving one is fine: move it here too. */
const HOME: Record<string, Record<string, string>> = {
  Look: {
    'your figure': 'setLook(', 'skin, hair, vehicle and trail': "'/map-look'", 'your picture': "'/picture'", 'your name': 'saveMe({ name', 'road colour': 'saveMe({ color', 'app colours': '<Colours ', 'light or dark': '<LightDark', 'the new look, offered once': '<NewLookOffer', 'maps and distances': "page: 'map'",
  },
  Recording: {
    'automatic recording': "'/auto-recording'", 'reliable recording': "'/tracking-help'", 'home screen widgets': 'and home screen widgets', 'trip purposes': "'/purposes'", 'count steps': 'enableSteps(', 'your circle': "'/circle'", 'first times': 'setFirsts(', 'work, on or off': '<WorkChoice',
  },
  Family: { family: "'/family'", 'share my roads with family': 'shareHistory' },
  Maps: {
    'map look': '<MapChips', 'day or night map': '<DayNight', 'kilometres or miles': 'units: u', 'which maps app': 'setNavApp(', 'voice for directions': '<VoiceRow', 'dirt roads': 'allowUnsealed: v', '4WD tracks': 'allow4wd: v',
    'detour': 'maxDetour: d', 'offline maps': "'/offline'", 'reported places': "'/place-reports'",
  },
  Privacy: { 'account and backup': "'/account'", 'privacy and your data': "'/privacy'", help: "page: 'help'", 'what you can eat': "page: 'food'" },
  Food: { 'what you can eat': '<NeedsPicker' },
  Help: { support: 'LEGAL.support', 'problem report': "'/tracking-help'", version: 'appBuildLabel()', 'map credit': 'OpenStreetMap contributors' },
};
test.each(Object.entries(HOME).flatMap(([page, all]) => Object.entries(all).map(([what, how]) => [what, page, how])))('%s is on the page %s', (_what, page, how) => expect(body(page)).toContain(how));

test('Profile has exactly the four rows of the page plan, and the other three pages are one row further in', () => {
  const keys = [...pages.slice(pages.indexOf('const PAGES'), pages.indexOf('as const satisfies')).matchAll(/^  (\w+): \['([^']+)'/gm)].map((m) => [m[1], m[2]]);
  const rows = [...profile.matchAll(/^  \['(\w+)', '[\w-]+', '([^']+)'\]/gm)].map((m) => [m[1], m[2]]);
  expect(rows).toEqual([['look', 'How it looks'], ['family', 'Family'], ['recording', 'Recording'], ['privacy', 'Account and privacy']]);
  for (const r of rows) expect(keys).toContainEqual(r); // a page is called what its row is
  expect(keys.map((k) => k[0]).filter((k) => !rows.some((r) => r[0] === k)).sort()).toEqual(['food', 'help', 'map']);
  expect(body('Look')).toContain("page: 'map'"); expect(body('Privacy')).toContain("page: 'help'");
});
test('Work is on Profile only for somebody who switched it on', () => { expect(profile).toMatch(/SHOW\.workReport \? work && <Way id="work"/); expect(profile).toContain('usesWork(s.purposePrefs)'); });
test('the Passport and Wanderer each have one clear way in', () => {
  expect(read('app/(tabs)/journeys.tsx').match(/'\/stats'/g)).toHaveLength(1);
  expect(read('app/(tabs)/discoveries.tsx').match(/'\/wanderer'/g)).toHaveLength(1);
});

test('Home is the photo and one button; what used to be under it has one way in on the page it belongs to', () => {
  const home = read('components/home/Home.tsx');
  expect(home.match(/<Button /g)).toHaveLength(1); expect(home).toContain('title="Open my map"'); expect(home).not.toMatch(/router|My people|Plan a trip|How long/);
  expect(profile.match(/'\/live'/g)).toHaveLength(1); expect(profile).toMatch(/\{SHOW\.live \? <Way id="people"[^\n]*title="My people"/);
  expect(read('app/(tabs)/discoveries.tsx')).toMatch(/title="How long have you got\?"[^\n]*go\('\/how-long'\)/); expect(read('components/discover/index.tsx')).not.toContain('/how-long');
  expect(read('app/(tabs)/journeys.tsx')).toMatch(/SHOW\.trips \? <Button testID="journeys-trips" title="My trips"/);
  expect(pages).not.toContain("'/live'");
  expect(read('services/live.ts')).toContain('Profile → My people');
});
