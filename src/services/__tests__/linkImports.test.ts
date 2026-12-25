import { parseShared } from '../../core/linkImport';

describe('saving a place from another app', () => {
  beforeAll(() => { require('expo-sqlite').__resetAll(); jest.resetModules(); });
  test('a map link saves a pin on the chosen board, with the original link kept privately', async () => {
    const pins = require('../pins') as typeof import('../pins');
    const imp = require('../linkImports') as typeof import('../linkImports');
    const bali = await pins.createBoard({ name: 'Bali 2027' });
    const link = parseShared('https://www.google.com/maps/place/Tegenungan+Waterfall/@-8.5752,115.2878,17z/data=!3d-8.5753556!4d115.2899169');
    const id = await imp.saveImported(imp.linkPlace(link.name!, link.lonlat!), [bali.id], link, 'Go early');
    const s = await pins.loadPins(true);
    const pin = s.pins.find((p) => p.id === id)!;
    expect(pin.place.name).toBe('Tegenungan Waterfall');
    expect(pin.note).toBe('Go early');
    expect(s.entries.some((e) => e.boardId === bali.id && e.pinId === id)).toBe(true);
    expect((await imp.pinLinks())[id][0]).toMatchObject({ app: 'google-maps' });
    // saving the same place again doesn't make a second pin
    const again = await imp.saveImported(imp.linkPlace(link.name!, link.lonlat!), [bali.id], link);
    expect(again).toBe(id);
  });
  test('a post with no location is kept as Find location (once per link), then resolved', async () => {
    const imp = require('../linkImports') as typeof import('../linkImports');
    const pins = require('../pins') as typeof import('../pins');
    const reel = parseShared('https://www.instagram.com/reel/C1abcDEF/?igsh=x');
    const a = await imp.savePending(reel, 'waterfall in Bali?');
    await imp.savePending(reel);
    expect(await imp.pendingImports()).toHaveLength(1);
    const board = (await pins.loadPins(true)).boards[0];
    await imp.saveImported({ id: 'osm:n1', kind: 'waterfall', name: 'Tukad Cepung', lonlat: [115.39, -8.43], source: 'osm', info: {} }, [board.id], reel, undefined, a.id);
    expect(await imp.pendingImports()).toHaveLength(0);
  });
});

describe('19:23 Samsung test regressions', () => {
  beforeAll(() => { require('expo-sqlite').__resetAll(); jest.resetModules(); });
  test('an instagram.com/share link is kept, survives a restart, and opens as "Open Instagram post"', async () => {
    const pins = require('../pins') as typeof import('../pins');
    const imp = require('../linkImports') as typeof import('../linkImports');
    const link = parseShared('https://www.instagram.com/share/reel/BAabc123XYZ?igsh=xyz123');
    expect(link.app).toBe('instagram');
    expect(link.url).toBe('https://www.instagram.com/share/reel/BAabc123XYZ');
    const board = await pins.createBoard({ name: 'Hills' });
    const known = imp.knownMatches('Morialta Conservation Park')[0];
    const id = await imp.saveImported(known.place, [board.id], link);
    // "restart": fresh modules, same database
    jest.resetModules();
    const imp2 = require('../linkImports') as typeof import('../linkImports');
    const links = (await imp2.pinLinks())[id];
    expect(links).toHaveLength(1);
    expect(imp2.openLabel(links[0])).toBe('Open Instagram post');
    const { Linking } = require('react-native');
    Linking.openURL = jest.fn(async () => true);
    expect(await imp2.openPinLink(links[0])).toBe(true);
    expect(Linking.openURL).toHaveBeenCalledWith('https://www.instagram.com/share/reel/BAabc123XYZ');
    // a second post about the same place is kept too, not overwritten; still one pin
    const again = await imp2.saveImported(known.place, [board.id], parseShared('https://www.instagram.com/p/Other987/'));
    expect(again).toBe(id);
    expect((await imp2.pinLinks())[id].map((l) => l.url)).toEqual(['https://www.instagram.com/p/Other987/', 'https://www.instagram.com/share/reel/BAabc123XYZ']);
    // an unsafe link is never opened
    expect(await imp2.openPinLink({ url: 'http://192.168.1.1/x', app: 'web', at: 0 })).toBe(false);
  });
  test('links saved by the earlier build (one per pin) still read', async () => {
    const { kvSet } = require('../../data/db');
    await kvSet('pins:links', { old: { url: 'https://www.instagram.com/p/Abc/', app: 'instagram', at: 1 } });
    const imp = require('../linkImports') as typeof import('../linkImports');
    expect((await imp.pinLinks()).old).toEqual([{ url: 'https://www.instagram.com/p/Abc/', app: 'instagram', at: 1 }]);
  });
  test('search puts the real landmark first: Mount Barker Summit is the mountain, with its own position', () => {
    const imp = require('../linkImports') as typeof import('../linkImports');
    const [m] = imp.knownMatches('Mount Barker Summit');
    expect(m.place.name).toBe('Mount Barker Summit');
    expect(m.place.kind).toBe('lookout');
    expect(m.place.wikidata).toBe('Q3321686');
    expect(m.place.lonlat[0]).toBeCloseTo(138.921, 2);
    expect(imp.knownMatches('Morialta')[0].place.name).toMatch(/Morialta/);
  });
  test('a place is listed once, even when its catalogue point is the park centre and ours the entrance', () => {
    const imp = require('../linkImports') as typeof import('../linkImports');
    const names = imp.knownMatches('Morialta', 8).map((m) => (m.place.name ?? '').toLowerCase());
    expect(names.filter((n) => n === 'morialta conservation park')).toHaveLength(1);
  });
});
