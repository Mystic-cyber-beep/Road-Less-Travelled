import { dominantPurpose, isWorkOnly, piecePurposes } from '../purpose';

test('each road gets the purposes of the trips that drove it; untagged trips are unclassified', () => {
  const m = piecePurposes([
    { piece_id: 'a', purpose: 'work' }, { piece_id: 'a', purpose: 'adventure' },
    { piece_id: 'b', purpose: 'work' }, { piece_id: 'b', purpose: 'work' },
    { piece_id: 'c', purpose: null }, { piece_id: 'd', purpose: 'everyday' }, { piece_id: 'd', purpose: null },
  ]);
  expect(dominantPurpose(m.get('a'))).toBe('adventure'); // driven for several: the most adventurous
  expect(dominantPurpose(m.get('b'))).toBe('work');
  expect(dominantPurpose(m.get('c'))).toBe('unclassified');
  expect(dominantPurpose(m.get('d'))).toBe('everyday');
  expect(dominantPurpose(m.get('zz'))).toBe('unclassified'); // no journey on this phone
  expect(isWorkOnly(m.get('a'))).toBe(false); // also driven for fun: shown, without saying why
  expect(isWorkOnly(m.get('b'))).toBe(true);
  expect(isWorkOnly(m.get('c'))).toBe(false);
});
