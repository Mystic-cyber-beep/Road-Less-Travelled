const mockStart = jest.fn();
jest.mock('../tracking', () => ({ startJourney: (...a: unknown[]) => mockStart(...a) }));
const mockNote = jest.fn();
jest.mock('../incidents', () => ({ note: (...a: unknown[]) => mockNote(...a) }));
import { SLOW_AFTER, chooseStart, closeStart, openStart, startSaved, startShown, startState } from '../startTrip';

let answer!: (r: { ok: boolean; reason?: string }) => void;
beforeEach(() => { closeStart(); jest.clearAllMocks(); jest.useFakeTimers(); mockStart.mockImplementation(() => new Promise((r) => { answer = r; })); });
afterEach(() => jest.useRealTimers());
const settle = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

test('a choice is shown as taken at once, and pressing again never starts a second trip', async () => {
  openStart();
  const first = chooseStart('driver');
  expect(startState()).toMatchObject({ open: true, choice: 'driver' }); // before the phone has answered
  expect(await chooseStart('driver')).toBe(false);
  expect(await chooseStart('walk')).toBe(false);
  expect(mockStart).toHaveBeenCalledTimes(1);
  answer({ ok: true });
  expect(await first).toBe(true);
  expect(startState()).toMatchObject({ open: false, choice: null });
});
test('a slow phone is explained, and backing out stops the trip from starting', async () => {
  openStart();
  const p = chooseStart('walk');
  const wanted = mockStart.mock.calls[0][2] as () => boolean;
  expect(mockStart.mock.calls[0].slice(0, 2)).toEqual(['passenger', 'walk']);
  expect(wanted()).toBe(true);
  jest.advanceTimersByTime(SLOW_AFTER + 1);
  expect(startState().slow).toBe(true);
  closeStart();
  expect(wanted()).toBe(false);
  // and a new try isn't confused by the old one answering late
  openStart();
  const old = answer, again = chooseStart('driver');
  old({ ok: false, reason: 'late' });
  expect(await p).toBe(false);
  expect(startState()).toMatchObject({ open: true, choice: 'driver', problem: null });
  answer({ ok: true });
  expect(await again).toBe(true);
});
test('a problem says why and lets you choose again, even after the panel had stepped aside', async () => {
  openStart();
  const p = chooseStart('driver');
  startSaved();
  expect(startState().open).toBe(false);
  answer({ ok: false, reason: 'Turn on Location in your phone settings first.' });
  expect(await p).toBe(false);
  expect(startState()).toMatchObject({ open: true, choice: null, problem: 'Turn on Location in your phone settings first.' });
  mockStart.mockImplementationOnce(() => Promise.reject(new Error('x')));
  const q = chooseStart('driver'); await settle();
  expect(await q).toBe(false);
  expect(startState()).toMatchObject({ open: true, choice: null });
});
test('slowness is kept for the private problem report; quick starts are not', async () => {
  openStart(); startShown();
  expect(mockNote).not.toHaveBeenCalled();
  closeStart(); openStart(2500); startShown();
  expect(mockNote).toHaveBeenCalledWith('start-slow', expect.objectContaining({ d: 'showing the choices' }));
});
test('a trip started from the widget while the choices are up closes them', () => {
  openStart(); startSaved();
  expect(startState()).toMatchObject({ open: false, choice: null, problem: null });
  expect(mockStart).not.toHaveBeenCalled();
});
