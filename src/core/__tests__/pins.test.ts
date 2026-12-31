import { DEFAULT_PREFS, OutingCandidate, withBudget } from '../outings';
import {
  BoardDay, BoardEntry, Pin, PinSource, absorb, assignDay, chooseStart, dayEstimate, findPin, itinerary, moveEntry, newPin,
  planFromBoard, reconcilePosts, wishPin,
} from '../pins';
import { Place } from '../places';

const place = (id: string, kind: Place['kind'], name: string, lonlat: [number, number], extra: Partial<Place> = {}): Place =>
  ({ id, kind, name, lonlat, source: 'osm', info: {}, ...extra });
const src = (p: Place): PinSource => ({ kind: 'place', place: p });
let n = 0;
const pin = (p: Place, extra: Partial<Pin> = {}): Pin => ({ ...newPin(src(p), `pin${++n}`, 1000 + n), ...extra });

// Adelaide Hills (local board)
const summit = place('osm:n312199033', 'lookout', 'Mount Lofty Summit', [138.7085, -34.978], { wikidata: 'Q6922076' });
const garden = place('osm:w153931832', 'garden', 'Mount Lofty Botanic Garden', [138.7155, -34.98665], { wikidata: 'Q6922075' });
const gully = place('curated:waterfall-gully-second-falls', 'waterfall', 'Second Falls, Waterfall Gully', [138.6795, -34.9705]);
const morialta = place('osm:r552035', 'reserve', 'Morialta Conservation Park', [138.71269, -34.90082], { wikidata: 'Q6911477' });
const hahndorf = place('osm:hahndorf', 'heritage', 'Hahndorf Academy', [138.8075, -35.0287], { wikidata: 'Q1' });
const crafers: [number, number] = [138.7065, -34.9965]; // a start in the hills
const city: [number, number] = [138.60, -34.925];

// Bali (a trip somewhere else)
const monkey = place('osm:r9732447', 'reserve', 'Mandala Wisata Wenara Wana', [115.25811, -8.51877], { wikidata: 'Q2' });
const palace = place('osm:w284575978', 'heritage', 'Puri Saren Agung', [115.26271, -8.50672], { wikidata: 'Q3' });
const gitgit = place('osm:n815318079', 'waterfall', 'Gitgit Waterfall', [115.13508, -8.19356]);
const banyumala = place('osm:n4423304495', 'waterfall', 'Banyumala Waterfall', [115.10166, -8.2173]);
const kebun = place('osm:w460354842', 'reserve', 'Kebun Raya Bali', [115.15405, -8.27408], { wikidata: 'Q4' });

describe('one pin per real place', () => {
  test('the same place by an alias, a post about it, or the same name close by is found, not duplicated', () => {
    const henley = place('osm:w1', 'beach', 'Henley Beach', [138.493, -34.92], { aliases: ['osm:n77'] });
    const pins = [pin(henley)];
    // an older record folded into the card
    expect(findPin(pins, src(place('osm:n77', 'beach', 'Henley Beach', [138.4935, -34.9202])))?.id).toBe(pins[0].id);
    // a feed post tagged with the same public place (another source's id, same name, 300 m away)
    const post: PinSource = { kind: 'post', postId: 'post-1', place: { id: 'curated:henley-beach', name: 'Henley Beach', kind: 'beach', lonlat: [138.4955, -34.921] }, photo: 'file:///p.jpg', credit: 'Explorer A' };
    const same = findPin(pins, post)!;
    expect(same.id).toBe(pins[0].id);
    const merged = absorb(same, post);
    expect(merged.place.aliases).toEqual(expect.arrayContaining(['osm:n77', 'curated:henley-beach']));
    expect(merged.photo).toBe('file:///p.jpg'); // it had no photo of its own
    expect(merged.postId).toBe('post-1');
    // a jetty is not its beach; a different beach is not this one
    expect(findPin(pins, src(place('osm:j', 'beach', 'Henley Beach Jetty', [138.4925, -34.9199])))).toBeNull();
    expect(findPin(pins, src(place('osm:x', 'beach', 'Grange Beach', [138.49, -34.90])))).toBeNull();
  });

  test('a route is pinned by its id, never confused with a place', () => {
    const r: PinSource = { kind: 'route', routeId: 'adv:hills-summit-loop', title: 'Hills summit loop', place: summit };
    const pins = [pin(summit), newPin(r, 'r1', 1)];
    expect(findPin(pins, r)!.id).toBe('r1');
    expect(findPin(pins, src(summit))!.origin).toBe('place');
  });

  test('a withdrawn post keeps only a private place reference, no media or link', () => {
    const post: PinSource = { kind: 'post', postId: 'post-9', place: { id: 'p:9', name: 'Gitgit Waterfall', kind: 'waterfall', lonlat: gitgit.lonlat }, photo: 'file:///gone.jpg', credit: 'Explorer B' };
    const p = newPin(post, 'w1', 1);
    const [kept, other] = reconcilePosts([p, pin(summit)], (id) => id !== 'post-9');
    expect(kept).toMatchObject({ id: 'w1', withdrawn: true, photo: null, credit: null, postId: null });
    expect(kept.place).toEqual(p.place); // still the same public place, still opens on the map
    expect(other.withdrawn).toBeFalsy();
    // the next post saved for that place gives the pin its photo again, and the post is no longer said to be gone
    expect(absorb(kept, { ...post, postId: 'post-10', photo: 'file:///new.jpg', credit: 'Robin' })).toMatchObject({ id: 'w1', postId: 'post-10', photo: 'file:///new.jpg', credit: 'Robin', withdrawn: false });
    expect(absorb(kept, { ...post, postId: 'post-11', photo: null })).toBe(kept); // nothing to show, so nothing changes
    // saved first from a post with words only: the photo that comes later keeps its own post's id, so it goes when that post does, and only then
    const both = absorb(newPin({ ...post, postId: 'post-tom', photo: null }, 'w2', 1), { ...post, postId: 'post-amy', photo: 'file:///amy.jpg' });
    expect(both).toMatchObject({ postId: 'post-amy', photo: 'file:///amy.jpg' });
    expect(reconcilePosts([both], (id) => id !== 'post-tom')[0].photo).toBe('file:///amy.jpg'); expect(reconcilePosts([both], (id) => id !== 'post-amy')[0].photo).toBeNull();
  });

  test('an old Want to go entry becomes a pin that the same map place finds again', () => {
    const w = wishPin({ id: 'd1', title: 'Mount Lofty Summit', category: 'lookout', lat: -34.978, lon: 138.7085, note: 'sunset', created_at: 5 }, 'p1', { id: 'osm:n312199033', kind: 'lookout' });
    expect(w).toMatchObject({ origin: 'wish', discoveryId: 'd1', note: 'sunset', place: { id: 'osm:n312199033', aliases: ['wish:d1'], kind: 'lookout' } });
    expect(findPin([w], src(summit))?.id).toBe('p1');
    // no stored ref: the category gives the kind, the entry's id is its id
    const plain = wishPin({ id: 'd2', title: 'Cleland Wildlife Park', category: 'wildlife', lat: -34.967, lon: 138.699, created_at: 6 }, 'p2');
    expect(plain.place).toMatchObject({ id: 'wish:d2', kind: 'reserve' });
  });
});

describe('optional itinerary', () => {
  const days: BoardDay[] = [{ id: 'd2', boardId: 'b', label: 'Day 2', ord: 1 }, { id: 'd1', boardId: 'b', label: 'Day 1', ord: 0 }];
  const e = (pinId: string, dayId: string | null, ord: number): BoardEntry => ({ boardId: 'b', pinId, addedAt: ord, dayId, ord });
  test('days in order, pins in order, the rest unassigned; reorder and move between days', () => {
    let es = [e('a', null, 0), e('b', null, 1), e('c', null, 2), e('d', 'gone', 3)];
    let it = itinerary(es, days);
    expect(it.days.map((g) => g.day!.label)).toEqual(['Day 1', 'Day 2']);
    expect(it.unassigned.map((x) => x.pinId)).toEqual(['a', 'b', 'c', 'd']); // a deleted day's pins are unassigned, never lost
    es = assignDay(es, days, 'c', 'd1');
    es = assignDay(es, days, 'a', 'd1');
    es = assignDay(es, days, 'b', 'd2');
    it = itinerary(es, days);
    expect(it.days[0].entries.map((x) => x.pinId)).toEqual(['c', 'a']);
    es = moveEntry(es, days, 'a', -1);
    expect(itinerary(es, days).days[0].entries.map((x) => x.pinId)).toEqual(['a', 'c']);
    es = moveEntry(es, days, 'a', -1); // already first: unchanged
    expect(itinerary(es, days).days[0].entries.map((x) => x.pinId)).toEqual(['a', 'c']);
    es = assignDay(es, days, 'c', null);
    it = itinerary(es, days);
    expect(it.days[0].entries.map((x) => x.pinId)).toEqual(['a']);
    expect(it.unassigned.map((x) => x.pinId)).toEqual(['d', 'c']);
  });

  test('a day estimate is straight-line legs plus time at each place, and says nothing it cannot know', () => {
    const d = dayEstimate([{ lonlat: monkey.lonlat, kind: 'reserve' }, { lonlat: palace.lonlat, kind: 'heritage' }], monkey.lonlat);
    expect(d.legs.length).toBe(2);
    expect(d.totalMin).toBe(d.driveMin + d.visitMin);
    expect(d.km).toBeLessThan(5);
  });
});

describe('plan from this board', () => {
  const hills = [pin(summit), pin(garden), pin(gully), pin(morialta), pin(hahndorf)];
  const prefs = (min: number) => withBudget({ ...DEFAULT_PREFS }, min);

  test('45 minutes from the hills: only what really fits, and why the others don’t', () => {
    const r = planFromBoard({ boardId: 'b', boardName: 'Hills escapes', from: crafers, startName: 'Your location', pins: hills, prefs: prefs(45) });
    expect(r.outing).not.toBeNull();
    expect(r.outing!.totalMin).toBeLessThanOrEqual(45);
    expect(r.included.length).toBeGreaterThanOrEqual(1);
    expect(r.included.length + r.omitted.length).toBe(hills.length);
    for (const o of r.omitted) expect(o.reason).toMatch(/too far|Didn’t fit|more than 45 min/);
    expect(r.outing!.stops.filter((s) => s.main)).toHaveLength(1);
    expect(r.outing!.totalMin).toBe(r.outing!.driveMin + r.outing!.visitMin + r.outing!.allowanceMin!);
  });

  test('3 hours from the city: several pins in a sensible order, within budget, with at most one labelled extra', () => {
    const extras: OutingCandidate[] = [
      { ...place('osm:extra', 'lookout', 'Eagle on the Hill lookout', [138.69, -34.982], { wikidata: 'Q99', info: { description: 'A lookout over the city.' } }), exploredKmNear: 0, photo: true },
      { ...place('osm:dup', 'lookout', 'Mount Lofty Summit', [138.7086, -34.9781], { wikidata: 'Q6922076' }), exploredKmNear: 0, photo: true }, // already pinned
      { ...place('osm:cafe', 'cafe', 'Some café', [138.70, -34.98]), exploredKmNear: 0 }, // businesses are never the extra
    ];
    const r = planFromBoard({ boardId: 'b', boardName: 'Hills escapes', from: city, startName: 'Your location', pins: hills, extras, prefs: prefs(180) });
    const o = r.outing!;
    expect(o.totalMin).toBeLessThanOrEqual(180);
    expect(r.included.length).toBeGreaterThanOrEqual(2); // about 24 minutes out to Mount Lofty and 35 back from Hahndorf leave room for two real visits
    const ex = o.stops.filter((s) => s.extra);
    expect(ex.length).toBeLessThanOrEqual(1);
    if (ex.length) {
      expect(ex[0].place.id).toBe('osm:extra');
      expect(ex[0].why[0]).toMatch(/not on your board/);
      expect(ex[0].main).toBe(false);
    }
    // no stop twice, the destination is a pin
    expect(new Set(o.stops.map((s) => s.place.id)).size).toBe(o.stops.length);
    expect(o.stops.find((s) => s.main)!.extra).toBeFalsy();
    expect(o.id.startsWith('board:b:')).toBe(true);
    expect(o.startName).toBe('Your location');
  });

  test('a Bali board planned from Adelaide starts at a chosen pin in Bali, never at the phone', () => {
    const bali = [pin(monkey), pin(palace), pin(gitgit), pin(banyumala), pin(kebun)];
    const start = chooseStart({ start: null }, bali, city)!;
    expect(start.why).toBe('pin');
    expect(Math.abs(start.from[0] - 115.2)).toBeLessThan(0.2); // in Bali
    // the same board, starting from Ubud (Monkey Forest pin): 3 hours
    const r = planFromBoard({ boardId: 'bali', boardName: 'Bali 2027', from: monkey.lonlat, startName: 'Mandala Wisata Wenara Wana', startPinId: bali[0].id, pins: bali, prefs: prefs(180) });
    const o = r.outing!;
    expect(o.totalMin).toBeLessThanOrEqual(180);
    expect(r.included).toContain(bali[1].id); // the palace is 1.4 km away
    expect(r.included).not.toContain(bali[0].id); // the start isn't a stop
    expect(o.homeKm).toBeLessThan(100); // back to Ubud, not to Adelaide
    for (const s of o.stops) expect(s.place.lonlat[0]).toBeGreaterThan(114); // nothing in Australia
    // the far north waterfalls are explained, not silently dropped
    const why = r.omitted.map((x) => `${x.name}: ${x.reason}`).join('\n');
    expect(r.included.length + r.omitted.length).toBe(bali.length - 1);
    expect(why).toMatch(/Waterfall/);
    // a board's own start (the hotel area) wins over everything
    expect(chooseStart({ start: { name: 'Ubud', lonlat: [115.263, -8.506] } }, bali, city)!.name).toBe('Ubud');
    // near home: a local board starts from your location
    expect(chooseStart({ start: null }, hills, city)!.why).toBe('here');
  });

  test('nothing fits: no outing, an honest note, every pin explained', () => {
    const r = planFromBoard({ boardId: 'b', boardName: 'Far', from: city, startName: 'Your location', pins: [pin(gitgit)], prefs: prefs(45) });
    expect(r.outing).toBeNull();
    expect(r.note).toMatch(/None of these pins fits/);
    expect(r.omitted[0].reason).toMatch(/too far/);
  });
});

describe('plan from this board with a chosen start and finish', () => {
  const prefs = (min: number) => withBudget({ ...DEFAULT_PREFS }, min);
  const ubud: [number, number] = [115.2625, -8.5069];
  const lovina = { lonlat: [115.025, -8.158] as [number, number], name: 'Lovina' };
  const bali = [pin(monkey), pin(palace), pin(gitgit), pin(banyumala), pin(kebun)];

  test('a future base in Bali, finishing somewhere else in Bali: Bali places only, ending at the finish', () => {
    const r = planFromBoard({ boardId: 'bali', boardName: 'Bali trip', from: ubud, startName: 'Ubud', finish: lovina, pins: bali, prefs: prefs(480) });
    const o = r.outing!;
    expect(o).not.toBeNull();
    expect(o.finish).toEqual(lovina);
    expect(o.directMin).toBeGreaterThan(0);
    expect(o.totalMin).toBeLessThanOrEqual(480);
    for (const s of o.stops) expect(s.place.lonlat[0]).toBeGreaterThan(115);
    // the last leg goes to Lovina, not back to Ubud
    const last = o.stops[o.stops.length - 1].place.lonlat;
    const toLovina = Math.hypot(last[0] - lovina.lonlat[0], last[1] - lovina.lonlat[1]);
    const toUbud = Math.hypot(last[0] - ubud[0], last[1] - ubud[1]);
    expect(toLovina).toBeLessThan(toUbud);
  });

  test('a finish too far for the time is refused clearly, nothing invented', () => {
    const r = planFromBoard({ boardId: 'bali', boardName: 'Bali trip', from: ubud, startName: 'Ubud', finish: lovina, pins: bali, prefs: prefs(45) });
    expect(r.outing).toBeNull();
    expect(r.note).toMatch(/to Lovina alone is about/);
  });

  test('no finish: still a round trip (unchanged)', () => {
    const r = planFromBoard({ boardId: 'bali', boardName: 'Bali trip', from: ubud, startName: 'Ubud', pins: bali, prefs: prefs(180) });
    expect(r.outing?.finish).toBeUndefined();
  });
});
