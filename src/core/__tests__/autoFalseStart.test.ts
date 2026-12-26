import { autoFalseStart } from '../motion';

describe('automatic drives that never left the spot are not saved', () => {
  test('one or two fixes: a false start', () => {
    expect(autoFalseStart([])).toBe(true);
    expect(autoFalseStart([[138.6, -34.9]])).toBe(true);
    expect(autoFalseStart([[138.6, -34.9], [138.61, -34.9]])).toBe(true);
  });
  test('many fixes in the same 50 m (GPS drift while parked): a false start', () => {
    expect(autoFalseStart(Array.from({ length: 20 }, (_, i) => [138.6 + (i % 3) * 0.0001, -34.9] as [number, number]))).toBe(true);
  });
  test('a real short drive is kept', () => {
    expect(autoFalseStart([[138.6, -34.9], [138.6005, -34.9], [138.601, -34.9]])).toBe(false);
  });
});
