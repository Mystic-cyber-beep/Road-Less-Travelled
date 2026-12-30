import { Ease, easeOf, effort, footMin, hoursSaid, walkWords } from '../closer';

test('a short walk is said as one, rounded up; further is a drive', () => {
  expect(footMin(260)).toBe(5); expect(footMin(500)).toBe(10); expect(footMin(1100)).toBe(20); expect(footMin(1300)).toBeNull();
  expect(walkWords(10)).toBe('About 10 minutes’ walk');
});
test('only what is plainly written counts, and silence is not a yes', () => {
  expect(easeOf('Free. Car park and toilets.')).toEqual({ free: true, flat: null, wheels: null, toilets: true });
  expect(easeOf(null)).toEqual({ free: null, flat: null, wheels: null, toilets: null });
  for (const x of ['No toilets or water.', 'No toilets.']) expect(easeOf(x).toilets).toBe(false);
  for (const x of ['Nearest toilets 20 km south.', 'The page gives no parking, toilets or surface.', 'Toilets early May to late October.', 'The page mentions no toilets.']) expect(easeOf(x).toilets).not.toBe(true);
  for (const x of ['Free to look; the street parking is paid.', 'Free on Sundays, 2 to 5 pm.', '50 DH, under 15 free.', 'No entry fee is mentioned.', 'A free guided walk runs on Tuesdays.']) expect(easeOf(x).free).not.toBe(true);
  expect(easeOf('Free.', { fee: 'yes' }).free).toBe(false);
  expect(easeOf('A flat, step-free concrete path leads to the platform.').flat).toBe(true);
  for (const x of ['It is on terraces, so not flat.', '45-minute loop, mostly flat, with muddy patches.', 'A flat path, then 86 steps to the beach.', 'Partly wheelchair accessible.']) { expect(easeOf(x).flat).not.toBe(true); expect(easeOf(x).wheels).not.toBe(true); }
  expect(easeOf('The listing says it suits wheelchair users.')).toMatchObject({ flat: null, wheels: true });
});
test('hours are read only when they are the same all year', () => {
  expect(hoursSaid('On the square. Open daily 9 am to 5 pm, last tickets 4 pm. Free.')).toBe('09:00-17:00');
  expect(hoursSaid('Open every day 7:30 am to 12 pm.')).toBe('07:30-12:00');
  for (const x of ['Open every day in daylight.', 'Open daily 9 am to 5 pm in winter.', 'Open Tuesday to Saturday 9 am to 5 pm.', '']) expect(hoursSaid(x)).toBeNull();
});
test('a few minutes on foot beats a drive, near beats far, and the dark waits', () => {
  const ease: Ease = { free: null, flat: null, wheels: null, toilets: null }, b = { foot: null, min: 10, ease, walk: 0, open: false, dark: false };
  expect(effort({ ...b, foot: 15, min: 4 })).toBeLessThan(effort({ ...b, min: 4 }));
  expect(effort({ ...b, min: 5 })).toBeLessThan(effort({ ...b, min: 15, ease: { free: true, flat: true, wheels: true, toilets: true } }));
  expect(effort({ ...b, ease: { ...ease, free: true, toilets: true } })).toBeLessThan(effort(b));
  expect(effort({ ...b, ease: { ...ease, flat: false } })).toBeGreaterThan(effort(b));
  expect(effort({ ...b, dark: true })).toBeGreaterThan(effort({ ...b, min: 25 }));
});
