import { placeStems, stemSteps, stemsKnown } from '../stems';

const ADELAIDE: [number, number, number, number] = [138, -35.6, 139.4, -34.4], CLARE: [number, number, number, number] = [138.4, -34.2, 139, -33.4];
test('the places in a new view are looked at one at a time, so a whole city of them never holds the app up; and the photos are the same', () => {
  expect(stemsKnown(ADELAIDE)).toBe(false);
  let steps = 0; for (const _ of stemSteps(ADELAIDE)) steps++;
  expect(steps).toBeGreaterThan(50); expect(stemsKnown(ADELAIDE)).toBe(true);
  const stems = placeStems(ADELAIDE); expect(stems.length).toBeGreaterThan(5);
  // a second time there is nothing left to do, and the answer is as before
  expect([...stemSteps(ADELAIDE)]).toEqual([]); expect(placeStems(ADELAIDE).map((s) => s.id)).toEqual(stems.map((s) => s.id));
  jest.isolateModules(() => { expect((require('../stems') as typeof import('../stems')).placeStems(ADELAIDE).map((s) => s.id)).toEqual(stems.map((s) => s.id)); });
});
test('let go of half way, the rest is still looked at when it is needed', () => {
  const work = stemSteps(CLARE); work.next(); work.return(true);
  expect(stemsKnown(CLARE)).toBe(false); placeStems(CLARE); expect(stemsKnown(CLARE)).toBe(true);
});
