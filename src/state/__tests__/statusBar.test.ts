import { readFileSync } from 'fs';
import { join } from 'path';
import { Appearance, AppState } from 'react-native';
import { SETTLE, askStatusBar, keepPainted, wantedStatusBar } from '../statusBar';

jest.mock('react-native', () => ({ AppState: { addEventListener: jest.fn() }, Appearance: { addChangeListener: jest.fn() } }));

test('the screen showing decides, in whatever order the old one leaves and the new one arrives', () => {
  expect(wantedStatusBar()).toBeNull();
  const home = askStatusBar('light');
  expect(wantedStatusBar()).toBe('light');
  const plan = askStatusBar('dark'); // the new screen arrives before the old one has left
  home();
  expect(wantedStatusBar()).toBe('dark');
  plan();
  expect(wantedStatusBar()).toBeNull();
  plan(); // twice does no harm
  expect(wantedStatusBar()).toBeNull();
});

test('nothing else sets it: a second place would undo the screen’s choice when the app opens', () => {
  const read = (f: string) => readFileSync(join(__dirname, '../../', f), 'utf8');
  expect(read('components/brand.tsx')).not.toMatch(/setStatusBarStyle/);
  expect(read('app/_layout.tsx')).toMatch(/<StatusBar style=\{bar\} \/>/);
  expect(read('app/_layout.tsx')).toMatch(/statusBarStyle: bar/);
});

test('the clock and the buttons are painted again when the phone changes and when the app comes back, and once more after it settles', () => {
  jest.useFakeTimers();
  let back = (_: any) => {}, turned = () => {}; const gone = jest.fn();
  (AppState.addEventListener as jest.Mock).mockImplementation(((_: string, f: any) => { back = f; return { remove: gone }; }) as any);
  (Appearance.addChangeListener as jest.Mock).mockImplementation(((f: any) => { turned = f; return { remove: gone }; }) as any);
  const paint = jest.fn(), stop = keepPainted(paint), n = () => paint.mock.calls.length;
  expect(n()).toBe(1);
  turned(); expect(n()).toBe(2); jest.advanceTimersByTime(SETTLE); expect(n()).toBe(3);
  back('background'); expect(n()).toBe(3);
  back('active'); expect(n()).toBe(4);
  stop(); jest.advanceTimersByTime(SETTLE); // the next screen's colour is not painted over
  expect([n(), gone.mock.calls.length]).toEqual([4, 2]);
  jest.useRealTimers();
});

test('both the clock and the buttons go through it', () => {
  const root = readFileSync(join(__dirname, '../../app/_layout.tsx'), 'utf8');
  expect(root).toMatch(/keepPainted\(\(\) => \{ StatusBar\.setStyle\(bar\); setSystemButtons\(darkButtons\); \}\)/);
});
