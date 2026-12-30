import { searchCatalogue } from '../catalogue';

/** Misspellings of places the bundled catalogue holds: what was typed, and the place it should find. */
const TYPED: [string, string][] = [
  ['Morialta', 'Morialta Conservation Park'],
  ['Moriatla', 'Morialta Conservation Park'], // swapped letters
  ['morialta conservationpark', 'Morialta Conservation Park'], // missing space
  ['Onkaparinga River', 'Onkaparinga River National Park'],
  ['Onkaparringa', 'Onkaparinga River National Park'], // doubled letter
  ['Onkaparina River', 'Onkaparinga River National Park'], // missing letter
  ['Mt Lofty', 'Mount Lofty'],
  ['Omis', 'Omiš'], // accents
  ['OSullivan Beach', "O'Sullivan Beach"], // apostrophe
];
const finds = (q: string, want: string) => searchCatalogue({ text: q }).some((e) => (e.name ?? '').replace(/’/g, "'").includes(want));

test('today: which spellings find the place', () => {
  const missed = TYPED.filter(([q, want]) => !finds(q, want)).map(([q]) => q);
  // recorded before any change: seven of nine misspellings found nothing
  expect(missed).toEqual(['Moriatla', 'morialta conservationpark', 'Onkaparringa', 'Onkaparina River', 'Mt Lofty', 'Omis', 'OSullivan Beach']);
});
