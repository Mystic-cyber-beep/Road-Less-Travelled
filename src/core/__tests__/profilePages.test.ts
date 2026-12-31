import { readFileSync } from 'fs';
import { join } from 'path';

const read = (f: string) => readFileSync(join(__dirname, '../..', f), 'utf8');
const pages = read('app/settings/[page].tsx'), profile = read('app/(tabs)/profile.tsx');
const body = (name: string) => { const at = pages.indexOf(`\nfunction ${name}(`); expect(at).toBeGreaterThan(0); return pages.slice(at, pages.indexOf('\n}\n', at)); };

/** Everything Profile has ever held, and the page it is on now. Moving one is fine: move it here too. */
const HOME: Record<string, Record<string, string>> = {
  Look: {
    'your figure': 'setLook(', 'skin, hair, vehicle and trail': "'/map-look'", 'your picture': "'/picture'", 'your name': 'saveMe({ name', 'road colour': 'saveMe({ color', 'app colours': '<Colours ', 'light or dark': '<LightDark',
  },
  Recording: {
    'automatic recording': "'/auto-recording'", 'reliable recording': "'/tracking-help'", 'home screen widgets': 'Home screen widgets', 'trip purposes': "'/purposes'", 'count steps': 'enableSteps(', 'your circle': "'/circle'", 'first times': 'setFirsts(',
  },
  Family: { family: "'/family'", 'share live': "'/live'", 'share my roads with family': 'shareHistory' },
  Maps: {
    'map look': '<MapChips', 'day or night map': '<DayNight', 'kilometres or miles': 'units: u', 'which maps app': 'setNavApp(', 'dirt roads': 'allowUnsealed: v', '4WD tracks': 'allow4wd: v',
    'detour': 'maxDetour: d', 'offline maps': "'/offline'", 'reported places': "'/place-reports'",
  },
  Privacy: { 'account and backup': "'/account'", 'privacy and your data': "'/privacy'" },
  Help: { support: 'LEGAL.support', 'problem report': "'/tracking-help'", version: 'appBuildLabel()', 'map credit': 'OpenStreetMap contributors' },
};
test.each(Object.entries(HOME).flatMap(([page, all]) => Object.entries(all).map(([what, how]) => [what, page, how])))('%s is on the page %s', (_what, page, how) => expect(body(page)).toContain(how));

test('every page has its row in Settings, and Profile has one quiet way to Settings', () => {
  const keys = [...pages.slice(pages.indexOf('const PAGES'), pages.indexOf('as const satisfies')).matchAll(/^  (\w+): \['/gm)].map((m) => m[1]).filter((k) => k !== 'all');
  const rows = [...pages.matchAll(/^  \['(\w+)', '/gm)].map((m) => m[1]);
  expect(rows.sort()).toEqual(keys.sort()); expect(rows.length).toBeLessThanOrEqual(6);
  expect(profile.match(/open\('all'\)/g)).toHaveLength(1);
});
test('they are one press from changing how they look, on themselves and on the words', () => {
  expect(profile.match(/onPress=\{look\}/g)).toHaveLength(2); expect(profile).toContain('Change how I look</T>');
});
test('the Passport and Wanderer each have one clear way in', () => {
  expect(read('app/(tabs)/journeys.tsx').match(/'\/stats'/g)).toHaveLength(1);
  expect(read('app/(tabs)/discoveries.tsx').match(/'\/wanderer'/g)).toHaveLength(1);
});

describe('the postcard on Profile', () => {
  const { profileCard } = require('../profileCard') as typeof import('../profileCard');
  const trip = (id: string, ago: number, more: object = {}) => ({ id, started_at: new Date(2026, 11, 20 - ago, 12).getTime(), ended_at: 1, status: 'complete', activity: 'drive', photos: '[]', ...more }) as any;
  test('nothing for somebody new', () => expect(profileCard([])).toBeNull());
  test('the latest day, and a day with their own photo before it', () => {
    expect(profileCard([trip('a', 1), trip('b', 3)])!.items[0].id).toBe('a');
    expect(profileCard([trip('a', 1), trip('b', 3, { photos: '[{"local":"file:///p.jpg"}]' }), trip('c', 9, { photos: '[{"local":"file:///q.jpg"}]' })])!.items[0].id).toBe('b');
  });
  test('never a day still being recorded or worked out', () => {
    expect(profileCard([trip('a', 0, { status: 'recording' }), trip('b', 1, { status: 'pending' }), trip('c', 2)])!.items[0].id).toBe('c');
  });
});
