import { mergePicks, CatalogueEntry } from '../catalogue';

const entry = (o: Partial<CatalogueEntry> & { id: string; lonlat: [number, number] }): CatalogueEntry =>
  ({ kind: 'waterfall', region: 'r', tier: 'candidate', info: {}, evidence: {}, ...o } as CatalogueEntry);

describe('worldwide picks join the catalogue without duplicating a destination', () => {
  const base = [entry({ id: 'osm:n1', name: 'Sekumpul Waterfall', lonlat: [115.1781, -8.1736], wikidata: 'Q110660812' })];
  const pick = (o: Partial<CatalogueEntry> = {}) => entry({
    id: 'pick:sekumpul', name: 'Sekumpul Waterfall', lonlat: [115.179, -8.174], tier: 'corroborated', region: 'picks-bali',
    info: { description: 'Seven falls in a jungle valley' },
    evidence: { pick: { why: 'Seven falls in a jungle valley', existsBy: ['wikidata Q110660812'], hiddenGem: false, accessToCheck: true, at: '2026-12-26' } },
    arrival: { lonlat: [115.18, -8.172], label: 'car park 250 m away', vehicle: '2wd', source: 'OpenStreetMap way/1: nearest public car park', checked: '2026-12-26' },
    photo: { file: 'File:Sekumpul.jpg', licence: 'CC BY-SA 4.0', author: 'A', thumb: 'https://upload.wikimedia.org/x.jpg', reviewed: false },
    ...o,
  });
  test('the same place (same Wikidata item) is merged: one entry, gaining the reason, photo and car park', () => {
    const out = mergePicks(base, [pick()]);
    expect(out).toHaveLength(1);
    expect(out[0].id).toBe('osm:n1');
    expect(out[0].aliases).toContain('pick:sekumpul');
    expect(out[0].evidence.pick?.why).toMatch(/Seven falls/);
    expect(out[0].photo?.file).toBe('File:Sekumpul.jpg');
    expect(out[0].arrival?.label).toMatch(/car park/);
  });
  test("an entry's own photo and description are never replaced", () => {
    const withOwn = [entry({ ...base[0], info: { description: 'Own words' }, photo: { file: 'File:Own.jpg', licence: 'CC0', author: 'B', thumb: 'x', reviewed: true } })];
    const out = mergePicks(withOwn, [pick()]);
    expect(out[0].photo?.file).toBe('File:Own.jpg');
    expect(out[0].info.description).toBe('Own words');
  });
  test('a new place is added as its own entry', () => {
    const out = mergePicks(base, [pick({ id: 'pick:gubavica', name: 'Gubavica Waterfall', lonlat: [16.7, 43.45], wikidata: undefined })]);
    expect(out.map((e) => e.id)).toEqual(['osm:n1', 'pick:gubavica']);
  });
  test('no picks: the catalogue is unchanged', () => {
    expect(mergePicks(base, [])).toBe(base);
  });
});

describe('harvest apply rules', () => {
  // the apply tool is plain Node; its rules are small enough to restate and check here
  test('a car park counts as the arrival only within 600 m of the confirmed place', () => {
    const { execFileSync } = require('child_process');
    const script = `import('./tools/harvest/apply.mjs').then(({ arrivalFrom, kindOf }) => {
      const near = (distM) => ({ arrival: { parking: { lonlat: [1, 2], name: null, distM, osm: 'way/9' } } });
      console.log(JSON.stringify([arrivalFrom(near(450))?.label, arrivalFrom(near(900)), arrivalFrom({ arrival: { checked: true } }), kindOf(['gorge']), kindOf(['village']), kindOf(['nonsense', 'waterfall'])]));
    })`;
    const out = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script], { cwd: require('path').resolve(__dirname, '../../..') }).toString());
    expect(out).toEqual(['car park 450 m away', null, null, 'reserve', 'heritage', 'waterfall']);
  });
});
