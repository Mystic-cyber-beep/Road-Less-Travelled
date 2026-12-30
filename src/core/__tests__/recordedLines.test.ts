import { haversine, LonLat } from '../geo';
import { recordedLines } from '../recordedLines';

// a made-up drive east along a public parallel: a fix every 5 seconds, 80 m apart
const drive = (from: number, n: number, t0: number, seg = 0) => Array.from({ length: n }, (_, i) => ({ seg, t: t0 + i * 5000, lon: from + i * 0.0009, lat: -35 + (i % 2) * 0.00001, acc: 8, speed: 16, heading: 90 }));
const longest = (lines: LonLat[][]) => Math.max(...lines.flatMap((l) => l.slice(1).map((p, i) => haversine(l[i], p))));

test('one unbroken recording is one line', () => expect(recordedLines(drive(138.5, 60, 0), false, 0.1)).toHaveLength(1));
test('a stretch nobody recorded is not drawn as a road', () => {
  const lines = recordedLines([...drive(138.5, 40, 0), ...drive(138.7, 40, 20 * 60_000)], false, 0.1);
  expect(lines).toHaveLength(2);
  expect(longest(lines)).toBeLessThan(2000);
});
test('a pause is a break, however short', () => expect(recordedLines([...drive(138.5, 40, 0), ...drive(138.54, 40, 210_000, 1)], false, 4)).toHaveLength(2));
test('ten minutes parked in one spot is not a gap', () => expect(recordedLines([...drive(138.5, 40, 0), ...drive(138.5 + 40 * 0.0009, 40, 800_000)], false, 4)).toHaveLength(1));
