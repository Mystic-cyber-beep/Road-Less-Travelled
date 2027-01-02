import { isSecret, keptLine } from './postWords';
import { LonLat } from './geo';
import { PlaceKind } from './places';
import * as C from './communityPosts';

/**
 * Photo of the week: one beautiful, real, credited photo of an actual public place for the Home
 * hero, chosen for a calendar week (ISO week, Monday to Sunday on the phone's clock).
 *
 * Two kinds of photo, always labelled as such:
 *  - editorial: a reviewed, openly licensed Wikimedia Commons photo of the exact place (the app's
 *    curated list), rotating week by week;
 *  - member: an approved community post whose author asked for it to be considered AND confirmed
 *    they have the rights to it, which a moderator picked for the week.
 *
 * Who picks is one rule, WHO_PICKS below. Whatever it says, a person has always looked at the post first and
 * its author has always agreed. A post that is withdrawn, rejected, hidden after reports, or whose consent is
 * taken back is never shown, even if it was picked, and somebody who blocked its author sees another photo.
 * A region filter shows that region's photo, else its country's, else the global editorial one,
 * and says which region it is. The same photo is never shown two weeks running for the same
 * region. Nothing here knows where the phone is.
 */

export type SpotlightKind = 'editorial' | 'member';

/** Areas a photo can be featured for. bbox is [west, south, east, north]. */
export interface SpotlightRegion { id: string; name: string; /** as you would write it after a place's name */ where: string; country: string; bbox: [number, number, number, number] }
export const COUNTRIES: Record<string, string> = { AU: 'Australia', ID: 'Indonesia', NZ: 'New Zealand' };
/** The catalogue's regions (tools/catalogue/regions.json) plus the New Zealand pilot. */
export const SPOTLIGHT_REGIONS: SpotlightRegion[] = [
  { id: 'adelaide', name: 'Adelaide & the coast', where: 'Adelaide, SA', country: 'AU', bbox: [138.45, -35.10, 138.66, -34.70] },
  { id: 'adelaide-hills', name: 'Adelaide Hills', where: 'Adelaide Hills, SA', country: 'AU', bbox: [138.66, -35.15, 139.05, -34.70] },
  { id: 'fleurieu', name: 'Fleurieu Peninsula', where: 'Fleurieu Peninsula, SA', country: 'AU', bbox: [138.10, -35.70, 139.00, -35.10] },
  { id: 'barossa', name: 'Barossa & Gawler', where: 'Barossa, SA', country: 'AU', bbox: [138.65, -34.70, 139.20, -34.35] },
  { id: 'clare', name: 'Clare Valley & Mid North', where: 'Clare Valley, SA', country: 'AU', bbox: [138.30, -34.30, 139.00, -33.40] },
  { id: 'yorke', name: 'Yorke Peninsula', where: 'Yorke Peninsula, SA', country: 'AU', bbox: [136.80, -35.35, 138.10, -33.80] },
  { id: 'kangaroo-island', name: 'Kangaroo Island', where: 'Kangaroo Island, SA', country: 'AU', bbox: [136.50, -36.10, 138.15, -35.55] },
  { id: 'murray', name: 'Murray River & Riverland', where: 'Murray River, SA', country: 'AU', bbox: [139.20, -35.40, 140.95, -33.95] },
  { id: 'limestone-coast', name: 'Limestone Coast', where: 'Limestone Coast, SA', country: 'AU', bbox: [139.60, -38.10, 141.00, -36.30] },
  { id: 'flinders', name: 'Flinders Ranges', where: 'Flinders Ranges, SA', country: 'AU', bbox: [137.80, -32.80, 139.30, -30.50] },
  { id: 'eyre', name: 'Eyre Peninsula', where: 'Eyre Peninsula, SA', country: 'AU', bbox: [134.50, -35.00, 137.00, -32.40] },
  { id: 'vic-yarra', name: 'Yarra Valley & Dandenongs', where: 'Yarra Valley, VIC', country: 'AU', bbox: [145.25, -37.95, 145.65, -37.60] },
  { id: 'vic-great-ocean-road', name: 'Great Ocean Road', where: 'Great Ocean Road, VIC', country: 'AU', bbox: [143.30, -38.85, 144.30, -38.30] },
  { id: 'bali', name: 'Bali', where: 'Bali, Indonesia', country: 'ID', bbox: [114.40, -8.90, 115.75, -8.05] },
  { id: 'nz-south-island', name: 'South Island, New Zealand', where: 'South Island, New Zealand', country: 'NZ', bbox: [166.0, -47.5, 174.5, -40.4] },
];

/** The featured region of a public place (by where the place is, never by where anyone is). */
export function regionAt([lon, lat]: LonLat): SpotlightRegion | null {
  // the smallest box that holds it, so an inner region wins over a wide one
  let best: SpotlightRegion | null = null;
  let area = Infinity;
  for (const r of SPOTLIGHT_REGIONS) {
    const [w, s, e, n] = r.bbox;
    if (lon < w || lon > e || lat < s || lat > n) continue;
    const a = (e - w) * (n - s);
    if (a < area) { best = r; area = a; }
  }
  return best;
}

/** "Henley Beach, Adelaide, SA": where a featured photo was taken, in the words you would write on it. */
export function whereLine(place: { id?: string; name: string; lonlat: LonLat }): string {
  const r = regionAt(place.lonlat);
  if (isSecret(place)) return `${place.name}, ${keptLine(r?.where ?? '', place.name)}`;
  if (!r) return place.name;
  const parts = r.where.split(', ');
  // "Kangaroo Island, SA" rather than "Seal Bay Kangaroo Island, Kangaroo Island, SA"
  return [place.name, ...parts.filter((x) => !place.name.toLowerCase().includes(x.toLowerCase()))].join(', ');
}

/** A photo that could be featured. `key` is the photo itself: the same key is the same picture. */
export interface SpotlightCandidate {
  key: string;
  kind: SpotlightKind;
  uri?: string; // remote or local image
  asset?: number; // bundled image (works offline)
  place: { id: string; name: string; lonlat: LonLat; kind: PlaceKind | 'area' };
  author: string;
  licence: string;
  licenceUrl?: string;
  link?: string; // the photo's own page (Commons) when there is one
  caption?: string; // a line about the place (editorial) or the member's story
  /** wider than tall: preferred for the hero */
  landscape?: boolean;
  postId?: string; // member photos
  /** member photos: the explorer name of who shared it */
  sharedBy?: string;
  /** member photos: the person is one of the test Feed's made-up people, which has to be said */
  pretend?: boolean;
}

export interface Spotlight extends SpotlightCandidate {
  /** "Photo: Jane Doe, CC BY-SA 4.0, via Wikimedia Commons" or "Photo: Explorer A · member photo" */
  credit: string;
  region: string | null;
  country: string | null;
  /** shown on the hero: "Featured: Fleurieu Peninsula" */
  regionLabel: string;
  /** which level answered: the asked region, its country, or the whole world */
  scope: 'region' | 'country' | 'global';
  weekKey: string;
  /** end of the week (ms): a new photo after this */
  expiresAt: number;
}

/* ---------- weeks ---------- */

/** ISO week of a moment on the phone's clock: "2026-W52". */
export function weekKey(now: number | Date = Date.now()): string {
  const d = new Date(typeof now === 'number' ? now : now.getTime());
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dow = (day.getDay() + 6) % 7; // Monday 0
  day.setDate(day.getDate() - dow + 3); // the Thursday of this week decides the year
  const year = day.getFullYear();
  const jan4 = new Date(year, 0, 4);
  const week = 1 + Math.round(((day.getTime() - jan4.getTime()) / 86_400_000 - 3 + ((jan4.getDay() + 6) % 7)) / 7);
  return `${year}-W${String(week).padStart(2, '0')}`;
}
/** When this week ends (next Monday 00:00 on the phone's clock). */
export function weekEnds(now: number | Date = Date.now()): number {
  const d = new Date(typeof now === 'number' ? now : now.getTime());
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  day.setDate(day.getDate() + (7 - ((day.getDay() + 6) % 7)));
  return day.getTime();
}
/** A running week number (weeks since 5 Jan 1970, a Monday), for rotating. */
export function weekIndex(now: number | Date = Date.now()): number {
  const d = new Date(typeof now === 'number' ? now : now.getTime());
  const day = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.floor((day / 86_400_000 - 4) / 7);
}
/** The week key `n` weeks from `key`'s week. */
export function shiftWeek(key: string, n: number): string {
  const m = /^(\d{4})-W(\d{2})$/.exec(key);
  if (!m) return key;
  // the Monday of ISO week 1, then n weeks on
  const jan4 = new Date(Number(m[1]), 0, 4);
  const monday = new Date(jan4);
  monday.setDate(jan4.getDate() - ((jan4.getDay() + 6) % 7) + (Number(m[2]) - 1 + n) * 7 + 2); // Wednesday: safe from DST edges
  return weekKey(monday);
}

/**
 * Weeks whose photo of ours Kara chose (2 January 2027: "Second Valley"). A member's photo picked by hand still comes first, and every other
 * week turns over by itself. The week it was asked for in ends a day later, before a version with it can be on anybody's phone: so the next one too.
 */
export const KARAS_WEEKS: Record<string, string> = { '2026-W53': 'editorial:second-valley', '2027-W01': 'editorial:second-valley' };

/* ---------- moderation state (the on-phone test backend keeps this) ---------- */

/** A scope is a region id, a country code ("country:AU") or "global". */
export type Scope = string;
export const scopeOf = (region: SpotlightRegion | null, level: 'region' | 'country' | 'global'): Scope | null =>
  level === 'global' ? 'global' : !region ? null : level === 'country' ? `country:${region.country}` : region.id;

export interface FeatureConsent { feature: boolean; rights: boolean; at: number }
export interface Selection { weekKey: string; scope: Scope; postId: string; by: 'moderator' | 'rule'; at: number; removed?: { at: number; note?: string } }
export interface SpotlightState {
  /** the author's choices for each post (also accepted from the post itself: featureConsent + rightsConfirmed) */
  consents: Record<string, FeatureConsent>;
  selections: Selection[];
  /** what was actually shown, per week and scope, so a photo isn't shown two weeks running */
  shown: { weekKey: string; scope: Scope; key: string }[];
}
export const EMPTY_SPOTLIGHT: SpotlightState = { consents: {}, selections: [], shown: [] };

export class SpotlightError extends Error {}

type Post = C.StoredPost & { featureConsent?: boolean; rightsConfirmed?: boolean };

export function consentFor(s: SpotlightState, p: Post): boolean {
  const c = s.consents[p.id];
  if (c) return c.feature && c.rights;
  return p.featureConsent === true && p.rightsConfirmed === true;
}

/** The author asks for (or stops asking for) a post to be considered. Taking it back removes it at once. */
export function setConsent(s: SpotlightState, community: C.CommunityState, who: C.AccountId, postId: string, feature: boolean, rights: boolean, now = Date.now()): SpotlightState {
  const p = community.posts.find((x) => x.id === postId);
  if (!p || p.account !== who) throw new SpotlightError('Only the author can choose whether a post is featured');
  return { ...s, consents: { ...s.consents, [postId]: { feature, rights, at: now } } };
}

/**
 * Why a post can't be featured, in plain words (empty when it can): it must be approved, have
 * the author's two confirmations, a photo of its own, and not be reported.
 */
export function ineligibility(s: SpotlightState, community: C.CommunityState, postId: string): string[] {
  const p = community.posts.find((x) => x.id === postId) as Post | undefined;
  if (!p) return ['The post was withdrawn'];
  const out: string[] = [];
  if (p.status !== 'approved') out.push(p.status === 'pending' ? 'Not approved yet' : p.status === 'hidden' ? 'Hidden after reports' : 'Not approved');
  const c = s.consents[p.id];
  const feature = c ? c.feature : p.featureConsent === true;
  const rights = c ? c.rights : p.rightsConfirmed === true;
  if (!feature) out.push('The author didn’t ask for it to be featured');
  if (!rights) out.push('The author didn’t confirm the rights to the photo');
  if (!p.photo) out.push('It has no photo');
  if (community.reports.some((r) => r.post === p.id)) out.push('It has been reported');
  return out;
}
export const eligible = (s: SpotlightState, community: C.CommunityState, postId: string) => ineligibility(s, community, postId).length === 0;

/** Approved, consented posts a moderator could pick from. */
export function eligiblePosts(s: SpotlightState, community: C.CommunityState): C.StoredPost[] {
  return community.posts.filter((p) => eligible(s, community, p.id));
}

/* ---------- who picks ---------- */

/**
 *  - 'we-pick': we choose from every photo that may be shown, newest first;
 *  - 'we-pick-from-loved': we choose from the few that other people love most (all of them while none has been loved);
 *  - 'most-loved': the most loved one takes the week by itself.
 * TO CHANGE WHO PICKS, CHANGE THIS ONE LINE. Nothing else in the app decides it.
 */
export type WhoPicks = 'we-pick' | 'we-pick-from-loved' | 'most-loved';
export const WHO_PICKS: WhoPicks = 'we-pick-from-loved';
export const SHORTLIST = 10;

/** How many other people love a post: its author's own heart doesn't count. */
export const lovedBy = (community: C.CommunityState, p: Pick<C.StoredPost, 'id' | 'account'>) => (community.appreciations[p.id] ?? []).filter((a) => a !== p.account).length;

/** The photos to pick this week's from, best first. One that has already had a week on everybody's Home has had its turn. */
export function shortlist(s: SpotlightState, community: C.CommunityState, now = Date.now(), rule: WhoPicks = WHO_PICKS): C.StoredPost[] {
  const week = weekKey(now);
  const had = new Set(s.selections.filter((x) => x.scope === 'global' && x.weekKey !== week && !x.removed).map((x) => x.postId));
  const can = eligiblePosts(s, community).filter((p) => !had.has(p.id)).sort((a, b) => b.createdAt - a.createdAt);
  if (rule === 'we-pick') return can;
  const loved = can.filter((p) => lovedBy(community, p) > 0).sort((a, b) => lovedBy(community, b) - lovedBy(community, a));
  return rule === 'most-loved' ? loved : (loved.length ? loved : can).slice(0, SHORTLIST);
}

/** When the rule picks by itself: fills a week nobody has filled, once, so the photo stays the same until Monday. Otherwise changes nothing. */
export function fillWeek(s: SpotlightState, community: C.CommunityState, now = Date.now(), rule: WhoPicks = WHO_PICKS): SpotlightState {
  if (rule !== 'most-loved') return s;
  const week = weekKey(now);
  if (s.selections.some((x) => x.weekKey === week && x.scope === 'global')) return s; // taken down or withdrawn: one of ours until Monday
  const p = shortlist(s, community, now, rule).find((x) => !s.selections.some((y) => y.postId === x.id && y.scope === 'global')); // never one we took down
  return p ? { ...s, selections: [...s.selections, { weekKey: week, scope: 'global', postId: p.id, by: 'rule', at: now }] } : s;
}

/** The featured region of a post: the region it was tagged with, else where its public place is. */
export function postRegion(p: Pick<Post, 'place'> & { region?: unknown }): SpotlightRegion | null {
  // an older spotlight region id; the feed's structured region (country → admin) falls back to the place
  const tagged = typeof p.region === 'string' ? SPOTLIGHT_REGIONS.find((r) => r.id === p.region) : null;
  return tagged ?? regionAt(p.place.lonlat);
}

const active = (s: SpotlightState, week: string, scope: Scope) => s.selections.find((x) => x.weekKey === week && x.scope === scope && !x.removed);

/**
 * A moderator picks an eligible post as the photo of `week` for `scope` (its region by default).
 * The same post can't be picked for the week before or after in the same scope.
 */
export function selectForWeek(s: SpotlightState, community: C.CommunityState, who: C.Actor, postId: string, week: string, scope?: Scope, now = Date.now()): SpotlightState {
  if (who !== 'moderator') throw new SpotlightError('Only a moderator can pick the photo of the week');
  const why = ineligibility(s, community, postId);
  if (why.length) throw new SpotlightError(`Can’t feature this post: ${why[0].toLowerCase()}`);
  const p = community.posts.find((x) => x.id === postId)!;
  const sc = scope ?? postRegion(p)?.id ?? 'global';
  if (!/^(global|country:[A-Z]{2})$/.test(sc) && !SPOTLIGHT_REGIONS.some((r) => r.id === sc)) throw new SpotlightError('Unknown region');
  const key = `member:${postId}`;
  for (const w of [shiftWeek(week, -1), shiftWeek(week, 1)]) {
    if (active(s, w, sc)?.postId === postId || s.shown.some((x) => x.weekKey === w && x.scope === sc && x.key === key)) {
      throw new SpotlightError('This photo is featured the week before or after: pick another so the photo changes each week');
    }
  }
  const selections = s.selections.map((x) => (x.weekKey === week && x.scope === sc && !x.removed ? { ...x, removed: { at: now, note: 'Replaced' } } : x));
  return { ...s, selections: [...selections, { weekKey: week, scope: sc, postId, by: 'moderator', at: now }] };
}

/** A moderator takes a pick down (the week falls back to the editorial photo). */
export function removeSelection(s: SpotlightState, who: C.Actor, week: string, scope: Scope, note?: string, now = Date.now()): SpotlightState {
  if (who !== 'moderator') throw new SpotlightError('Only a moderator can remove the photo of the week');
  return { ...s, selections: s.selections.map((x) => (x.weekKey === week && x.scope === scope && !x.removed ? { ...x, removed: { at: now, ...(note ? { note: note.slice(0, 200) } : {}) } } : x)) };
}

/** Remember what was shown this week (kept for 12 weeks). */
export function noteShown(s: SpotlightState, sp: Pick<Spotlight, 'weekKey' | 'key'>, scope: Scope): SpotlightState {
  if (s.shown.some((x) => x.weekKey === sp.weekKey && x.scope === scope)) return s;
  const keep = s.shown.filter((x) => x.weekKey >= shiftWeek(sp.weekKey, -12));
  return { ...s, shown: [...keep, { weekKey: sp.weekKey, scope, key: sp.key }] };
}

/* ---------- choosing the week's photo ---------- */

/** "Photo: Jane Doe, CC BY-SA 4.0, via Wikimedia Commons" / "Photo: Explorer A · member photo". */
export function creditOf(c: SpotlightCandidate): string {
  if (c.kind === 'member') {
    return c.sharedBy && c.author !== c.sharedBy ? `Photo: ${c.author}, ${c.licence} · shared by ${c.sharedBy}` : `Photo: ${c.author} · member photo`;
  }
  return `Photo: ${c.author}, ${c.licence}, via Wikimedia Commons`;
}

/** A post's picture for the hero; a test post that reused the place's reviewed photo keeps that photo's own credit. */
export interface PostImage { uri?: string; asset?: number; author?: string; licence?: string; licenceUrl?: string; link?: string }

/** A member post as a featured photo (the caller resolves the post's picture). */
export function memberCandidate(p: C.StoredPost, image: PostImage): SpotlightCandidate {
  const { author, licence, licenceUrl, link, ...img } = image;
  return {
    key: `member:${p.id}`, kind: 'member', ...img, postId: p.id, sharedBy: p.authorName,
    ...(p.test || /\(test\)$/i.test(p.authorName) ? { pretend: true } : {}),
    place: { id: p.place.id, name: p.place.name, lonlat: p.place.lonlat, kind: p.place.kind },
    author: author ?? p.authorName, licence: licence ?? 'Shared by the member for featuring in the app',
    ...(licenceUrl ? { licenceUrl } : {}), ...(link ? { link } : {}), caption: p.caption,
  };
}

const hash = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };

/**
 * This week's editorial photo for a scope: rotates one step a week through the pool (landscape
 * photos first), never last week's photo, never one in `avoid`.
 */
export function rotateEditorial(pool: SpotlightCandidate[], week: string, scope: Scope, avoid: Set<string>): SpotlightCandidate | null {
  if (!pool.length) return null;
  const sorted = [...pool].sort((a, b) => Number(!!b.landscape) - Number(!!a.landscape) || (a.key < b.key ? -1 : 1));
  // landscape photos only, when there are enough to rotate through
  const list = sorted.filter((c) => c.landscape).length >= 2 ? sorted.filter((c) => c.landscape) : sorted;
  const n = list.length;
  const idx = weekNumberOf(week);
  const start = (idx + hash(scope)) % n;
  for (let i = 0; i < n; i++) {
    const c = list[(start + i) % n];
    if (!avoid.has(c.key)) return c;
  }
  return n === 1 ? list[0] : null; // a single photo is better than none, even twice running
}
function weekNumberOf(key: string): number {
  const m = /^(\d{4})-W(\d{2})$/.exec(key);
  return m ? Number(m[1]) * 53 + Number(m[2]) : 0;
}

export interface ChooseInput {
  editorial: SpotlightCandidate[];
  community: C.CommunityState;
  state: SpotlightState;
  /** the region asked for (a region id or a country code); nothing for the global photo */
  region?: string | null;
  now?: number;
  /** who is looking: they never see a photo by somebody they blocked */
  viewer?: C.AccountId | null;
  /** a post's own photo for the hero (test posts may reuse the place's bundled photo) */
  imageOf: (p: C.StoredPost) => PostImage | null;
}

/**
 * The photo of the week: for the asked region, then its country, then the whole world, a
 * moderator's pick that is still eligible, else the editorial rotation for that level.
 * The same photo as last week (in the same scope) is skipped.
 */
export function chooseSpotlight(i: ChooseInput): Spotlight | null {
  const now = i.now ?? Date.now();
  const week = weekKey(now);
  const prevWeek = shiftWeek(week, -1);
  const asked = i.region ? SPOTLIGHT_REGIONS.find((r) => r.id === i.region) ?? null : null;
  const askedCountry = asked?.country ?? (i.region && COUNTRIES[i.region] ? i.region : null);
  const levels: { scope: Scope; level: Spotlight['scope']; inScope: (c: SpotlightCandidate) => boolean }[] = [];
  if (asked) levels.push({ scope: asked.id, level: 'region', inScope: (c) => regionAt(c.place.lonlat)?.id === asked.id });
  if (askedCountry) levels.push({ scope: `country:${askedCountry}`, level: 'country', inScope: (c) => regionAt(c.place.lonlat)?.country === askedCountry });
  levels.push({ scope: 'global', level: 'global', inScope: () => true });

  const blocked = new Set(i.viewer ? i.community.blocks[i.viewer] ?? [] : []);
  for (const lv of levels) {
    const last = new Set<string>(i.state.shown.filter((x) => x.weekKey === prevWeek && x.scope === lv.scope).map((x) => x.key));
    const pick = active(i.state, week, lv.scope);
    if (pick && eligible(i.state, i.community, pick.postId)) {
      const p = i.community.posts.find((x) => x.id === pick.postId)!;
      const img = i.imageOf(p);
      if (img && (img.uri || img.asset != null) && !blocked.has(p.authorPublicId) && !last.has(`member:${p.id}`)) return finish(memberCandidate(p, img), lv.level, week, now);
    }
    const ours = i.editorial.filter(lv.inScope), chosen = ours.find((c) => c.key === KARAS_WEEKS[week]);
    if (chosen && lv.level !== 'region') return finish(chosen, lv.level, week, now);
    const hadAt = (w: string) => (KARAS_WEEKS[w] ? [KARAS_WEEKS[w]] : []), prevEditorial = rotateEditorial(ours, prevWeek, lv.scope, new Set(hadAt(shiftWeek(prevWeek, -1))));
    const avoid = new Set<string>([...last, ...(prevEditorial && !i.state.shown.some((x) => x.weekKey === prevWeek && x.scope === lv.scope) ? [prevEditorial.key] : []), ...hadAt(prevWeek)]);
    const ed = rotateEditorial(ours, week, lv.scope, avoid);
    if (ed) return finish(ed, lv.level, week, now);
  }
  return null;
}

function finish(c: SpotlightCandidate, level: Spotlight['scope'], week: string, now: number): Spotlight {
  const r = regionAt(c.place.lonlat);
  const where = r ? (r.country === 'AU' ? r.name : r.name.includes(COUNTRIES[r.country]) ? r.name : `${r.name}, ${COUNTRIES[r.country]}`) : null;
  return {
    ...c, credit: creditOf(c), region: r?.id ?? null, country: r?.country ?? null,
    regionLabel: level === 'global' ? `Photo of the week${where ? ` · ${where}` : ''}` : `Featured: ${where ?? 'this region'}`,
    scope: level, weekKey: week, expiresAt: weekEnds(now),
  };
}

/** Posts picked as everybody's Photo of the week, now or in an earlier week, for as long as their owner is still happy with it. */
export function featuredPosts(s: SpotlightState, community: C.CommunityState, now = Date.now()): Set<string> {
  const week = weekKey(now);
  return new Set(s.selections.filter((x) => !x.removed && x.scope === 'global' && x.weekKey <= week && eligible(s, community, x.postId)).map((x) => x.postId));
}
