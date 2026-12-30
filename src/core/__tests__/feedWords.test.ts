import { firstLine, fitLine, nameSize, personOf, splitEnding, splitName, storyOf, whereOf, whoWrote } from '../feedWords';
import { LonLat } from '../geo';

describe('the few words on a post', () => {
  test('the stored label comes off, because the page says it another way', () => {
    expect(storyOf('Test post: one tiny jetty.')).toBe('One tiny jetty.');
    expect(storyOf('Test post (map only, no photo): the view.')).toBe('The view.');
    expect(storyOf('My own words')).toBe('My own words');
    expect([personOf('Maya (test)'), personOf('Explorer B (test)'), personOf('Sam')]).toEqual(['Maya', 'Tom', 'Sam']);
  });
  test('one line on the photo, and never a stub', () => {
    expect(firstLine('Test post: You come over the hill and just stop talking. Then it is coast.')).toBe('You come over the hill and just stop talking.');
    expect(firstLine('A Tuesday. Chips, this, and home by eight. More.')).toBe('A Tuesday. Chips, this, and home by eight.');
    expect(firstLine('Pull in at 3.5 km for the view')).toBe('Pull in at 3.5 km for the view');
    expect(firstLine('')).toBe('');
  });
  test('names and places', () => {
    expect(splitName('First Falls, Morialta Conservation Park')).toEqual(['First Falls', 'Morialta Conservation Park']);
    expect(splitName('Rapid Bay')).toEqual(['Rapid Bay', '']);
    expect(whereOf('Rapid Bay', null)).toBe('');
  });
  test('no word is wider than the screen, at any length', () => {
    for (const n of ['Rapid Bay', 'Sacred Monkey Forest Sanctuary', 'Llanfairpwllgwyngyll', 'Krossfjordsveien'])
      for (const w of [280, 320, 372]) expect(Math.max(...n.split(' ').map((x) => x.length)) * nameSize(n, w) * 0.6).toBeLessThanOrEqual(w + 6);
    expect(nameSize('Rapid Bay', 372)).toBeGreaterThan(60);
  });
});

describe('a road on a photo', () => {
  const road: LonLat[] = [[138.18, -35.52], [138.25, -35.5], [138.31, -35.45]];
  test('fits its box, keeps its shape and always moves forward', () => {
    const f = fitLine(road, 300, 200, 12)!;
    for (const p of f.points) { expect(p.x).toBeGreaterThanOrEqual(11.9); expect(p.x).toBeLessThanOrEqual(288.1); expect(p.y).toBeGreaterThanOrEqual(11.9); expect(p.y).toBeLessThanOrEqual(188.1); }
    expect(f.points[0].y).toBeGreaterThan(f.points[2].y); // north is up
    expect(f.at[0]).toBe(0); expect(f.at[f.at.length - 1]).toBe(1);
    expect(f.at.every((x, i) => !i || x > f.at[i - 1])).toBe(true);
  });
  test('nothing to draw is nothing drawn', () => {
    expect(fitLine([], 300, 200)).toBeNull();
    expect(fitLine([[1, 1]], 300, 200)).toBeNull();
    expect(fitLine([[1, 1], [1, 1]], 300, 200)).toBeNull();
  });
});

test('a park’s official ending is said small, and only when a name is left', () => {
  expect(splitEnding('Granite Island Recreation Park')).toEqual(['Granite Island', 'Recreation Park']);
  expect(splitEnding('Canunda National Park')).toEqual(['Canunda', 'National Park']);
  for (const n of ['Rapid Bay', 'National Park', 'Adelaide Botanic Garden', 'Hallett Cove']) expect(splitEnding(n)).toEqual([n, '']);
});

test('nobody made up is ever shown without saying so, not even in the sample posts under your own test name', () => {
  const p = { authorName: 'Maya (test)', test: true };
  expect(whoWrote({ ...p, id: 'post-1', mine: false })).toBe('Maya (made-up)');
  expect(whoWrote({ ...p, id: 'test-seed-brighton-jetty', mine: true })).toBe('Maya (made-up)');
  expect(whoWrote({ ...p, id: 'post-1', mine: true })).toBe('You');
});
