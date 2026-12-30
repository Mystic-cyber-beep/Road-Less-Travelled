import { parseMotionEvents, newWakeUps, lastMovementStart } from '../motion';

describe('movement sensing events (what woke recording while the app was closed)', () => {
  const raw = JSON.stringify([
    { t: 100, e: 'registered' },
    { t: 200, e: 'transition', a: 'vehicle', x: 'enter' },
    { t: 201, e: 'woke', d: 'transition' },
    { t: 300, e: 'transition', a: 'still', x: 'enter' },
    { t: 400, e: 'boot' },
    { t: 401, e: 'woke', d: 'boot' },
    { t: 500, e: 'wake-failed', d: 'SecurityException' },
  ]);
  test('bad or empty storage never throws', () => {
    expect(parseMotionEvents('')).toEqual([]);
    expect(parseMotionEvents('{"x":1}')).toEqual([]);
    expect(parseMotionEvents('[1,null,{"t":"a"}]')).toEqual([]);
  });
  test('only wake-ups newer than the last look are reported, in order, with a plain reason', () => {
    const ev = parseMotionEvents(raw);
    expect(newWakeUps(ev, 0)).toEqual([
      { t: 201, why: 'movement sensed', ok: true },
      { t: 401, why: 'after the phone restarted', ok: true },
      { t: 500, why: 'failed: SecurityException', ok: false },
    ]);
    expect(newWakeUps(ev, 401)).toEqual([{ t: 500, why: 'failed: SecurityException', ok: false }]);
  });
  test('standing still is not a departure', () => {
    expect(lastMovementStart(parseMotionEvents(raw))?.a).toBe('vehicle');
    expect(lastMovementStart(parseMotionEvents('[{"t":1,"e":"transition","a":"still","x":"enter"}]'))).toBeNull();
  });
  test('no position is ever stored with an event', () => {
    for (const e of parseMotionEvents(raw)) expect(Object.keys(e).sort().join()).toMatch(/^(a,)?(d,)?e,t(,x)?$/);
  });
});
