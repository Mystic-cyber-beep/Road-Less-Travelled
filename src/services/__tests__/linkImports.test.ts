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
    expect((await imp.pinLinks())[id]).toMatchObject({ app: 'google-maps' });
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
