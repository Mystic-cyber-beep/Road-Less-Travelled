import * as fs from 'fs';
import * as path from 'path';
import * as FS from 'expo-file-system/legacy';
import { CREDIT, PHOTO, STAMP, cardCredit, cardHeight, cardName, dayChoices, dayWords, drawTile, fitHand, fitName, handLine, licencePage, looksBlank, onStamp, stampEdge, stampTiles, stampView, textWidth, wrapWords } from '../core/postcard';
import { LITTLE, ideaFromSaved, ideaOf, keepBack, makePicture, picturedIdeas, pictureFor, planIt, typed } from '../services/postcard';
import { stampMap } from '../services/stamp';
import { DRIVE_PHOTOS } from '../data/drivePhotos.generated';
import { loadPins } from '../services/pins';
import { listTrips } from '../services/tripStories';
import { getDb } from '../data/db';

const root = path.join(__dirname, '../..'), read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const wed = new Date(2026, 11, 30, 15);

describe('the switch', () => {
  const load = (env: Record<string, string>) => {
    const was = { ...process.env }; delete process.env.EXPO_PUBLIC_STORE; delete process.env.EXPO_PUBLIC_LETS_GO; Object.assign(process.env, env);
    let on = false; jest.isolateModules(() => { on = require('../config/release').LETS_GO; }); process.env = was; return on;
  };
  it('is off unless asked for, and never on in a version for the stores', () => {
    expect([load({}), load({ EXPO_PUBLIC_LETS_GO: '1' }), load({ EXPO_PUBLIC_LETS_GO: '1', EXPO_PUBLIC_STORE: '1' })]).toEqual([false, true, false]);
    expect(read('src/app/_layout.tsx')).toMatch(/guard=\{LETS_GO\}>\s*<Stack\.Screen name="lets-go"/);
    expect(read('src/components/LetsGoButton.tsx')).toContain('if (!LETS_GO) return null;');
    const ways = fs.readdirSync(path.join(root, 'src'), { recursive: true }).map(String).filter((f) => f.endsWith('.tsx') && read(`src/${f}`).includes("'/lets-go'"));
    expect(ways.map((f) => f.replace(/\\/g, '/')).sort()).toEqual(['app/nav/guide.tsx', 'components/FeedCard.tsx', 'components/LetsGoButton.tsx']);
    for (const l of read('src/components/FeedCard.tsx').split('\n').filter((x) => x.includes("'/lets-go'"))) expect(l).toContain('{LETS_GO && ');
    expect(read('src/app/nav/guide.tsx')).toContain('offerAt(g, LETS_GO)'); // on arriving: a postcard only with the switch on
  });
});

describe('the words on the card', () => {
  it('offers today, tomorrow and the weekend once each, whatever day it is', () => {
    expect(dayChoices(wed, 'en-AU').map((c) => c.label)).toEqual(['Today', 'Tomorrow', 'Saturday', 'Sunday', 'Someday']);
    expect(dayChoices(new Date(2027, 0, 1), 'en-AU').map((c) => c.label)).toEqual(['Today', 'Tomorrow', 'Sunday', 'Someday']);
    expect(dayChoices(new Date(2027, 0, 2), 'en-AU').map((c) => c.label)).toEqual(['Today', 'Tomorrow', 'Someday']);
  });
  it('gives the date once a day name could mean two days', () => {
    expect(dayWords(new Date(2027, 0, 2), wed, 'en-AU')).toBe('Saturday');
    expect(dayWords(new Date(2027, 0, 6), wed, 'en-AU')).toMatch(/Wednesday.*6 January/);
  });
  it('names are only there if typed', () => {
    expect(handLine('', new Date(2026, 11, 30), wed)).toBe('Today!');
    expect(handLine('  Maya &  Tom, ', new Date(2026, 11, 31), wed)).toBe('Maya & Tom, tomorrow!');
    expect(handLine('Maya', null, wed)).toBe('Maya, someday soon!');
  });
  it('fits every name inside the photo, long ones on two lines', () => {
    expect(cardName('Great Ocean Road (B100), Torquay to Allansford')).toBe('Great Ocean Road');
    for (const n of ['Uluru?', 'Round the block?', 'Mount Lofty Summit Lookout?', 'Taumatawhakatangihangakoauauotamateapokaiwhen?', 'Čiovo Šibenik?', '富士山?', 'W'.repeat(48)]) {
      const f = fitName(n, PHOTO.w - 104);
      expect(f.lines.join(' ')).toBe(n);
      for (const l of f.lines) expect(textWidth(l, 'big', f.size)).toBeLessThanOrEqual(PHOTO.w - 104);
    }
    expect(fitName('Rapid Bay?', 1324).size).toBeGreaterThan(190);
    expect(textWidth('x'.repeat(40), 'hand', fitHand('x'.repeat(40), 1290))).toBeLessThanOrEqual(1290);
  });
});

describe('the photo’s credit', () => {
  it('names the licence page and passes a share-alike licence on', () => {
    expect(licencePage('Photo: Jane, CC BY-SA 3.0 AU, via x')).toEqual({ name: 'CC BY-SA 3.0 AU', url: 'creativecommons.org/licenses/by-sa/3.0/au', share: true });
    expect(licencePage('Photo: Jane, CC BY 2.0, via Flickr')).toMatchObject({ url: 'creativecommons.org/licenses/by/2.0', share: false });
    expect(licencePage('Photo: Jane, Public domain')).toBeNull();
  });
  it('is on every bundled photo’s card, whole, with author, licence and change', () => {
    for (const d of DRIVE_PHOTOS) {
      const lines = wrapWords(cardCredit({ credit: `Photo: ${d.author}, ${d.licence}, via Wikimedia Commons` }, { map: true, drawing: false }), CREDIT.width, CREDIT.size), all = lines.join(' ');
      for (const x of [d.author, d.licence, 'cropped', 'creativecommons.org/licenses/', 'OpenStreetMap']) expect(all).toContain(x);
      expect(cardHeight(lines.length)).toBeGreaterThanOrEqual(PHOTO.y + PHOTO.h + lines.length * CREDIT.line);
      for (const l of lines) expect(textWidth(l, 'big', CREDIT.size)).toBeLessThan(PHOTO.w); // measured in the wider bold
    }
    const long = wrapWords(cardCredit({ credit: `Photo: ${'n'.repeat(80)}, CC BY-SA 4.0, via Wikimedia Commons` }, { map: true, drawing: false }), CREDIT.width, CREDIT.size);
    expect(long.join('').replace(/ /g, '')).toContain('n'.repeat(80));
  });
  it('a drawing of a real place says it is one; a little plan needs no small print', () => {
    expect(cardCredit(null, { map: false, drawing: true })).toMatch(/drawing/);
    expect(cardCredit(null, { map: false, drawing: false })).toBe('');
  });
});

describe('the stamp', () => {
  const inside = ([x, y]: [number, number]) => x >= 0 && y >= 0 && x <= STAMP.w && y <= STAMP.h;
  it('puts the place in the middle, and all of a drive on it', () => {
    const v = stampView([[138.1855, -35.5225]]);
    expect(onStamp(v, [138.1855, -35.5225])).toEqual([STAMP.w / 2, STAMP.h / 2]);
    const way = ideaOf({ id: 'scenic:great-ocean-road', kind: 'scenic', name: 'Great Ocean Road', lonlat: [144.318, -38.331], source: 'curated', info: {} }).spot!;
    expect(way.length).toBeGreaterThan(5);
    const w = stampView(way);
    expect(way.map((p) => onStamp(w, p)).every(inside)).toBe(true);
    for (const x of [v, w]) expect(stampTiles(x).length).toBeLessThanOrEqual(6);
    expect(stampEdge(290, 350, 11)).toMatch(/Z$/);
  });
  it('reads water and roads out of a map square, and leaves out what isn’t on the stamp', () => {
    const num = (n: number): number[] => (n < 128 ? [n] : [(n & 127) | 128, ...num(Math.floor(n / 128))]), zz = (n: number) => (n < 0 ? -n * 2 - 1 : n * 2);
    const bytes = (f: number, b: number[]) => [...num(f * 8 + 2), ...num(b.length), ...b], str = (f: number, s: string) => bytes(f, [...s].map((c) => c.charCodeAt(0)));
    const feat = (kind: number, tags: number[], g: number[]) => bytes(2, [...bytes(2, tags.flatMap(num)), ...num(24), ...num(kind), ...bytes(4, g.flatMap(num))]);
    const layer = (name: string, feats: number[][], cls: string[]) => bytes(3, [...num(15 * 8), 2, ...str(1, name), ...feats.flat(), ...str(3, 'class'), ...cls.flatMap((c) => bytes(4, str(1, c))), ...num(40), ...num(4096)]);
    const box = [9, zz(0), zz(0), 26, zz(4096), zz(0), zz(0), zz(4096), zz(-4096), zz(0), 15];
    const tile = Uint8Array.from([...layer('water', [feat(3, [0, 0], box)], ['ocean']), ...layer('transportation', [feat(2, [0, 0], [9, zz(0), zz(0), 10, zz(4096), zz(4096)]), feat(2, [0, 1], [9, zz(0), zz(0), 10, zz(9), zz(9)])], ['primary', 'rail']), ...layer('place', [], [])]);
    const m = drawTile(tile, [3, 4], { z: 10, x: 3, y: 4, w: 1, h: 1 });
    expect(m).toEqual({ water: 'M0 0L250 0L250 304L0 304Z', wood: '', roads: '', big: 'M0 0L250 304' });
    expect(drawTile(tile, [3, 4], { z: 10, x: 5, y: 4, w: 1, h: 1 })).toEqual({ water: '', wood: '', roads: '', big: '' });
    expect(() => drawTile(tile.slice(0, 20), [3, 4], { z: 10, x: 3, y: 4, w: 1, h: 1 })).not.toThrow(RangeError);
  });
  it('no reception: no map, and it is asked for again next time', async () => {
    const f = jest.fn(async () => { throw new Error('offline'); }); (globalThis as any).fetch = f;
    expect(await stampMap([[138.18, -35.52]])).toBeNull(); const once = f.mock.calls.length; expect(once).toBeGreaterThan(0);
    expect(await stampMap([[138.18, -35.52]])).toBeNull(); expect(f).toHaveBeenCalledTimes(once * 2);
  });
});

describe('what the card gives away', () => {
  it('a little plan, a typed one and somebody’s own spot never get a map', async () => {
    for (const i of [...LITTLE, typed('Our place')]) expect([i.spot, i.place]).toEqual([null, null]);
    expect(ideaOf({ id: 'wish:abc', kind: 'beach', name: 'Home', lonlat: [138.6, -34.9], source: 'osm', info: {} }).spot).toBeNull();
    expect(ideaOf({ id: 'gem:abc', kind: 'beach', name: 'My spot', lonlat: [138.6, -34.9], source: 'osm', info: {} }).spot).toBeNull();
    expect(ideaOf({ id: 'osm:n1', kind: 'beach', name: 'A beach', lonlat: [138.6, -34.9], source: 'osm', info: {} }).spot).toEqual([[138.6, -34.9]]);
    await (await getDb()).runAsync("INSERT INTO discoveries (id, user_id, title, note, category, lat, lon, visited_at, photos, shared, wish, created_at, updated_at, synced) VALUES ('d1', 'local', 'Our spot', NULL, 'gem', -34.9, 138.6, 1, '[{\"local\":\"file:///p.jpg\"}]', 0, 1, 1, 1, 1)");
    const mine = (await ideaFromSaved('d1'))!;
    expect(mine).toMatchObject({ name: 'A place I know', ownName: 'Our spot', spot: null, own: 'file:///p.jpg' });
    expect(await pictureFor(mine)).toEqual({ src: 'file:///p.jpg', credit: null });
  });
  it('their own name for a place is offered, never put on by itself', () => {
    const at = { kind: 'waterfall' as const, lonlat: [138.70487, -34.93551] as [number, number], source: 'osm' as const, info: {} };
    for (const id of ['wish:a', 'mine:a', 'geo:1,2', 'way55']) expect(ideaOf({ ...at, id, name: 'Where we met' })).toMatchObject({ name: 'A place I know', ownName: 'Where we met' });
    for (const id of ['osm:n1', 'curated:x', 'test:granite-island']) { const i = ideaOf({ ...at, id, name: 'Granite Island' }); expect(i.name).toBe('Granite Island'); expect(i.ownName).toBeUndefined(); }
    // a place everybody knows, saved under words of their own
    const pin = (placeId: string, name: string) => ({ id: 'p', origin: 'wish', createdAt: 1, place: { id: placeId, name, kind: 'waterfall', lonlat: at.lonlat } }) as any;
    expect(keepBack(ideaOf({ ...at, id: 'osm:w56255423', name: 'Where we met' }), [pin('osm:w56255423', 'Where we met')])).toMatchObject({ name: 'Horsnell Gully Conservation Park', ownName: 'Where we met' });
    expect(keepBack(ideaOf({ ...at, id: 'osm:n0', name: 'Where we met' }), [pin('osm:n0', 'Where we met')]).name).toBe('A place I know');
    expect(keepBack(ideaOf({ ...at, id: 'osm:n0', name: 'The Falls' }), [pin('osm:n0', 'Where we met')]).name).toBe('The Falls');
  });
  it('asks for no location or contacts, keeps no names and sends nothing anywhere itself', () => {
    const src = read('src/services/postcard.ts') + read('src/app/lets-go.tsx') + ['src/services/stamp.ts', 'src/components/Postcard.tsx', 'src/components/PostcardArt.tsx'].map(read).join('');
    expect(src).not.toMatch(/expo-contacts|expo-location|getHere|supabase|services\/cloud|requestMediaLibrary/);
    expect(src.match(/kvSet\([^)]*\)/g)).toEqual(['kvSet(key, map)']);
    expect(src.match(/https?:\/\/[a-z.]+/g)).toBeNull(); expect(src).toContain('const at = await squaresAt();'); // the map's own address (core/mapTiles.ts), and no other
  });
  it('the pictured places each have their own credited photo', async () => {
    for (const i of picturedIdeas(null)) { const x = await pictureFor(i); expect(x?.credit).toMatch(/^Photo: .+, CC BY/); }
    expect(picturedIdeas([169, -46])[0].name).toBe('Tautuku Bay');
    const pin = (lonlat: [number, number]) => pictureFor(ideaOf({ id: 'osm:other', kind: 'lookout', name: 'Mount Lofty Summit', lonlat, source: 'osm', info: {} }));
    expect((await pin([138.7085, -34.9785]))?.credit).toContain('Orderinchaos');
    expect(await pin([10, 50])).toBeNull(); // the same name somewhere else is another place
  });
});

describe('making the picture', () => {
  const svg = (...answers: string[]) => { const asked: any[] = []; return { asked, toDataURL: (done: any, o: any) => { asked.push(o); done(answers.shift()); } }; };
  const laid = { width: 500, height: 380 }, full = 'A'.repeat(300_000);
  it('writes a file, and draws again if the photo was missing', async () => {
    const s = svg('A'.repeat(9_000), full), uri = await makePicture(s, { height: 1140, laid, photo: true });
    expect(s.asked).toEqual([{ width: 1500, height: 1140 }, { width: 1500, height: 1140 }]);
    expect((await FS.getInfoAsync(uri)).exists).toBe(true);
  });
  it('never sends a card with its photo missing', async () => {
    await expect(makePicture(svg('A'.repeat(9_000), 'A'.repeat(9_000)), { height: 1140, laid, photo: true })).rejects.toThrow('blank');
    expect(looksBlank('A'.repeat(20_000), false)).toBe(false);
  });
});

describe('keeping it as a trip', () => {
  it('makes a board with the day and place on it, in My Trips', async () => {
    const id = await planIt(picturedIdeas(null)[0], new Date(2027, 0, 2)), s = await loadPins();
    expect(s.boards.find((b) => b.id === id)).toMatchObject({ name: 'Rapid Bay', startsAt: Date.UTC(2027, 0, 2), someday: false });
    expect(s.entries.filter((e) => e.boardId === id)).toHaveLength(1);
    const small = await planIt(LITTLE[0], null);
    expect((await listTrips()).map((r) => r.board.id).sort()).toEqual([id, small].sort());
    expect((await loadPins()).entries.filter((e) => e.boardId === small)).toHaveLength(0);
  });
});
