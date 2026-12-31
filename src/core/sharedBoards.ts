import type { AccountId } from './communityPosts';
import { Pin, PinPlace, isPublic, isPublicPin, samePinPlace } from './pins';

/**
 * Shared adventure boards, TEST MODE: a board two known people plan together (a day out with the
 * kids, a Bali trip with a friend). Runs on this phone with the two throwaway test accounts from
 * core/communityPosts.ts; nothing leaves the phone and no other device is involved.
 *
 * Privacy by construction: a shared pin is only a PUBLIC place (id, name, kind, coordinates of the
 * public place) or a shared route id, plus who added it. A private board's dates, start
 * (hotel/accommodation), notes, visited marks, photos from your phone and itinerary are never
 * copied, and nothing from Journeys (recorded history, home, work, current location) is ever read.
 *
 * Roles: owner (invite, revoke, rename, remove any pin), editor (add pins, remove their own),
 * viewer (look, and copy pins into their own boards). An invite must be accepted.
 */
export type Role = 'owner' | 'editor' | 'viewer';
export interface SharedPin { id: string; place: Pick<PinPlace, 'id' | 'name' | 'kind' | 'lonlat' | 'aliases' | 'wikidata'>; routeId?: string; title?: string; addedBy: AccountId; addedAt: number }
export interface SharedBoard { id: string; name: string; owner: AccountId; members: { account: AccountId; role: Role }[]; invites: { account: AccountId; role: Exclude<Role, 'owner'> }[]; pins: SharedPin[]; createdAt: number }
export interface SharedState { boards: SharedBoard[] }
export const EMPTY_SHARED: SharedState = { boards: [] };

export class ShareError extends Error {}

export const roleOf = (b: SharedBoard, who: AccountId): Role | null => b.members.find((m) => m.account === who)?.role ?? null;
const must = (s: SharedState, id: string) => { const b = s.boards.find((x) => x.id === id); if (!b) throw new ShareError('That board is no longer shared'); return b; };
const put = (s: SharedState, b: SharedBoard): SharedState => ({ boards: s.boards.map((x) => (x.id === b.id ? b : x)) });

/** Only the public facts of a pin: never notes, visits, photos on the phone, dates or itinerary. Somebody's own spot is refused. */
export function publicPin(p: Pin, by: AccountId, id: string, now: number): SharedPin {
  if (!isPublicPin(p)) throw new ShareError('That’s your own spot: only public places can be shared');
  const { id: pid, name, kind, lonlat, wikidata } = p.place, aliases = p.place.aliases?.filter((id) => isPublic({ id }));
  return {
    id, addedBy: by, addedAt: now,
    place: { id: pid, name, kind, lonlat: [lonlat[0], lonlat[1]], ...(aliases?.length ? { aliases: [...aliases] } : {}), ...(wikidata ? { wikidata } : {}) },
    ...(p.origin === 'route' && p.routeId ? { routeId: p.routeId, title: p.title ?? undefined } : {}),
  };
}

const sameShared = (a: SharedPin, b: SharedPin) => (a.routeId || b.routeId ? a.routeId === b.routeId : samePinPlace(a.place as PinPlace, b.place as PinPlace));

export function createShared(s: SharedState, owner: AccountId, name: string, id: string, now: number): SharedState {
  const n = name.trim();
  if (n.length < 1 || n.length > 60) throw new ShareError('Give the board a name (up to 60 characters)');
  return { boards: [...s.boards, { id, name: n, owner, members: [{ account: owner, role: 'owner' }], invites: [], pins: [], createdAt: now }] };
}

export function invite(s: SharedState, by: AccountId, boardId: string, who: AccountId, role: Exclude<Role, 'owner'>): SharedState {
  const b = must(s, boardId);
  if (roleOf(b, by) !== 'owner') throw new ShareError('Only the board’s owner can invite people');
  if (roleOf(b, who)) throw new ShareError('Already on this board');
  return put(s, { ...b, invites: [...b.invites.filter((i) => i.account !== who), { account: who, role }] });
}

export function accept(s: SharedState, who: AccountId, boardId: string): SharedState {
  const b = must(s, boardId);
  const inv = b.invites.find((i) => i.account === who);
  if (!inv) throw new ShareError('No invitation to this board');
  return put(s, { ...b, invites: b.invites.filter((i) => i.account !== who), members: [...b.members, { account: who, role: inv.role }] });
}

export function decline(s: SharedState, who: AccountId, boardId: string): SharedState {
  const b = must(s, boardId);
  return put(s, { ...b, invites: b.invites.filter((i) => i.account !== who) });
}

/** The owner takes someone off the board (their pins stay, credited to them). */
export function revoke(s: SharedState, by: AccountId, boardId: string, who: AccountId): SharedState {
  const b = must(s, boardId);
  if (roleOf(b, by) !== 'owner') throw new ShareError('Only the board’s owner can remove people');
  if (who === b.owner) throw new ShareError('The owner can’t be removed');
  return put(s, { ...b, members: b.members.filter((m) => m.account !== who), invites: b.invites.filter((i) => i.account !== who) });
}

export function leave(s: SharedState, who: AccountId, boardId: string): SharedState {
  const b = must(s, boardId);
  if (who === b.owner) return { boards: s.boards.filter((x) => x.id !== boardId) }; // the owner leaving ends the board
  return put(s, { ...b, members: b.members.filter((m) => m.account !== who) });
}

/** Boards someone can see (member) and invitations waiting for them. */
export const boardsFor = (s: SharedState, who: AccountId) => s.boards.filter((b) => roleOf(b, who));
export const invitesFor = (s: SharedState, who: AccountId) => s.boards.filter((b) => b.invites.some((i) => i.account === who));

/**
 * Add pins (owner or editor). A place already on the board (same id, alias or canonical place)
 * isn't added twice; the first person to add it stays credited. Returns how many were new.
 */
export function addPins(s: SharedState, by: AccountId, boardId: string, pins: SharedPin[]): { state: SharedState; added: number } {
  const b = must(s, boardId);
  const r = roleOf(b, by);
  if (r !== 'owner' && r !== 'editor') throw new ShareError('Viewers can look and copy pins, but not add them');
  const next = [...b.pins];
  let added = 0;
  for (const p of pins) {
    if (next.some((x) => sameShared(x, p))) continue;
    next.push({ ...p, addedBy: by });
    added++;
  }
  return { state: put(s, { ...b, pins: next }), added };
}

export function removePin(s: SharedState, by: AccountId, boardId: string, pinId: string): SharedState {
  const b = must(s, boardId);
  const p = b.pins.find((x) => x.id === pinId);
  if (!p) return s;
  const r = roleOf(b, by);
  if (!(r === 'owner' || (r === 'editor' && p.addedBy === by))) throw new ShareError('You can remove only the pins you added');
  return put(s, { ...b, pins: b.pins.filter((x) => x.id !== pinId) });
}

/**
 * Merge selected pins from one shared board into another (you must be able to see the first and
 * add to the second). Canonical duplicates are skipped; contributors are kept.
 */
export function mergeSelected(s: SharedState, by: AccountId, fromId: string, toId: string, pinIds: string[]): { state: SharedState; added: number } {
  const from = must(s, fromId);
  if (!roleOf(from, by)) throw new ShareError('You can’t see that board');
  const chosen = from.pins.filter((p) => pinIds.includes(p.id));
  const to = must(s, toId);
  const r = roleOf(to, by);
  if (r !== 'owner' && r !== 'editor') throw new ShareError('Viewers can’t add pins to this board');
  const next = [...to.pins];
  let added = 0;
  for (const p of chosen) {
    if (next.some((x) => sameShared(x, p))) continue;
    next.push(p); // keeps who first added it
    added++;
  }
  return { state: put(s, { ...to, pins: next }), added };
}
