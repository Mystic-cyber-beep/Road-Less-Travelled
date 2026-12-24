import { Pin, newPin } from '../pins';
import { Place } from '../places';
import * as S from '../sharedBoards';

const place = (id: string, kind: Place['kind'], name: string, lonlat: [number, number], extra: Partial<Place> = {}): Place =>
  ({ id, kind, name, lonlat, source: 'osm', info: {}, ...extra });
let n = 0;
const privatePin = (p: Place, extra: Partial<Pin> = {}): Pin => ({ ...newPin({ kind: 'place', place: p }, `p${++n}`, n), ...extra });
const share = (p: Pin, by: 'explorer-a' | 'explorer-b') => S.publicPin(p, by, `sp${++n}`, n);

const gitgit = place('osm:n815318079', 'waterfall', 'Gitgit Waterfall', [115.13508, -8.19356]);
const palace = place('osm:w284575978', 'heritage', 'Puri Saren Agung', [115.26271, -8.50672], { wikidata: 'Q3' });
const monkey = place('osm:r9732447', 'reserve', 'Mandala Wisata Wenara Wana', [115.25811, -8.51877]);

test('invite, accept, add distinct and duplicate pins, merge selected, revoke: with roles and contributors', () => {
  let s = S.createShared(S.EMPTY_SHARED, 'explorer-a', 'Bali with B', 'b1', 1);
  s = S.createShared(s, 'explorer-b', 'B’s Bali ideas', 'b2', 2);
  // not invited yet: B can't see A's board or add to it
  expect(S.boardsFor(s, 'explorer-b').map((b) => b.id)).toEqual(['b2']);
  expect(() => S.addPins(s, 'explorer-b', 'b1', [])).toThrow(/Viewers|can’t/);
  expect(() => S.invite(s, 'explorer-b', 'b1', 'explorer-a', 'editor')).toThrow(/owner/);
  s = S.invite(s, 'explorer-a', 'b1', 'explorer-b', 'editor');
  expect(S.invitesFor(s, 'explorer-b').map((b) => b.id)).toEqual(['b1']);
  expect(S.boardsFor(s, 'explorer-b').map((b) => b.id)).toEqual(['b2']); // an invite isn't access until accepted
  s = S.accept(s, 'explorer-b', 'b1');
  expect(S.roleOf(s.boards[0], 'explorer-b')).toBe('editor');

  // A adds a private pin with a note, visit, post photo and dates nearby: only the public place goes
  const mine = privatePin(gitgit, { note: 'staying at the villa on 3 July', visitedAt: 5, photo: 'file:///private.jpg', credit: 'me' });
  let r = S.addPins(s, 'explorer-a', 'b1', [share(mine, 'explorer-a'), share(privatePin(palace), 'explorer-a')]);
  s = r.state;
  expect(r.added).toBe(2);
  const json = JSON.stringify(s);
  expect(json).not.toMatch(/villa|private\.jpg|visitedAt|note/);

  // B adds the same waterfall (another record a few metres away) and a new place: one is a duplicate
  r = S.addPins(s, 'explorer-b', 'b1', [share(privatePin(place('curated:gitgit', 'waterfall', 'Gitgit Waterfall', [115.1352, -8.1937])), 'explorer-b'), share(privatePin(monkey), 'explorer-b')]);
  s = r.state;
  expect(r.added).toBe(1);
  const b1 = s.boards.find((b) => b.id === 'b1')!;
  expect(b1.pins.map((p) => [p.place.name, p.addedBy])).toEqual([
    ['Gitgit Waterfall', 'explorer-a'], ['Puri Saren Agung', 'explorer-a'], ['Mandala Wisata Wenara Wana', 'explorer-b'],
  ]);
  // an editor can remove only their own pins
  expect(() => S.removePin(s, 'explorer-b', 'b1', b1.pins[0].id)).toThrow(/only the pins you added/);

  // merge selected pins from B's own board into the shared one (duplicates skipped, contributor kept)
  s = S.addPins(s, 'explorer-b', 'b2', [share(privatePin(palace), 'explorer-b'), share(privatePin(place('osm:x', 'beach', 'Amed Beach', [115.65, -8.34])), 'explorer-b')]).state;
  const b2 = s.boards.find((b) => b.id === 'b2')!;
  r = S.mergeSelected(s, 'explorer-b', 'b2', 'b1', b2.pins.map((p) => p.id));
  s = r.state;
  expect(r.added).toBe(1);
  expect(s.boards.find((b) => b.id === 'b1')!.pins.find((p) => p.place.name === 'Amed Beach')!.addedBy).toBe('explorer-b');

  // the owner revokes B: B no longer sees it or can add; B's pins stay, credited
  s = S.revoke(s, 'explorer-a', 'b1', 'explorer-b');
  expect(S.boardsFor(s, 'explorer-b').map((b) => b.id)).toEqual(['b2']);
  expect(() => S.addPins(s, 'explorer-b', 'b1', [])).toThrow();
  expect(() => S.mergeSelected(s, 'explorer-b', 'b1', 'b2', [])).toThrow(/can’t see/);
  expect(s.boards.find((b) => b.id === 'b1')!.pins.some((p) => p.addedBy === 'explorer-b')).toBe(true);
});

test('a viewer can look and copy out, but not add; the owner leaving ends the board', () => {
  let s = S.createShared(S.EMPTY_SHARED, 'explorer-a', 'Day out with the kids', 'k', 1);
  s = S.accept(S.invite(s, 'explorer-a', 'k', 'explorer-b', 'viewer'), 'explorer-b', 'k');
  expect(() => S.addPins(s, 'explorer-b', 'k', [share(privatePin(monkey), 'explorer-b')])).toThrow(/Viewers/);
  expect(S.boardsFor(s, 'explorer-b')).toHaveLength(1);
  s = S.leave(s, 'explorer-a', 'k');
  expect(s.boards).toHaveLength(0);
});
