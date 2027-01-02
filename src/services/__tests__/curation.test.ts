import { CURATED_BONUS, DEFAULT_PREFS, OutingCandidate, buildOutings, cautionsFor, whyGo } from '../../core/outings';
import { CuratedPlace, isCuratedDestination } from '../../core/curated';
import { licenceAllowed } from '../../core/photoLicence';
import { SPOTLIGHT_REGIONS, regionAt } from '../../core/spotlight';
import { asCuratedPlace, curatedDestinations, curatedFor, curationCounts, plannerNote } from '../curation';

const list = require('../../data/curatedPlaces.json').places as CuratedPlace[];

describe('the curated destination list', () => {
  test('every curated destination is complete, checked and honest about its evidence', () => {
    const ids = new Set<string>();
    for (const e of list) {
      expect(ids.has(e.id)).toBe(false);
      ids.add(e.id);
      if (!e.curation) continue;
      const c = e.curation;
      expect(e.reviewed).toBe(true);
      expect(e.file).toMatch(/^File:/);
      // the photo's record from Commons, with a licence the app may show
      expect(e.photo).toBeDefined();
      expect(licenceAllowed(e.photo!.licence)).toBe(true);
      expect(e.photo!.author.length).toBeGreaterThan(1);
      expect(e.photo!.page).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
      expect(e.photo!.thumb).toMatch(/^https:\/\/upload\.wikimedia\.org\//);
      // our own words, and what to check before going
      expect(c.why.length).toBeGreaterThan(40);
      expect(c.why.length).toBeLessThanOrEqual(200);
      expect(c.access.length).toBeGreaterThan(5);
      // the exact place is in its stated region, and the photo is pinned near it
      expect(SPOTLIGHT_REGIONS.some((r) => r.id === c.region)).toBe(true);
      expect(regionAt(c.lonlat)?.id).toBe(c.region);
      expect(Math.abs(c.lonlat[0] - e.near[0]) + Math.abs(c.lonlat[1] - e.near[1])).toBeLessThan(0.05);
      // evidence with dates, and a photo check among them
      expect(c.evidence.length).toBeGreaterThan(1);
      for (const ev of c.evidence) expect(ev.checked).toMatch(/^(2026-12-(2\d|3[01])|20(2[7-9]|[3-9]\d)-\d\d-\d\d)$/);
      expect(c.evidence.some((ev) => ev.level === 'photo')).toBe(true);
      // a development session never claims to be a person
      expect(c.reviewedBy).toMatch(/development session/);
    }
  });

  test('a varied set across South Australian regions and an international pilot', () => {
    const n = curationCounts();
    expect(n.total).toBeGreaterThanOrEqual(24);
    const sa = ['adelaide', 'adelaide-hills', 'fleurieu', 'barossa', 'clare', 'yorke', 'flinders', 'limestone-coast', 'kangaroo-island'].filter((r) => n.byRegion[r]);
    expect(sa.length).toBeGreaterThanOrEqual(6);
    expect(n.byRegion.bali).toBeGreaterThanOrEqual(2);
    expect(Object.keys(n.byKind)).toEqual(expect.arrayContaining(['waterfall', 'beach', 'lookout', 'reserve']));
    expect(curatedDestinations().every(isCuratedDestination)).toBe(true);
  });

  test('a curated destination folds into its map record and is found again by id or name', () => {
    const e = curatedDestinations().find((x) => x.curation.placeId)!;
    const p = asCuratedPlace(e);
    expect(p.id).toBe(e.curation.placeId);
    expect(p.aliases).toContain(`curated:${e.id}`);
    expect(curatedFor(p)?.id).toBe(e.id);
    // the same place straight from the map, by kind, name and distance
    const fromMap = { id: 'osm:n0', kind: e.kinds[0], name: e.title, lonlat: e.near, source: 'osm' as const, info: {} };
    expect(curatedFor(fromMap)?.id).toBe(e.id);
    // a different place nearby with another name is not it
    expect(curatedFor({ ...fromMap, name: 'Car park' })).toBeNull();
  });
});

describe('the planner prefers curated destinations without hiding the rest', () => {
  const home: [number, number] = [138.60, -34.92];
  const P = (id: string, name: string, lonlat: [number, number], extra: Partial<OutingCandidate> = {}): OutingCandidate =>
    ({ id, kind: 'waterfall', name, lonlat, source: 'osm', info: {}, exploredKmNear: 0, ...extra } as OutingCandidate);

  test('of two equal waterfalls the curated one leads; the other is still offered', () => {
    const plain = P('a', 'Plain Falls', [138.715, -34.897], { wikidata: 'Q1' });
    const cur = P('b', 'Curated Falls', [138.80, -34.80], { wikidata: 'Q2', curated: { access: 'Free. Best after rain.' } });
    const r = buildOutings(home, [plain, cur], { ...DEFAULT_PREFS, time: 'half', interests: ['water'] }, 3, 7);
    expect(r.outings[0].title).toBe('Curated Falls');
    expect(r.outings.map((o) => o.title)).toContain('Plain Falls');
    expect(CURATED_BONUS).toBeGreaterThan(0);
  });

  test('a curated stop says it was reviewed, the walk, and what to check first', () => {
    const e = curatedDestinations().find((x) => x.curation.walk)!;
    const note = plannerNote(e);
    const c = { ...asCuratedPlace(e), exploredKmNear: 0, curated: note } as OutingCandidate;
    expect(whyGo(c, DEFAULT_PREFS).join(' ')).toMatch(/reviewed pick/i);
    expect(cautionsFor(c, DEFAULT_PREFS)[0]).toBe(e.curation.access);
    expect(note.walk).toMatch(/walk/);
  });
});
