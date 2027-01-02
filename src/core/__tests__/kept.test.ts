import { changedSince, remembered, same, settle } from '../kept';

const was = { note: 'one', name: 'Trip', photos: [{ f: 'a.jpg' }, { f: 'b.jpg' }], route: 'x'.repeat(500), steps: 10, updated_at: 5 };
const mem = remembered(was);

describe('one thing on two phones and online', () => {
  test('a long line is remembered by its mark, and a change in it is still seen', () => {
    expect(String(mem.route).length).toBeLessThan(40); expect(changedSince(was, mem)).toBe(false);
    expect(changedSince({ ...was, route: 'x'.repeat(499) + 'y' }, mem)).toBe(true); expect(changedSince({ ...was, note: '' }, mem)).toBe(true);
  });
  test('changed in one place: taken from there, whichever it is, emptied on purpose too', () => {
    expect(settle({ ...was, note: null }, was, mem).note).toBeNull(); expect(settle(was, { ...was, note: null }, mem).note).toBeNull();
    expect(settle({ ...was, name: 'Mine' }, { ...was, steps: 11 }, mem)).toMatchObject({ name: 'Mine', steps: 11 });
  });
  test('two notes are both kept, once each', () => {
    const r = settle({ ...was, note: 'mine' }, { ...was, note: 'theirs' }, mem); expect(r.note).toBe('theirs\n\nmine');
    expect(settle({ ...was, note: 'mine' }, r, mem).note).toBe('theirs\n\nmine');
  });
  test('photos: added on either stay, taken off on either go', () => {
    const f = (r: any) => r.photos.map((x: any) => x.f);
    expect(f(settle({ ...was, photos: [{ f: 'a.jpg' }, { f: 'c.jpg' }] }, { ...was, photos: [{ f: 'a.jpg' }, { f: 'b.jpg' }, { f: 'd.jpg' }] }, mem))).toEqual(['a.jpg', 'c.jpg', 'd.jpg']);
    expect(f(settle({ ...was, photos: [] }, was, mem))).toEqual([]); expect(f(settle({ ...was, photos: [] }, was, null))).toEqual(['a.jpg', 'b.jpg']);
  });
  test('a phone that never saw the copy online empties nothing there, and what only a newer version knows stays', () => {
    const r = settle({ note: null, name: 'Trip', photos: [], steps: null, updated_at: 9 }, { ...was, newer: { part: 1 } }, null);
    expect(r).toMatchObject({ note: 'one', steps: 10, newer: { part: 1 }, updated_at: 9 }); expect(r.photos).toHaveLength(2);
  });
  test('the order a server gives the parts back in is no change', () => { expect(same({ a: 1, b: [{ c: 1, d: null }] }, { b: [{ c: 1 }], a: 1 })).toBe(true); expect(same({ a: 1 }, { a: 2 })).toBe(false); });
});
