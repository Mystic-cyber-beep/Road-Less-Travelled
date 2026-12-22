import { fmtKm, setUnits, unitLabel } from '../theme';

describe('distance units', () => {
  afterEach(() => setUnits('auto'));

  it('formats kilometres', () => {
    setUnits('km');
    expect(unitLabel()).toBe('km');
    expect(fmtKm(2500)).toMatch(/^2[.,]5 km$/);
    expect(fmtKm(123_400)).toMatch(/^123 km$/);
  });

  it('formats miles', () => {
    setUnits('mi');
    expect(unitLabel()).toBe('mi');
    expect(fmtKm(1609.344)).toMatch(/^1[.,]0 mi$/);
    expect(fmtKm(160_934.4)).toMatch(/^100 mi$/);
  });
});
