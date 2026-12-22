import { parsePlaces, placeLabel, placeNotes, placeTileBBox, placeTileKey, placeTilesFor, placesQuery } from '../places';

describe('places', () => {
  it('turns map features into places and skips private or unknown ones', () => {
    const places = parsePlaces({
      elements: [
        { type: 'node', id: 1, lon: 138.7, lat: -34.9, tags: { tourism: 'viewpoint', name: 'Windy Point' } },
        { type: 'node', id: 2, lon: 138.71, lat: -34.91, tags: { waterway: 'waterfall' } },
        { type: 'way', id: 3, center: { lon: 138.5, lat: -35.0 }, tags: { natural: 'beach', name: 'Moana Beach', fee: 'no' } },
        { type: 'node', id: 4, lon: 138.6, lat: -34.95, tags: { leisure: 'picnic_site', access: 'private' } },
        { type: 'node', id: 5, lon: 138.6, lat: -34.95, tags: { amenity: 'cafe', name: 'Not a place' } },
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
