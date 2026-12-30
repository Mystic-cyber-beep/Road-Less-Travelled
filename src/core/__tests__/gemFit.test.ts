import { gemFit, needs4wd } from '../gemFit';

// Fixtures from the 18:50 QA, using the numbers in the cited park pages (no coordinates claimed).
// Blowhole Beach, Deep Creek NP: 4WD-only road; from Cobbler Hill it's a steep 3 km, about
// 2.5 hours return walk. Robertson Lookout: sealed 2WD car park, 200 m step-free path.
const BLOWHOLE_ACCESS = 'The road down to the beach is 4WD only; 2WD cars must park at Cobbler Hill Picnic Area and walk.';

describe('does the outing really fit?', () => {
  test('a beach close as the crow flies, but a 2.5-hour return hike, does not fit two hours', () => {
    const f = gemFit({ driveMin: 25, routed: false, walkMin: 150, kind: 'beach', vehicle: '2wd' }, 120);
    expect(f.fits).toBe(false);
    expect(f.reason).toBe('too-long');
    expect(f.parts.walk).toBe(150);
  });
  test('the same beach fits a half day, and the total counts the walk both ways and time there', () => {
    const f = gemFit({ driveMin: 25, routed: false, walkMin: 150, kind: 'beach', vehicle: '2wd' }, 300);
    expect(f.fits).toBe(true);
    expect(f.totalMin).toBe(f.parts.drive + f.parts.walk + f.parts.stay + f.parts.buffer);
    expect(f.approximate).toBe(true);
  });
  test('4WD-only access is rejected in an ordinary car, whatever the time', () => {
    expect(needs4wd(BLOWHOLE_ACCESS)).toBe(true);
    expect(gemFit({ driveMin: 20, routed: false, access: BLOWHOLE_ACCESS, kind: 'beach', vehicle: '2wd' }, 480).reason).toBe('4wd-only');
    expect(gemFit({ driveMin: 20, routed: false, access: BLOWHOLE_ACCESS, kind: 'beach', vehicle: '4wd' }, 480).fits).toBe(true);
  });
  test('a sealed car park and a short path fits easily; ordinary notes are not mistaken for 4WD', () => {
    expect(needs4wd('Sealed 2WD access off Harry Graham Drive; a 200 m step-free path to the platform.')).toBe(false);
    expect(needs4wd('Unsealed road, fine for most cars; 4WD recommended after rain.')).toBe(false);
    expect(gemFit({ driveMin: 20, routed: false, walkMin: 6, kind: 'lookout', vehicle: '2wd' }, 120).fits).toBe(true);
  });
  test('estimated drives are padded; routed ones are not', () => {
    expect(gemFit({ driveMin: 40, routed: false, kind: 'garden', vehicle: '2wd' }, 600).parts.drive).toBe(100);
    expect(gemFit({ driveMin: 40, routed: true, kind: 'garden', vehicle: '2wd' }, 600).parts.drive).toBe(80);
  });
  test('an hour is enough for a quick lookout, and a recorded return walk is counted once', () => {
    const f = gemFit({ driveMin: 14, routed: false, kind: 'lookout', vehicle: '2wd' }, 60);
    expect(f).toMatchObject({ fits: true, parts: { drive: 35, walk: 0, stay: 15, buffer: 5 }, totalMin: 55 });
    // Ingalalla Falls: a 15-minute walk there and back
    expect(gemFit({ driveMin: 10, routed: false, walkMin: 15, kind: 'waterfall', vehicle: '2wd' }, 60)).toMatchObject({ fits: true, parts: { walk: 15, stay: 10 } });
    // but the hour is never stretched
    expect(gemFit({ driveMin: 14, routed: false, kind: 'garden', vehicle: '2wd' }, 60).fits).toBe(false);
  });
  test('a scenic drive counts the road itself, with no made-up stop', () => {
    expect(gemFit({ driveMin: 10, routed: false, routeMin: 20, kind: 'scenic', vehicle: '2wd' }, 60).parts).toMatchObject({ drive: 45, stay: 0 });
  });
});
