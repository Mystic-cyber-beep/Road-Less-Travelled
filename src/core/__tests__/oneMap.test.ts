import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { tabPath } from '../tabPath';

const mockDismissTo = jest.fn();
jest.mock('expo-router', () => ({ router: { dismissTo: (p: string) => mockDismissTo(p) } }));

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? (e.name === '__tests__' ? [] : files(join(dir, e.name))) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []);

test('nothing opens a second copy of the map: every way back to a tab goes back to the one there', () => {
  const wrong = files(join(__dirname, '../..')).filter((f) => !f.endsWith('test-server.tsx') && // puts the old fault back on purpose, in walkthrough builds only
    /router\.(navigate|push|replace)\([^)\n]*'\/((\(tabs\)\/)?(journeys|discoveries|feed|profile|boards))?'/.test(readFileSync(f, 'utf8')));
  expect(wrong).toEqual([]);
});

test('that search finds the mistake however it is written', () => {
  const wrong = /router\.(navigate|push|replace)\([^)\n]*'\/((\(tabs\)\/)?(journeys|discoveries|feed|profile|boards))?'/;
  for (const bad of ["router.navigate('/')", "router.push('/(tabs)/feed')", "router.navigate({ pathname: '/discoveries', params: {} })"]) expect(bad).toMatch(wrong);
  for (const ok of ["router.push('/live')", "router.dismissTo('/')", "router.push('/journey/1')"]) expect(ok).not.toMatch(wrong);
});

test('widget and link taps know which addresses are tabs', () => {
  expect(tabPath('roadlesstravelled://')).toBe('/');
  expect(tabPath('roadlesstravelled:///')).toBe('/');
  expect(tabPath('/')).toBe('/');
  expect(tabPath('roadlesstravelled://discoveries?sort=near')).toBe('/discoveries?sort=near');
  for (const other of ['roadlesstravelled://track?action=start', 'roadlesstravelled://live', '/live/new', 'roadlesstravelled://add-link?text=/feed', 'https://example.com/'])
    expect(tabPath(other)).toBeNull();
});

test('while open, a tab link goes back; at launch, and for anything else, it opens as usual', () => {
  const { redirectSystemPath } = require('../../app/+native-intent');
  expect(redirectSystemPath({ path: 'roadlesstravelled://', initial: true })).toBe('roadlesstravelled://');
  expect(redirectSystemPath({ path: 'roadlesstravelled://live', initial: false })).toBe('roadlesstravelled://live');
  expect(mockDismissTo).not.toHaveBeenCalled();
  expect(redirectSystemPath({ path: 'roadlesstravelled://discoveries', initial: false })).toBe('');
  expect(mockDismissTo).toHaveBeenCalledWith('/discoveries');
  mockDismissTo.mockImplementationOnce(() => { throw new Error('not ready'); });
  expect(redirectSystemPath({ path: 'roadlesstravelled://', initial: false })).toBe('roadlesstravelled://');
});
