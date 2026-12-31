/**
 * The screen the widgets' Start and Stop open (app/track.tsx), itself: it can still be there when a button is pressed
 * again, because a sheet with something typed in it is up. Every press runs once, and none twice.
 */
import { holdWords, sheetUp } from '../../core/sheetClose';

let mockParams: { action?: string } = {}, mockFront = true, mockDirty = false;
const mockRan: string[] = [], mockWent: string[] = [];
type Fx = { deps?: unknown[]; off?: void | (() => void) };
let mockFx: Fx[] = [], mockAt = 0; const mockDue: (() => void)[] = [];
// just enough of React to keep one screen up: its effects, run after each drawing when what they watch has changed
jest.mock('react', () => ({ ...jest.requireActual('react'), useEffect: (f: () => void | (() => void), deps?: unknown[]) => {
  const x = (mockFx[mockAt++] ??= {}), same = x.deps && deps && deps.every((d, i) => Object.is(d, x.deps![i]));
  if (!same) mockDue.push(() => { x.off?.(); x.deps = deps; x.off = f(); });
} }));
jest.mock('expo-router', () => ({
  router: { setParams: (p: object) => { mockParams = { ...mockParams, ...p }; mockDirty = true; }, dismissTo: (p: string) => { mockWent.push(p); } },
  useLocalSearchParams: () => mockParams, useIsFocused: () => mockFront,
}));
jest.mock('react-native', () => ({ ActivityIndicator: 'A', View: 'V', Alert: { alert: (t: string) => { mockRan.push(t); } } }));
jest.mock('../../theme', () => ({ useTheme: () => ({}) }));
jest.mock('../../state/store', () => ({ store: { get: () => ({ onboarded: true, settings: {} }) }, toast: () => {} }));
jest.mock('../afterFinish', () => ({ afterFinish: () => {} }));
jest.mock('../autoTrack', () => ({ pauseAutoTrack: async () => {}, resumeAutoTrack: async () => {} }));
jest.mock('../tracking', () => ({ startJourney: async () => { mockRan.push('start'); return { ok: true }; }, finishJourney: async () => { mockRan.push('stop'); if (mockRan.filter((x) => x === 'stop').length === 1) throw new Error('storage is slow'); return 'j1'; } }));
const Track = require('../../app/track').default as () => unknown;

const draw = () => { do { mockDirty = false; mockAt = 0; Track(); mockDue.splice(0).forEach((f) => f()); } while (mockDirty); };
const press = async (action: string) => { mockParams = { action }; draw(); draw(); await new Promise((r) => setTimeout(r, 0)); draw(); };
beforeEach(() => { mockFx = []; mockParams = {}; mockFront = true; mockRan.length = 0; mockWent.length = 0; });

test('kept under a sheet, Start, Start, Stop, Stop each run once', async () => {
  const words = holdWords(), down = sheetUp();
  await press('start'); await press('start'); expect(mockRan).toEqual(['start', 'start']);
  await press('stop'); expect(mockRan).toEqual(['start', 'start', 'stop', 'That didn’t work']);
  await press('stop'); expect(mockRan.slice(4)).toEqual(['stop']); // "try again" does
  expect(mockWent).toEqual([]); // the words are still there
  words(); down(); await new Promise((r) => setTimeout(r, 400)); draw();
  expect(mockWent).toEqual(['/']); expect(mockRan).toHaveLength(5);
});

test('with no sheet it runs once and leaves at once', async () => { await press('start'); expect(mockRan).toEqual(['start']); expect(mockWent).toEqual(['/']); });

test('with another page opened over it, it leaves when they come back to it, not before', async () => {
  const words = holdWords(), down = sheetUp(); await press('start');
  mockFront = false; draw(); words(); down(); await new Promise((r) => setTimeout(r, 400)); draw(); expect(mockWent).toEqual([]);
  mockFront = true; draw(); expect(mockWent).toEqual(['/']); expect(mockRan).toEqual(['start']);
});
