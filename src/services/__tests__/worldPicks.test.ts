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
  test("the pick's other photos follow the entry's own, without repeating one", () => {
    const own = { file: 'File:Own.jpg', licence: 'CC0', author: 'B', thumb: 'x', reviewed: true };
    const withOwn = [entry({ ...base[0], photo: own, more: [{ ...own, file: 'File:Own_2.jpg' }] })];
    const out = mergePicks(withOwn, [pick({ more: [{ ...own, file: 'File:Own 2.jpg' }, { ...own, file: 'File:Falls.jpg' }] })]);
    expect([out[0].photo, ...(out[0].more ?? [])].map((p) => p!.file)).toEqual(['File:Own.jpg', 'File:Own_2.jpg', 'File:Sekumpul.jpg', 'File:Falls.jpg']);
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

test('the harvest screen rules out photos of somewhere else before anyone looks', () => {
  const { execFileSync } = require('child_process');
  const entry = {
    place: { id: 'osm:n1', name: 'St Kilda Beach', region: 'adelaide', country: 'AU', kinds: ['beach'], areaName: 'South Australia' },
    check: { exists: true },
    candidates: [
      { n: 1, file: 'File:Melbourne (AU), St Kilda Beach -- 2019 -- 1590.jpg', licence: 'CC BY-SA 4.0', width: 6720, distM: 672922, how: 'named' },
      { n: 2, file: 'File:Summer sunset at St Kilda Beach, Melbourne.jpg', licence: 'CC BY-SA 2.0', width: 3911, distM: null, how: 'named' },
      { n: 3, file: 'File:St Kilda beach SA.jpg', caption: 'St Kilda, South Australia', licence: 'CC BY 4.0', width: 2000, distM: 240, how: 'nearby, named' },
      { n: 4, file: 'File:Map of St Kilda.png', licence: 'CC BY-SA 4.0', width: 2000, distM: 100, how: 'named' },
      { n: 5, file: 'File:St Kilda mangroves.jpg', licence: 'CC BY-NC 4.0', width: 2000, distM: 100, how: 'named' },
    ],
  };
  const script = `import('./tools/harvest/screen.mjs').then(({ screen }) => console.log(JSON.stringify(screen(${JSON.stringify(entry)}))))`;
  const s = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script], { cwd: require('path').resolve(__dirname, '../../..') }).toString());
  expect(s.verdicts.map((v: any) => (v.out ? 'out' : 'look'))).toEqual(['out', 'out', 'look', 'out', 'out']);
  expect(s.verdicts[0].out).toMatch(/673 km away/);
  expect(s.verdicts[1].out).toMatch(/Melbourne/);
});
