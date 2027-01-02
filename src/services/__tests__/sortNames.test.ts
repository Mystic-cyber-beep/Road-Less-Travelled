/**
 * The search page sorts some 2,800 names before the first letter. In one go that held a practice Samsung up for 1.3 s with the
 * keyboard opening and a trip recording (run 114, 2 January). Now a little at a time, with the same answer.
 */
import * as fs from 'fs';
import * as path from 'path';

beforeEach(() => jest.resetModules());
test('the screen is let in between small steps, and the answers are the same as when it is done at once', async () => {
  const slow = require('../placeSearch') as typeof import('../placeSearch'), kept = require('../catalogue') as typeof import('../catalogue');
  kept.catalogue(); // on the phone the map has read it already
  let steps = 0; while (!kept.sortSome()) steps++; expect(steps).toBeGreaterThan(200); // about ten names each
  const answers = ['glenelg', 'victorharber', 'Mt Lofty', 'Šibenik'].map((q) => slow.searchApp(q).map((x) => x.place.id));
  jest.resetModules();
  const again = require('../placeSearch') as typeof import('../placeSearch'), b = require('../catalogue') as typeof import('../catalogue');
  let now = 0; const clock = jest.spyOn(performance, 'now').mockImplementation(() => (now += 1)); // a slow phone: every look at the clock is a millisecond later
  let turns = 0, over = false; const other = (async () => { while (!over) { await new Promise((r) => setImmediate(r)); turns++; } })();
  await again.sortNames(); over = true; await other; clock.mockRestore();
  expect(b.namesSorted()).toBe(true); expect(turns).toBeGreaterThan(5);
  expect(['glenelg', 'victorharber', 'Mt Lofty', 'Šibenik'].map((q) => again.searchApp(q).map((x) => x.place.id))).toEqual(answers);
});
test('somebody who searches before it is done gets a whole answer', () => {
  const p = require('../placeSearch') as typeof import('../placeSearch'); p.sortNames();
  expect(p.searchApp('glenelg').length).toBeGreaterThan(0);
});
test('the search page waits for it rather than doing it all at the first letter', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../hooks/usePlaceSearch.ts'), 'utf8');
  expect(src).not.toMatch(/warm up/); expect(src.match(/if \(!namesSorted\(\)\) \{ await sortNames\(\);/g)).toHaveLength(2);
});
