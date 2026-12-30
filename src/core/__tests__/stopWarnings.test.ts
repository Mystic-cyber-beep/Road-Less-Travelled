import { stopWarning } from '../stopWarnings';

const say = (...x: string[]) => stopWarning(x)?.text ?? null;
test.each([
  ['Gravel road for the last 6 km.', 'Gravel road for the last 6 km'],
  ['Unsealed road: go in dry weather, and check its conditions first', 'Unsealed road'],
  ['A long walk in from the main road past the old mill, and the last part of the road is unsealed but fine for ordinary cars.', 'Some unsealed road'],
  ['Caves only at low tide in calm seas.', 'Caves only at low tide in calm seas'],
  ['Little phone reception. Walks for everyone.', 'Little phone reception'],
  ['$12.40 a car. Open 9 am to 5 pm; last entry 4 pm, every day of the week and at weekends.', 'Last entry 4 pm, costs $12.40'],
  ['Free. Keep back from the cliff edge: it is undercut, and it has fallen before in heavy weather.', 'Keep back from the edge'],
  ['Many tracks are four-wheel drive only; the coast has dangerous rips.', 'Dangerous water, four-wheel drive for some of it'],
  ['Entry fee may apply', 'Entry fee may apply'],
])('%s', (words, line) => expect(say(words)).toBe(line));

test.each([
  'On foot from town: the entrance is just before 50 Cliff Road.', 'The pool is at the foot of the cliff.', 'The official page gives no hours or fee.', 'No entry fee is mentioned.', 'Flush toilets and a gravel car park.',
  'Look for the flood level marker.', 'Reached by a narrow but well formed path.', 'Four-wheel drives use the sand.', 'Opening hours aren’t on the map: check before you go', 'From our own list of scenic drives: check the route on the map before you go', 'Best after rain: it can be dry in summer.',
])('says nothing about: %s', (words) => expect(say(words)).toBeNull());

test('the worst comes first, three are named, and the rest are counted', () => {
  expect(say('Entry fee.', 'Little phone reception.', 'Unsealed road.', 'Steep.', 'Keep back from the cliff edge.')).toBe('Keep back from the edge, unsealed road, little phone reception, and 2 more');
});
