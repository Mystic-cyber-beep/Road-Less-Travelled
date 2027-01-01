import { KEPT, isSecret } from './postWords';
import * as C from './communityPosts';

/**
 * "Happy for Road Less Travelled to share this on our Instagram and other social pages?" A choice of its own, off until somebody
 * turns it on, for one postcard at a time. It is never part of posting, or of Photo of the week, and saying no changes nothing.
 *
 * What is kept is what was agreed: the words they read (their version), when, for exactly which picture and words, and the name they
 * asked for. If the photo, the words, the place or the map on the postcard change, that yes no longer counts. Nothing here posts
 * anything anywhere: a person at Road Less Travelled does that by hand, from the list in `toShare`.
 */
export const SOCIAL_VERSION = '2026-12-31';
export const SOCIAL_WORDS = {
  ask: 'Happy for Road Less Travelled to share this on our Instagram and other social pages?',
  what: 'People there would see your photo, your words, the place and the little map on your postcard. Your name only if you choose it below. Never the day, or where you started and finished.',
  adult: 'I’m 18 or over, and so is everyone you’d recognise. They’ve all said yes to this too',
  back: 'Change your mind any time. We’ll take our own post down, but we can’t pull back copies other people have made.',
} as const;
export type ShownName = { kind: 'none' } | { kind: 'first' | 'instagram'; text: string };
export interface SocialYes {
  postId: string; account: C.AccountId;
  /** the version of SOCIAL_WORDS they read, and when they said yes */ version: string; at: number;
  /** the exact postcard they said yes to (`cardKey`) */ picture: string;
  name: ShownName; adult: true;
  /** kept so that a post we put up can still be found after its postcard is gone */ place: string;
  backAt?: number;
  /** Road Less Travelled put it up, and took it down */ upAt?: number; downAt?: number;
}
export interface SocialState { yes: SocialYes[] }
export const NO_SOCIAL: SocialState = { yes: [] };
export class SocialError extends Error {}

/** The postcard as it would be seen: change any of it and this changes. */
export function cardKey(p: Pick<C.StoredPost, 'photo' | 'caption' | 'place' | 'card'>): string {
  const c = p.card, s = JSON.stringify([p.photo ?? '', p.caption, p.place.id, p.place.name, c ? [c.figure, c.tail, c.line, c.way, c.fresh, (c.photos ?? []).map((x) => x.uri)] : 0]);
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const k = s.charCodeAt(i); a = Math.imul(a ^ k, 2654435761); b = Math.imul(b ^ k, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `${s.length.toString(36)}-${(b >>> 0).toString(36)}${(a >>> 0).toString(36)}`;
}
/** The name as it is shown, or what is wrong with it. An Instagram name is only words they typed: there is no sign-in, and we don't check whose it is. */
export function readName(kind: ShownName['kind'], typed: string): { name: ShownName } | { wrong: string } {
  if (kind === 'none') return { name: { kind } };
  const t = typed.trim();
  if (kind === 'first') return /^[\p{L}\p{M}][\p{L}\p{M}'’-]{0,29}$/u.test(t) ? { name: { kind, text: t } } : { wrong: 'Just a first name, please' };
  const at = t.replace(/^@/, '');
  return /^(?!\.)(?!.*\.\.)[A-Za-z0-9._]{1,30}(?<!\.)$/.test(at) ? { name: { kind, text: `@${at}` } } : { wrong: 'Type your Instagram name, like @yourname' };
}
export const creditFor = (n: ShownName) => (n.kind === 'none' ? null : `Photo: ${n.text}`);

const live = (y: SocialYes) => !y.backAt;
/** Their yes for this postcard as it is now, if there is one. */
export const yesFor = (s: SocialState, p: Pick<C.StoredPost, 'id' | 'photo' | 'caption' | 'place' | 'card'>): SocialYes | null =>
  s.yes.find((y) => y.postId === p.id && live(y) && y.picture === cardKey(p)) ?? null;
/** They said yes once, but the postcard has changed since: it has to be asked again. */
export const needsAsking = (s: SocialState, p: Pick<C.StoredPost, 'id' | 'photo' | 'caption' | 'place' | 'card'>) => !yesFor(s, p) && s.yes.some((y) => y.postId === p.id && live(y));

export function sayYes(s: SocialState, community: C.CommunityState, who: C.Actor, postId: string, o: { name: ShownName; adult: boolean }, now = Date.now()): SocialState {
  const p = community.posts.find((x) => x.id === postId);
  if (!p || p.account !== who) throw new SocialError('Only the person who posted it can say yes');
  if (!p.photo) throw new SocialError('There’s no photo on this one');
  if (!o.adult) throw new SocialError('Everyone you’d recognise has to be 18 or over and have said yes');
  const n = o.name.kind === 'none' ? { name: o.name } : readName(o.name.kind, o.name.text);
  if ('wrong' in n) throw new SocialError(n.wrong);
  const y: SocialYes = { postId, account: p.account, version: SOCIAL_VERSION, at: now, picture: cardKey(p), name: n.name, adult: true, place: p.place.name };
  // what we already put up stays on record as it was agreed, and is to come down: the new yes is for the new picture or name
  return { yes: [...s.yes.map((x) => (x.postId === postId && live(x) ? { ...x, backAt: now } : x)).filter((x) => x.upAt || x.postId !== postId), y] };
}
/** Taken back: at once, no questions. If we never put it up, nothing is kept. */
export function takeBack(s: SocialState, who: C.Actor, postId: string, now = Date.now()): SocialState {
  return { yes: s.yes.flatMap((y) => (y.postId !== postId || y.account !== who || y.backAt ? [y] : y.upAt && !y.downAt ? [{ ...y, backAt: now }] : [])) };
}

/** Nothing is kept for longer than it is needed: not a yes we never used for a postcard that is gone, nor one we have taken down. */
export const tidy = (s: SocialState, community: C.CommunityState): SocialState => ({ yes: s.yes.filter((y) => !y.downAt && (y.upAt || (live(y) && community.posts.some((p) => p.id === y.postId)))) });

export interface ToShare { yes: SocialYes; post: C.StoredPost | null; key: string; /** why it has to come down */ why?: string }
const keyOf = (y: SocialYes) => `${y.postId}:${y.at}`;
/** For Road Less Travelled only: what may be put up, what is up, and what must be taken down first of all. */
export function toShare(s: SocialState, community: C.CommunityState, who: C.Actor): { down: ToShare[]; ready: ToShare[]; up: ToShare[] } {
  const out = { down: [] as ToShare[], ready: [] as ToShare[], up: [] as ToShare[] };
  if (who !== 'moderator') return out;
  for (const y of s.yes) {
    if (y.downAt) continue;
    const post = C.forShowing(community.posts.find((p) => p.id === y.postId) ?? null), item: ToShare = { yes: y, post, key: keyOf(y) };
    const reported = community.reports.some((r) => r.post === y.postId);
    const why = y.backAt ? 'They changed their mind' : !post ? 'They took the postcard down' : post.status === 'rejected' || post.status === 'hidden' ? 'It’s no longer in the Feed' : cardKey(post) !== y.picture ? 'The postcard has changed since they said yes' : reported ? 'Somebody reported it: look before it stays up' : null;
    if (y.upAt) { if (why) out.down.push({ ...item, why }); else out.up.push(item); }
    else if (!why && post!.status === 'approved') out.ready.push(item);
  }
  out.ready.sort((a, b) => b.yes.at - a.yes.at);
  return out;
}
/** Road Less Travelled says it put one up, or took it down. Only what is still agreed can be put up. */
export function mark(s: SocialState, community: C.CommunityState, who: C.Actor, key: string, what: 'up' | 'down', now = Date.now()): SocialState {
  if (who !== 'moderator') throw new SocialError('Only Road Less Travelled can do that');
  if (what === 'up' && !toShare(s, community, who).ready.some((x) => x.key === key)) throw new SocialError('This one can’t be shared any more');
  return { yes: s.yes.map((y) => (keyOf(y) !== key ? y : what === 'up' ? { ...y, upAt: now } : { ...y, downAt: now })) };
}
/** The words to go with it: what they wrote, the place, and the name they chose. No address and no date. */
export const wordsWith = (x: ToShare) => [x.post?.caption, isSecret(x.post?.place) ? `${x.yes.place}, ${KEPT.toLowerCase()}` : x.yes.place, creditFor(x.yes.name)].filter(Boolean).join('\n');
