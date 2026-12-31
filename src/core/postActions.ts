/**
 * What is under every photo in the Feed. The same four, in the same order, whoever posted it and whatever it is, so
 * nobody has to look for them: a heart, comments, a pin, and (test builds) sending it as a postcard. None is ever left
 * out: a place nobody has posted about yet has a comment button too, and pressing it says so (commentsFor below).
 * A post by a person has one more, last: the sheet to report it, block them, or take your own down.
 */
export interface PostState { name: string; liked: boolean; pinned: boolean; tips: number; send: boolean; /** a post by a person, which can be reported, or taken down when it is your own */ more?: boolean }
export interface PostAction { id: 'love' | 'comment' | 'keep' | 'send' | 'more'; icon: 'heart' | 'heart-outline' | 'chatbubble-outline' | 'pin' | 'pin-outline' | 'paper-plane-outline' | 'ellipsis-horizontal'; on: boolean; label: string; count?: number }

export function postActions(p: PostState): PostAction[] {
  return [
    { id: 'love', icon: p.liked ? 'heart' : 'heart-outline', on: p.liked, label: p.liked ? `You love ${p.name}. Tap to take it back` : `Love ${p.name}` },
    { id: 'comment', icon: 'chatbubble-outline', on: false, label: p.tips ? `${p.tips} ${p.tips === 1 ? 'comment' : 'comments'} about ${p.name}` : `Comment on ${p.name}`, ...(p.tips ? { count: p.tips } : {}) },
    { id: 'keep', icon: p.pinned ? 'pin' : 'pin-outline', on: p.pinned, label: p.pinned ? `${p.name} is pinned. Change boards` : `Save ${p.name} to your pins` },
    ...(p.send ? [{ id: 'send' as const, icon: 'paper-plane-outline' as const, on: false, label: `Send a postcard of ${p.name}` }] : []),
    ...(p.more ? [{ id: 'more' as const, icon: 'ellipsis-horizontal' as const, on: false, label: `More about ${p.name}` }] : []),
  ];
}

/** Comments belong to somebody's post. A place of its own opens the newest post about it, if there is one; null says there is none. */
export function commentsFor<P extends { id: string; place: { id: string } }>(s: { placeId: string; post: P | null }, feed: P[]): P | null {
  return s.post ?? feed.find((p) => p.place.id === s.placeId) ?? null;
}

/** The button that turns a print over always says what is on the other side. */
export const turnButton = (turned: boolean, name: string) => (turned
  ? { word: 'Photo', icon: 'image-outline' as const, label: `Turn over to the photo of ${name}` }
  : { word: 'Map', icon: 'map-outline' as const, label: `Turn over to the map of ${name}` });
