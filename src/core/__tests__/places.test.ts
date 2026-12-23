import { parsePlaces, placeLabel, placeNotes, placeTileBBox, placeTileKey, placeTilesFor, placesQuery } from '../places';

describe('places', () => {
  it('turns map features into places and skips private or unknown ones', () => {
    const places = parsePlaces({
      elements: [
        { type: 'node', id: 1, lon: 138.7, lat: -34.9, tags: { tourism: 'viewpoint', name: 'Windy Point' } },
        { type: 'node', id: 2, lon: 138.71, lat: -34.91, tags: { waterway: 'waterfall' } },
        { type: 'way', id: 3, center: { lon: 138.5, lat: -35.0 }, tags: { natural: 'beach', name: 'Moana Beach', fee: 'no' } },
        { type: 'node', id: 4, lon: 138.6, lat: -34.95, tags: { leisure: 'picnic_site', access: 'private' } },
        { type: 'node', id: 5, lon: 138.6, lat: -34.95, tags: { amenity: 'fuel', name: 'Not a place' } },
        { type: 'relation', id: 6, center: { lon: 138.8, lat: -34.8 }, tags: { leisure: 'nature_reserve', name: 'Morialta', opening_hours: '24/7' } },
        { type: 'node', id: 1, lon: 138.7, lat: -34.9, tags: { tourism: 'viewpoint', name: 'Windy Point' } },
      ],
    });
    expect(places.map((p) => p.id)).toEqual(['osm:n1', 'osm:n2', 'osm:w3', 'osm:r6']);
    expect(places.map((p) => p.kind)).toEqual(['lookout', 'waterfall', 'beach', 'reserve']);
    expect(placeLabel(places[1])).toBe('Waterfall');
    expect(placeNotes(places[2])).toContain('Free entry');
    expect(placeNotes(places[3])).toContain('Open any time');
  });

  it('works in tiles anywhere in the world', () => {
    expect(placeTileKey(138.65, -34.92)).toBe('1386_-350');
    expect(placeTileBBox('1386_-350')).toEqual([138.6, -35, 138.7, -34.9]);
    expect(placeTileKey(-0.12, 51.5)).toBe('-2_515');
    const tiles = placeTilesFor([138.55, -35.05, 138.85, -34.85]);
    expect(tiles.length).toBe(12);
    expect(placesQuery([138.6, -35, 138.7, -34.9])).toContain('(-35,138.6,-34.9,138.7)');
  });
});

describe('one destination mapped twice', () => {
  const { mergeSamePlaces, coreName } = require('../places');
  const { haversine } = require('../geo');
  const P = (id: string, kind: any, name: string | null, lonlat: [number, number], extra: any = {}) => ({ id, kind, name, lonlat, source: 'osm', info: {}, ...extra });

  test('core names drop the kind of place', () => {
    expect(coreName('Fort Glanville Conservation Park')).toBe('fort glanville');
    expect(coreName('Fort Glanville')).toBe('fort glanville');
    expect(coreName('Morialta Falls')).toBe('morialta falls');
    expect(coreName('Morialta Conservation Park')).toBe('morialta');
  });

  test('Fort Glanville: the fort and its conservation park become one card with both kinds', () => {
    const out = mergeSamePlaces([
      P('a', 'reserve', 'Fort Glanville Conservation Park', [138.4855, -34.8805], { wikidata: 'Q5471298' }),
      P('b', 'heritage', 'Fort Glanville', [138.4862, -34.8810]),
    ], haversine);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ kind: 'heritage', name: 'Fort Glanville', also: ['reserve'], wikidata: 'Q5471298' });
  });

  test('different destinations with related names stay apart', () => {
    const out = mergeSamePlaces([
      P('a', 'reserve', 'Morialta Conservation Park', [138.70, -34.90]),
      P('b', 'waterfall', 'Morialta Falls', [138.715, -34.897]),
      P('c', 'waterfall', 'Second Falls', [138.72, -34.895]),
    ], haversine);
    expect(out).toHaveLength(3);
  });

  test('same name far apart stays apart; same Wikidata item merges', () => {
    expect(mergeSamePlaces([P('a', 'beach', 'Shelly Beach', [138.5, -35]), P('b', 'beach', 'Shelly Beach', [138.6, -35.1])], haversine)).toHaveLength(2);
    expect(mergeSamePlaces([P('a', 'lookout', 'Summit', [138.5, -35], { wikidata: 'Q1' }), P('b', 'reserve', 'Mount Lofty', [138.51, -35], { wikidata: 'Q1' })], haversine)).toHaveLength(1);
  });
});

describe('misclassified viewpoints', () => {
  it('a building or dated plaque tagged as a viewpoint is not shown as a lookout', () => {
    const places = parsePlaces({ elements: [
      { type: 'node', id: 1, lon: 138.5, lat: -34.9, tags: { tourism: 'viewpoint', name: 'Grange Hall, 1898' } },
      { type: 'node', id: 2, lon: 138.7, lat: -34.9, tags: { tourism: 'viewpoint', name: 'Windy Point', ele: '410' } },
    ] });
    expect(places.map((p) => p.name)).toEqual(['Windy Point']);
    expect(places[0].info.ele).toBe(410);
  });
});
