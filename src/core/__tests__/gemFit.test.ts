import { gemFit, needs4wd } from '../gemFit';

// Fixtures from the 18:50 QA, using the numbers in the cited park pages (no coordinates claimed).
// Blowhole Beach, Deep Creek NP: 4WD-only road; from Cobbler Hill it's a steep 3 km, about
// 2.5 hours return walk. Robertson Lookout: sealed 2WD car park, 200 m step-free path.
const BLOWHOLE_ACCESS = 'The road down to the beach is 4WD only; 2WD cars must park at Cobbler Hill Picnic Area and walk.';

describe('does the outing really fit?', () => {
  test('a beach close as the crow flies, but a 2.5-hour return hike, does not fit two hours', () => {
    const f = gemFit({ driveMin: 25, routed: false, walkMin: 75, vehicle: '2wd' }, 120);
    expect(f.fits).toBe(false);
    expect(f.reason).toBe('too-long');
    expect(f.parts.walk).toBe(150);
  });
  test('the same beach fits a half day, and the total counts the walk both ways and time there', () => {
    const f = gemFit({ driveMin: 25, routed: false, walkMin: 75, vehicle: '2wd' }, 300);
    expect(f.fits).toBe(true);
    expect(f.totalMin).toBe(f.parts.drive + f.parts.walk + f.parts.stay + f.parts.buffer);
    expect(f.approximate).toBe(true);
  });
  test('4WD-only access is rejected in an ordinary car, whatever the time', () => {
    expect(needs4wd(BLOWHOLE_ACCESS)).toBe(true);
    expect(gemFit({ driveMin: 20, routed: false, access: BLOWHOLE_ACCESS, vehicle: '2wd' }, 480).reason).toBe('4wd-only');
    expect(gemFit({ driveMin: 20, routed: false, access: BLOWHOLE_ACCESS, vehicle: '4wd' }, 480).fits).toBe(true);
  });
  test('a sealed car park and a short path fits easily; ordinary notes are not mistaken for 4WD', () => {
    expect(needs4wd('Sealed 2WD access off Harry Graham Drive; a 200 m step-free path to the platform.')).toBe(false);
    expect(needs4wd('Unsealed road, fine for most cars; 4WD recommended after rain.')).toBe(false);
    expect(gemFit({ driveMin: 20, routed: false, walkMin: 3, vehicle: '2wd' }, 120).fits).toBe(true);
  });
  test('estimated drives are padded; routed ones are not', () => {
    expect(gemFit({ driveMin: 40, routed: false, vehicle: '2wd' }, 600).parts.drive).toBe(100);
    expect(gemFit({ driveMin: 40, routed: true, vehicle: '2wd' }, 600).parts.drive).toBe(80);
  });
});
