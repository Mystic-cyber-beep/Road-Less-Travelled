import { readFileSync } from 'fs';
import { join } from 'path';
import { askStatusBar, wantedStatusBar } from '../statusBar';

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
