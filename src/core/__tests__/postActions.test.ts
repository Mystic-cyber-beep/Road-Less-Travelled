import { readFileSync } from 'node:fs';
import { commentsFor, postActions, turnButton } from '../postActions';

const ids = (x: Partial<Parameters<typeof postActions>[0]>) => postActions({ name: 'Rapid Bay', liked: false, pinned: false, tips: 0, send: false, ...x }).map((a) => a.id);

test('every post has a heart, comments and a pin, in that order, whatever its state', () => {
  for (const liked of [true, false]) for (const pinned of [true, false]) for (const tips of [0, 1, 12]) {
    expect(ids({ liked, pinned, tips })).toEqual(['love', 'comment', 'keep']);
    expect(ids({ liked, pinned, tips, send: true })).toEqual(['love', 'comment', 'keep', 'send']);
  }
});

test('they say what they are, and only a real number of comments', () => {
  const [love, none, keep] = postActions({ name: 'Rapid Bay', liked: true, pinned: true, tips: 0, send: false });
  expect(love).toMatchObject({ icon: 'heart', on: true, label: 'You love Rapid Bay. Tap to take it back' });
  expect(none).toMatchObject({ label: 'Comment on Rapid Bay' });
  expect(none.count).toBeUndefined();
  expect(keep).toMatchObject({ icon: 'pin', on: true });
  expect(postActions({ name: 'Rapid Bay', liked: false, pinned: false, tips: 1, send: false })[1]).toMatchObject({ count: 1, label: '1 comment about Rapid Bay' });
});

test('comments go to the post itself, or to one about the same place, or nowhere', () => {
  const a = { id: 'a', place: { id: 'bay' } }, b = { id: 'b', place: { id: 'bay' } };
  expect(commentsFor({ placeId: 'bay', post: b }, [a, b])).toBe(b);
  expect(commentsFor({ placeId: 'bay', post: null }, [a, b])).toBe(a);
  expect(commentsFor({ placeId: 'cove', post: null }, [a, b])).toBeNull();
});

test('turning it over: the button says in words what is on the other side, there and back', () => {
  expect(turnButton(false, 'Rapid Bay')).toMatchObject({ word: 'Map', label: 'Turn over to the map of Rapid Bay' });
  expect(turnButton(true, 'Rapid Bay')).toMatchObject({ word: 'Photo', label: 'Turn over to the photo of Rapid Bay' });
});

test('the card takes them from here, with nothing left out for some posts, and says the word on the button', () => {
  const s = readFileSync('src/components/FeedCard.tsx', 'utf8');
  expect(s).toMatch(/acts\.map\(/);
  expect(s).toMatch(/\{other\.word\}<\/T>/);
  expect(s).not.toMatch(/mine \? null/);
});
