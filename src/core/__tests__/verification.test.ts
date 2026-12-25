import { Place } from '../places';
import { gate, recommendable, verdictOf } from '../verification';

const P = (kind: Place['kind'], name: string, extra: Partial<Place> = {}): Place => ({ id: `osm:${name}`, kind, name, lonlat: [138.6, -34.9], source: 'osm', info: {}, ...extra });

describe('the recommendation gate (release blocker, 25 Dec)', () => {
  test('a map-only viewpoint tag with a name is never recommended', () => {
    expect(verdictOf(P('lookout', 'Smith Road Lookout'), {})).toBe('unverified');
    expect(recommendable(verdictOf(P('lookout', 'Smith Road Lookout'), {}))).toBe(false);
  });
  test('a hall or institute tagged as a viewpoint is rejected', () => {
    expect(verdictOf(P('lookout', 'Grange Hall'), {})).toBe('rejected');
    expect(verdictOf(P('lookout', 'Uraidla Institute'), {})).toBe('rejected');
  });
  test('a hill or a point that shares the name does not confirm a lookout; only a viewpoint item does', () => {
    expect(verdictOf(P('lookout', 'Freeman Knob'), { wikidataTypes: ['Q8502'], wikidataAtPlace: true })).toBe('unverified');
    expect(verdictOf(P('lookout', 'Point Ellen'), { wikidataTypes: ['Q24529780'], wikidataAtPlace: true })).toBe('unverified');
    // even a viewpoint item doesn't make a lookout recommendable: lookouts need a reviewer
    expect(verdictOf(P('lookout', 'Real Viewpoint'), { wikidataTypes: ['Q6017969'], wikidataAtPlace: true })).toBe('unverified');
  });
  test('an item elsewhere (wrong location) confirms nothing; a type that does not imply public access needs review', () => {
    expect(verdictOf(P('beach', 'Some Beach'), { wikidataTypes: ['Q40080'], wikidataAtPlace: false })).toBe('unverified');
    expect(verdictOf(P('beach', 'Some Beach'), { wikidataTypes: ['Q40080'], wikidataAtPlace: true })).toBe('type-confirmed');
    expect(verdictOf(P('waterfall', 'Some Falls'), { wikidataTypes: ['Q34038'], wikidataAtPlace: true })).toBe('unverified');
  });
  test('a suburb called "… Beach" is not the beach; marine and game reserves are not day-trip parks', () => {
    expect(verdictOf(P('beach', 'Henley Beach'), { wikidataTypes: ['Q188509'], wikidataAtPlace: true })).toBe('unverified');
    expect(verdictOf(P('reserve', 'Encounter Marine Park'), { wikidataTypes: ['Q30674761', 'Q1185274'], wikidataAtPlace: true })).toBe('unverified');
    expect(verdictOf(P('reserve', 'Currency Creek Game Reserve'), { wikidataTypes: ['Q28942401'], wikidataAtPlace: true })).toBe('unverified');
    expect(verdictOf(P('reserve', 'Belair National Park'), { wikidataTypes: ['Q18618819'], wikidataAtPlace: true })).toBe('type-confirmed');
  });
  test('private or no access is rejected, even when reviewed photos exist', () => {
    expect(verdictOf(P('lookout', 'Farm Lookout', { info: { access: 'private' } }), { reviewed: false, wikidataTypes: ['Q6017969'], wikidataAtPlace: true })).toBe('rejected');
  });
  test('a reviewed curated destination is verified; a report hides even that', () => {
    expect(verdictOf(P('lookout', 'Menglers Hill Lookout'), { reviewed: true })).toBe('verified');
    expect(verdictOf(P('lookout', 'Menglers Hill Lookout'), { reviewed: true, reported: true })).toBe('rejected');
  });
  test('the gate never pads: unverified places are dropped, themed businesses only when asked', () => {
    const list = [P('lookout', 'Map Only Lookout'), P('lookout', 'Menglers Hill Lookout'), P('cafe', 'Little Café')];
    const v = (p: Place) => verdictOf(p, { reviewed: p.name === 'Menglers Hill Lookout' });
    expect(gate(list, v).map((p) => p.name)).toEqual(['Menglers Hill Lookout']);
    expect(gate(list, v, { themedAllowed: true }).map((p) => p.name)).toEqual(['Menglers Hill Lookout', 'Little Café']);
    expect(gate([P('lookout', 'Map Only Lookout')], v)).toEqual([]); // nothing verified: nothing, said honestly by the caller
  });
});
