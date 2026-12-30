/** The app's own notices stay calm: one a day between them all, none at night, and off means off. */
import { execSync } from 'node:child_process';
import { Platform } from 'react-native';
import { LIMITS, allowed, noticesOn, notify, setNotices } from '../notices';

const g = globalThis as any;
const at = (d: number, h: number, m = 0) => new Date(2026, 5, d, h, m).getTime();
const send = (id: string) => notify(id, id, 'words', 'roadlesstravelled://track');
const ids = () => g.__notifications.map((n: any) => n.identifier);
beforeAll(() => { (Platform as any).OS = 'android'; });
afterEach(() => { jest.restoreAllMocks(); });
const now = (t: number) => jest.spyOn(Date, 'now').mockReturnValue(t);

test('at most one a day, whatever they are about, even asked for at the same moment', async () => {
  now(at(1, 12));
  expect((await Promise.all([send('a'), send('b'), send('a')])).filter(Boolean)).toHaveLength(1);
  now(at(2, 11, 59));
  expect(await send('b')).toBe(false);
  now(at(2, 12, 1));
  expect(await send('b')).toBe(true);
  expect(ids()).toEqual(['a', 'b']);
});
test('none at night, and a night one is let go, not saved up or counted', async () => {
  for (const [h, m] of [[21, 0], [23, 30], [3, 0], [7, 59]]) { now(at(5, h, m)); expect(await send('n')).toBe(false); }
  now(at(5, 8)); expect(await send('n')).toBe(true);
});
test('turned off: nothing, and what is showing goes', async () => {
  await setNotices(false);
  expect(ids()).toEqual([]);
  now(at(9, 12)); expect(await send('x')).toBe(false);
  expect(await noticesOn()).toBe(false);
  await setNotices(true);
  expect(await send('x')).toBe(true);
});
test('a phone whose clock was wrong isn’t silenced for good', () => {
  expect(allowed({ last: at(28, 12) }, at(10, 12))).toBe(true);
  expect(LIMITS.every).toBeGreaterThanOrEqual(24 * 3600_000);
});
test('someone who had turned the old alerts off in Android’s settings keeps them off', async () => {
  g.__channels = { drives: { importance: 0 } };
  now(at(20, 12)); expect(await send('old')).toBe(false);
  expect(g.__channels).toEqual({});
  expect(await noticesOn()).toBe(false);
});
test('nothing else in the app sends one around these limits', () => {
  const found = execSync("grep -rlE 'scheduleNotificationAsync|presentNotificationAsync|NotificationManagerCompat|getExpoPushToken|getDevicePushToken' src modules --include=*.ts --include=*.tsx --include=*.kt --include=*.swift || true", { encoding: 'utf8' });
  // howLong.ts: the one reminder someone switches on themselves, for the time they chose
  expect(found.split('\n').filter((f) => f && !f.includes('__tests__') && !f.includes('node_modules')).sort()).toEqual(['src/services/howLong.ts', 'src/services/notices.ts']);
});
