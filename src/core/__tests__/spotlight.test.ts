import * as C from '../communityPosts';
import * as S from '../spotlight';

// Wednesdays at noon on the phone's clock, a week apart (mid-week: no time-zone edge)
const wk = (n: number) => new Date(2026, 11, 23 + n * 7, 12).getTime();

const ed = (id: string, lonlat: [number, number], landscape = true): S.SpotlightCandidate => ({
  key: `editorial:${id}`, kind: 'editorial', uri: `https://upload.wikimedia.org/${id}.jpg`,
  place: { id: `curated:${id}`, name: id, lonlat, kind: 'beach' }, author: 'A. Photographer', licence: 'CC BY-SA 4.0', landscape,
});
const FLEURIEU: [number, number] = [138.22, -35.51];
const HILLS: [number, number] = [138.72, -34.9];
const BALI: [number, number] = [115.10, -8.22];
const POOL = [ed('second-valley', FLEURIEU), ed('hindmarsh-falls', [138.58, -35.44]), ed('morialta', HILLS), ed('banyumala', BALI), ed('portrait', HILLS, false)];

function community(opts: { consent?: boolean; rights?: boolean; approve?: boolean } = {}) {
  let s = C.setProfile(C.EMPTY_COMMUNITY, 'explorer-a', 'Coastal Kara');
  s = C.setProfile(s, 'explorer-b', 'Hills Wanderer');
  const r = C.submitPost(s, 'explorer-a', {
    place: { id: 'osm:w1', name: 'Second Valley', kind: 'beach', lonlat: FLEURIEU, verified: true },
    caption: 'Clear water and rock pools by the little jetty.', photo: 'file:///kept/p1.jpg', consentPublic: true, consentRoute: false,
  }, wk(0));
  s = r.state;
  if (opts.approve !== false) s = C.moderate(s, 'moderator', r.post.id, 'approved');
  let sp = S.EMPTY_SPOTLIGHT;
  if (opts.consent !== false) sp = S.setConsent(sp, s, 'explorer-a', r.post.id, true, opts.rights !== false, wk(0));
  return { s, sp, id: r.post.id };
}
const imageOf = (p: C.StoredPost) => (p.photo ? { uri: p.photo } : null);
const choose = (x: Partial<S.ChooseInput> & { state: S.SpotlightState; community: C.CommunityState }) =>
  S.chooseSpotlight({ editorial: POOL, imageOf, ...x });

describe('weeks', () => {
  test('ISO week keys, the end of the week, and stepping between weeks', () => {
    expect(S.weekKey(new Date(2026, 11, 24, 9))).toBe('2026-W52');
    expect(S.weekKey(new Date(2026, 11, 28, 9))).toBe('2026-W53'); // 2026 has 53 ISO weeks
    expect(S.weekKey(new Date(2027, 0, 4, 9))).toBe('2027-W01');
    expect(S.weekEnds(new Date(2026, 11, 24, 9))).toBe(new Date(2026, 11, 28).getTime()); // next Monday 00:00
    expect(S.shiftWeek('2026-W53', 1)).toBe('2027-W01');
    expect(S.shiftWeek('2027-W01', -1)).toBe('2026-W53');
    expect(S.shiftWeek('2026-W52', -1)).toBe('2026-W51');
  });
});

describe('editorial rotation', () => {
  test('rotates weekly, the same all week, never the same photo two weeks running, landscape first', () => {
    const { s } = community({ consent: false });
    let state = S.EMPTY_SPOTLIGHT;
    const keys: string[] = [];
    for (let n = 3; n < 13; n++) { // after the weeks Kara chose the photo of
      const a = choose({ state, community: s, now: wk(n) })!;
      const b = choose({ state, community: s, now: wk(n) + 2 * 86_400_000 })!; // later the same week
      expect(b.key).toBe(a.key);
      expect(a.kind).toBe('editorial');
      expect(a.credit).toBe('Photo: A. Photographer, CC BY-SA 4.0, via Wikimedia Commons');
      expect(a.key).not.toBe('editorial:portrait');
      state = S.noteShown(state, a, 'global');
      keys.push(a.key);
    }
    for (let i = 1; i < keys.length; i++) expect(keys[i]).not.toBe(keys[i - 1]);
    expect(new Set(keys).size).toBe(4); // every landscape photo gets its turn
  });

  test('expires at the end of the week and the next week brings another photo', () => {
    const { s } = community({ consent: false });
    const a = choose({ state: S.EMPTY_SPOTLIGHT, community: s, now: wk(0) })!;
    expect(a.weekKey).toBe('2026-W52');
    expect(a.expiresAt).toBe(new Date(2026, 11, 28).getTime());
    const next = choose({ state: S.noteShown(S.EMPTY_SPOTLIGHT, a, 'global'), community: s, now: a.expiresAt + 1000 })!;
    expect(next.weekKey).toBe('2026-W53');
    expect(next.key).not.toBe(a.key);
  });

  test('with history lost, last week’s computed photo is still avoided', () => {
    const { s } = community({ consent: false });
    for (let n = 6; n < 13; n++) { // clear of the weeks Kara chose, whose photo is skipped just after them
      const prev = choose({ state: S.EMPTY_SPOTLIGHT, community: s, now: wk(n - 1) })!;
      const cur = choose({ state: S.EMPTY_SPOTLIGHT, community: s, now: wk(n) })!;
      expect(cur.key).not.toBe(prev.key);
    }
  });
});

describe('the weeks Kara chose the photo of', () => {
  const both = Object.keys(S.KARAS_WEEKS), at = (w: string) => [-1, 0, 1, 2, 3].map(wk).find((t) => S.weekKey(t) === w)!;
  test('Second Valley for everybody and for Australia, whatever an older version had shown; then another photo', () => {
    const { s } = community({ consent: false });
    expect(both).toEqual(['2026-W53', '2027-W01']);
    for (const w of both) for (const region of [null, 'AU']) {
      const state = S.noteShown(S.EMPTY_SPOTLIGHT, { weekKey: w, key: 'editorial:morialta' }, region ? 'country:AU' : 'global');
      expect(choose({ state, community: s, region, now: at(w) })).toMatchObject({ key: 'editorial:second-valley', credit: 'Photo: A. Photographer, CC BY-SA 4.0, via Wikimedia Commons' });
    }
    const pool = (n: number) => [...POOL, ...Array.from({ length: n }, (_, i) => ed(`more-${i}`, HILLS))];
    for (let n = 0; n < 30; n++) expect(choose({ editorial: pool(n), state: S.noteShown(S.EMPTY_SPOTLIGHT, { weekKey: '2027-W01', key: 'editorial:morialta' }, 'global'), community: s, now: wk(3) })!.key).not.toBe('editorial:second-valley');
  });
  test('a photo picked by hand wins', () => {
    const { s, sp, id } = community(), week = S.weekKey(wk(1)), picked = S.selectForWeek(sp, s, 'moderator', id, week, 'global', wk(1));
    expect(choose({ state: picked, community: s, now: wk(1) })).toMatchObject({ kind: 'member', postId: id });
    expect(choose({ state: S.removeSelection(picked, 'moderator', week, 'global'), community: s, now: wk(1) })!.key).toBe('editorial:second-valley');
  });
});

describe('regions', () => {
  test('a region shows its own photo, labelled; an empty region falls back to its country, then everyone', () => {
    const { s } = community({ consent: false });
    const fl = choose({ state: S.EMPTY_SPOTLIGHT, community: s, region: 'fleurieu', now: wk(0) })!;
    expect(['editorial:second-valley', 'editorial:hindmarsh-falls']).toContain(fl.key);
    expect(fl.scope).toBe('region');
    expect(fl.regionLabel).toBe('Featured: Fleurieu Peninsula');
    const bali = choose({ state: S.EMPTY_SPOTLIGHT, community: s, region: 'bali', now: wk(0) })!;
    expect(bali.key).toBe('editorial:banyumala');
    expect(bali.regionLabel).toBe('Featured: Bali, Indonesia');
    // nothing on Kangaroo Island yet: another Australian photo, labelled with where it really is
    const ki = choose({ state: S.EMPTY_SPOTLIGHT, community: s, region: 'kangaroo-island', now: wk(0) })!;
    expect(ki.scope).toBe('country');
    expect(ki.country).toBe('AU');
    expect(ki.regionLabel).not.toMatch(/Kangaroo Island/);
    // New Zealand has nothing at all: the global photo
    const nz = choose({ state: S.EMPTY_SPOTLIGHT, community: s, region: 'nz-south-island', now: wk(0) })!;
    expect(nz.scope).toBe('global');
    expect(nz.regionLabel).toMatch(/^Photo of the week/);
    // a country code works too
    expect(choose({ state: S.EMPTY_SPOTLIGHT, community: s, region: 'ID', now: wk(0) })!.key).toBe('editorial:banyumala');
  });

  test('a place’s region is where the place is, smallest region first', () => {
    expect(S.regionAt(FLEURIEU)?.id).toBe('fleurieu');
    expect(S.regionAt(BALI)?.id).toBe('bali');
    expect(S.regionAt([0, 0])).toBeNull();
  });
});

describe('member photos', () => {
  test('a moderator picks an approved, consented post: it leads for its region, credited to the explorer', () => {
    let { s, sp, id } = community();
    expect(S.eligiblePosts(sp, s).map((p) => p.id)).toEqual([id]);
    expect(() => S.selectForWeek(sp, s, 'explorer-b', id, '2026-W52')).toThrow(/moderator/);
    sp = S.selectForWeek(sp, s, 'moderator', id, '2026-W52', undefined, wk(0));
    expect(sp.selections[0].scope).toBe('fleurieu');
    const a = choose({ state: sp, community: s, region: 'fleurieu', now: wk(0) })!;
    expect(a.kind).toBe('member');
    expect(a.postId).toBe(id);
    expect(a.credit).toBe('Photo: Coastal Kara · member photo');
    expect(a.place).toEqual({ id: 'osm:w1', name: 'Second Valley', lonlat: FLEURIEU, kind: 'beach' });
    expect(a.uri).toBe('file:///kept/p1.jpg');
    // other regions and the global photo are not affected by a regional pick
    expect(choose({ state: sp, community: s, region: 'adelaide-hills', now: wk(0) })!.kind).toBe('editorial');
    // and next week it's over
    expect(choose({ state: sp, community: s, region: 'fleurieu', now: wk(1) })!.kind).toBe('editorial');
  });

  test('never without both confirmations, before approval, after rejection, reports or withdrawal', () => {
    const none = community({ consent: false });
    expect(S.ineligibility(none.sp, none.s, none.id)).toContain('The author didn’t ask for it to be featured');
    const noRights = community({ rights: false });
    expect(() => S.selectForWeek(noRights.sp, noRights.s, 'moderator', noRights.id, '2026-W52')).toThrow(/rights/);
    const pending = community({ approve: false });
    expect(() => S.selectForWeek(pending.sp, pending.s, 'moderator', pending.id, '2026-W52')).toThrow(/not approved yet/);

    // picked, then the post goes away in each of the ways it can: the editorial photo shows instead
    const base = community();
    const picked = S.selectForWeek(base.sp, base.s, 'moderator', base.id, '2026-W52', 'global', wk(0));
    expect(choose({ state: picked, community: base.s, now: wk(0) })!.kind).toBe('member');
    const rejected = C.moderate(base.s, 'moderator', base.id, 'rejected');
    expect(choose({ state: picked, community: rejected, now: wk(0) })!.kind).toBe('editorial');
    const withdrawn = C.withdraw(base.s, 'explorer-a', base.id);
    expect(choose({ state: picked, community: withdrawn, now: wk(0) })!.kind).toBe('editorial');
    expect(S.ineligibility(picked, withdrawn, base.id)).toEqual(['The post was withdrawn']);
    const reported = C.report(base.s, 'explorer-b', base.id, 'private');
    expect(choose({ state: picked, community: reported, now: wk(0) })!.kind).toBe('editorial');
    // the author takes consent back
    expect(() => S.setConsent(picked, base.s, 'explorer-b', base.id, false, false)).toThrow(/author/);
    const revoked = S.setConsent(picked, base.s, 'explorer-a', base.id, false, false);
    expect(choose({ state: revoked, community: base.s, now: wk(0) })!.kind).toBe('editorial');
  });

  test('consent can also travel on the post itself (server path)', () => {
    const { s, id } = community({ consent: false });
    const withFields = { ...s, posts: s.posts.map((p) => (p.id === id ? { ...p, featureConsent: true, rightsConfirmed: true } : p)) };
    expect(S.eligible(S.EMPTY_SPOTLIGHT, withFields, id)).toBe(true);
  });

  test('the moderator can remove a pick; the same photo can’t run two weeks in a row', () => {
    let { s, sp, id } = community();
    sp = S.selectForWeek(sp, s, 'moderator', id, '2026-W52', 'global', wk(0));
    expect(() => S.selectForWeek(sp, s, 'moderator', id, '2026-W53', 'global')).toThrow(/week before or after/);
    expect(() => S.removeSelection(sp, 'explorer-a', '2026-W52', 'global')).toThrow(/moderator/);
    const removed = S.removeSelection(sp, 'moderator', '2026-W52', 'global', 'Better photo coming', wk(0));
    expect(choose({ state: removed, community: s, now: wk(0) })!.kind).toBe('editorial');
    expect(removed.selections[0].removed?.note).toBe('Better photo coming');
    // a week apart is fine, and it was shown last week only if it really was
    expect(() => S.selectForWeek(removed, s, 'moderator', id, '2027-W01', 'global')).not.toThrow();
    // a photo shown last week in this scope is skipped even if picked again
    const shown = S.noteShown(S.EMPTY_SPOTLIGHT, { weekKey: '2026-W52', key: `member:${id}` }, 'fleurieu');
    const again = { ...shown, consents: sp.consents, selections: [{ weekKey: '2026-W53', scope: 'fleurieu', postId: id, by: 'moderator' as const, at: wk(1) }] };
    expect(choose({ state: again, community: s, region: 'fleurieu', now: wk(1) })!.kind).toBe('editorial');
  });

  test('a test post that reused the place’s reviewed photo keeps the photographer’s credit', () => {
    let { s, sp, id } = community();
    sp = S.selectForWeek(sp, s, 'moderator', id, '2026-W52', 'global', wk(0));
    const a = S.chooseSpotlight({ editorial: POOL, community: s, state: sp, now: wk(0),
      imageOf: () => ({ asset: 7, author: 'A. Photographer', licence: 'CC BY-SA 4.0', link: 'https://commons.wikimedia.org/wiki/File:X.jpg' }) })!;
    expect(a.credit).toBe('Photo: A. Photographer, CC BY-SA 4.0 · shared by Coastal Kara');
    expect(a.asset).toBe(7);
  });
});

test('where a photo was taken, in the words you would write on it', () => {
  expect(S.whereLine({ name: 'Henley Beach', lonlat: [138.4955, -34.921] })).toBe('Henley Beach, Adelaide, SA');
  expect(S.whereLine({ name: 'Flinders Ranges Lookout', lonlat: [138.6, -31.5] })).toBe('Flinders Ranges Lookout, SA');
  expect(S.whereLine({ name: 'Uluwatu', lonlat: [115.08, -8.83] })).toBe('Uluwatu, Bali, Indonesia');
  expect(S.whereLine({ name: 'Somewhere Else', lonlat: [2, 48] })).toBe('Somewhere Else');
});

describe('who picks is one rule', () => {
  /** three photos everybody agreed to; the middle one is loved by the other person, the newest only by its own author */
  function three() {
    let s = C.setProfile(C.setProfile(C.EMPTY_COMMUNITY, 'explorer-a', 'Coastal Kara'), 'explorer-b', 'Hills Wanderer'), sp = S.EMPTY_SPOTLIGHT;
    const id: string[] = [];
    for (const n of [0, 1, 2]) {
      const r = C.submitPost(s, 'explorer-a', { place: { id: `osm:w${n}`, name: `Beach ${n}`, kind: 'beach', lonlat: FLEURIEU, verified: true }, caption: 'Clear water and rock pools.', photo: `file:///p${n}.jpg`, consentPublic: true, consentRoute: false }, wk(0) - (3 - n) * 1000);
      s = C.moderate(r.state, 'moderator', r.post.id, 'approved');
      sp = S.setConsent(sp, s, 'explorer-a', r.post.id, true, true, wk(0));
      id.push(r.post.id);
    }
    s = C.toggleAppreciate(C.toggleAppreciate(s, 'explorer-b', id[1]), 'explorer-a', id[2]);
    return { s, sp, id };
  }
  const list = (x: ReturnType<typeof three>, rule: S.WhoPicks, s = x.s, sp = x.sp, now = wk(0)) => S.shortlist(sp, s, now, rule).map((p) => x.id.indexOf(p.id));

  test('we pick from all, newest first; or from the loved, where your own heart doesn’t count; or it picks itself', () => {
    const x = three();
    expect(list(x, 'we-pick')).toEqual([2, 1, 0]);
    expect(list(x, 'we-pick-from-loved')).toEqual([1]);
    const none = C.toggleAppreciate(x.s, 'explorer-b', x.id[1]);
    expect(list(x, 'we-pick-from-loved', none)).toEqual([2, 1, 0]); // nothing loved yet: there is still something to pick from
    expect(S.fillWeek(x.sp, x.s, wk(0), 'we-pick')).toBe(x.sp);
    expect(S.fillWeek(x.sp, x.s, wk(0), 'we-pick-from-loved')).toBe(x.sp);
    expect(S.fillWeek(x.sp, none, wk(0), 'most-loved')).toBe(x.sp); // and one nobody loves never takes the week by itself
  });

  test('by itself: once for the week, still only what people agreed to, and nothing steps in when it is taken back', () => {
    const x = three();
    const sp = S.fillWeek(x.sp, x.s, wk(0), 'most-loved');
    expect(choose({ state: sp, community: x.s, now: wk(0) })!.postId).toBe(x.id[1]);
    const more = C.toggleAppreciate(x.s, 'explorer-b', x.id[0]);
    expect(S.fillWeek(sp, more, wk(0), 'most-loved')).toBe(sp); // new hearts don't change this week
    expect(choose({ state: S.fillWeek(sp, more, wk(1), 'most-loved'), community: more, now: wk(1) })!.postId).toBe(x.id[0]); // it had its turn
    const back = S.setConsent(sp, x.s, 'explorer-a', x.id[1], false, false);
    expect(S.fillWeek(back, more, wk(0), 'most-loved')).toBe(back);
    expect(choose({ state: back, community: more, now: wk(0) })!.kind).toBe('editorial');
    const down = S.removeSelection(sp, 'moderator', S.weekKey(wk(0)), 'global');
    expect(S.shortlist(S.fillWeek(down, x.s, wk(1), 'most-loved'), x.s, wk(1), 'most-loved').length).toBe(1);
    expect(S.fillWeek(down, x.s, wk(1), 'most-loved')).toBe(down); // we took it down: it never comes back by itself
    const unasked = S.setConsent(x.sp, x.s, 'explorer-a', x.id[1], false, false);
    expect(S.fillWeek(unasked, x.s, wk(0), 'most-loved')).toBe(unasked);
  });

  test('blocked: the one who blocked sees another photo, everyone else still sees it', () => {
    const x = three();
    const sp = S.selectForWeek(x.sp, x.s, 'moderator', x.id[1], '2026-W52', 'global', wk(0));
    const s = C.block(x.s, 'explorer-b', x.s.profiles['explorer-a']!.publicId);
    expect(choose({ state: sp, community: s, now: wk(0), viewer: 'explorer-b' })!.kind).toBe('editorial');
    expect(choose({ state: sp, community: s, now: wk(0), viewer: 'explorer-a' })!.kind).toBe('member');
  });

  test('a pick for one area is not everybody’s Photo of the week, so its post doesn’t carry the mark', () => {
    const x = three();
    const only = S.selectForWeek(x.sp, x.s, 'moderator', x.id[1], '2026-W52', undefined, wk(0));
    expect([...S.featuredPosts(only, x.s, wk(0))]).toEqual([]);
  });
});
