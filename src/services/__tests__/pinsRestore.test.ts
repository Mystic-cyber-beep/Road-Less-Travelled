/**
 * My Pins survive "Export all my data" → Restore: boards, pins, itinerary days, the private link
 * each pin was saved from (Open Instagram post), shared posts still waiting for a place, and your
 * own cover photos. Restore is additive: it never changes or deletes what is already there.
 */
import type { Place } from '../../core/places';

function load() {
  jest.resetModules();
  return {
    exp: require('../dataExport') as typeof import('../dataExport'),
    imp: require('../dataImport') as typeof import('../dataImport'),
    pins: require('../pins') as typeof import('../pins'),
    covers: require('../pinCovers') as typeof import('../pinCovers'),
    links: require('../linkImports') as typeof import('../linkImports'),
    store: require('../../state/store') as typeof import('../../state/store'),
    db: require('../../data/db') as typeof import('../../data/db'),
    fs: require('expo-file-system/legacy') as { documentDirectory: string; writeAsStringAsync: (u: string, d: string) => Promise<void>; deleteAsync: (u: string, o?: { idempotent?: boolean }) => Promise<void> },
  };
}
type M = ReturnType<typeof load>;

const place = (id: string, kind: Place['kind'], name: string, lonlat: [number, number]): Place => ({ id, kind, name, lonlat, source: 'osm', info: {} });
const MORIALTA = place('osm:r123', 'waterfall', 'Morialta Conservation Park', [138.7206, -34.9008]);
const SUMMIT = place('curated:mount-barker-summit', 'lookout', 'Mount Barker Summit', [138.8835, -35.0526]);
const IG = { url: 'https://www.instagram.com/reel/C1abcDEF/', app: 'instagram', at: 1766300000000 };

async function seed(m: M) {
  m.store.store.set({ me: { ...m.store.store.get().me, id: 'u-old', name: 'Kara' } });
  const hills = await m.pins.createBoard({ name: 'Hills weekend' });
  const bali = await m.pins.createBoard({ name: 'Bali 2027', country: 'ID', startsAt: Date.UTC(2027, 6, 1) });
  const mor = await m.pins.pinTo([hills.id], { kind: 'place', place: MORIALTA });
  const sum = await m.pins.pinTo([hills.id, bali.id], { kind: 'place', place: SUMMIT });
  await m.pins.updatePin(mor.id, { note: 'Go early' });
  const day = await m.pins.addDay(hills.id, 'Saturday');
  await m.pins.assignToDay(hills.id, mor.id, day.id);
  await m.db.kvSet('pins:links', { [mor.id]: [IG] });
  await m.db.kvSet('pins:pending', [{ id: 'pend-1', link: { url: 'https://maps.app.goo.gl/AbC', app: 'google-maps', text: 'Piazzale Michelangelo' }, at: 1 }]);
  const cover = `${m.fs.documentDirectory}photos/cover-summit.jpg`;
  await m.fs.writeAsStringAsync(cover, 'jpeg bytes');
  await m.covers.setPinCover(sum.id, cover);
  return { hills, bali, mor, sum, day, cover };
}

const snapshot = async (m: M) => {
  const s = await m.pins.loadPins(true);
  const name = (id: string) => s.pins.find((p) => p.id === id)?.place.name;
  return {
    boards: s.boards.map((b) => b.name).sort(),
    pins: s.pins.map((p) => `${p.place.name}${p.note ? ` (${p.note})` : ''}`).sort(),
    entries: s.entries.map((e) => `${s.boards.find((b) => b.id === e.boardId)?.name} › ${name(e.pinId)}${e.dayId ? ` › ${s.days.find((d) => d.id === e.dayId)?.label}` : ''}`).sort(),
  };
};

describe('My Pins: export, then restore into an empty install', () => {
  let file = '';
  let before: Awaited<ReturnType<typeof snapshot>>;
  let ids: Awaited<ReturnType<typeof seed>>;
  beforeAll(async () => {
    require('expo-sqlite').__resetAll();
    const m = load();
    ids = await seed(m);
    before = await snapshot(m);
    file = JSON.stringify((await m.exp.exportData()).data);
  });

  test('the export carries boards, pins, links, waiting shares and covers', () => {
    const d = JSON.parse(file);
    expect(d.pins.boards).toHaveLength(2);
    expect(d.pins.pins).toHaveLength(2);
    expect(d.pins.boardPins).toHaveLength(3);
    expect(d.pins.days).toHaveLength(1);
    expect(d.pinSourceLinks[ids.mor.id]).toEqual([IG]);
    expect(d.pinsToFind).toHaveLength(1);
    expect(d.pinOwnCovers[ids.sum.id].local).toBe(ids.cover);
  });

  test('restoring gives back the same boards, pins, links and covers', async () => {
    require('expo-sqlite').__resetAll(); // uninstall and reinstall (the photo folder survives on the same phone)
    const m = load();
    m.store.store.set({ me: { ...m.store.store.get().me, id: 'u-new' } });
    expect((await m.pins.loadPins(true)).pins).toHaveLength(0);
    const s = await m.imp.importBackup(m.imp.parseBackup(file));
    expect(s).toMatchObject({ boards: 2, pins: 2, photosMissing: 0 });
    expect(await snapshot(m)).toEqual(before);
    expect(await m.links.pinLinks()).toEqual({ [ids.mor.id]: [IG] });
    expect((await m.links.pendingImports()).map((p) => p.id)).toEqual(['pend-1']);
    expect(Object.keys(await m.covers.pinCovers())).toEqual([ids.sum.id]);
    expect((await m.covers.pinCovers())[ids.sum.id].local).toBe(ids.cover);
    expect(m.imp.summaryText(s)).toMatch(/2 boards, 2 pins/);
    // and again: nothing doubles
    const again = await m.imp.importBackup(m.imp.parseBackup(file));
    expect(again).toMatchObject({ boards: 0, pins: 0 });
    expect(await snapshot(m)).toEqual(before);
    expect((await m.links.pinLinks())[ids.mor.id]).toHaveLength(1);
    expect(await m.links.pendingImports()).toHaveLength(1);
  });

  test('a cover whose photo file is gone (a new phone) is left out and counted; the pin still comes back', async () => {
    require('expo-sqlite').__resetAll();
    const m = load();
    await m.fs.deleteAsync(ids.cover, { idempotent: true });
    const s = await m.imp.importBackup(m.imp.parseBackup(file));
    expect(s).toMatchObject({ pins: 2, photosMissing: 1 });
    // said plainly: the backup holds references, not the photo itself
    expect(m.imp.summaryText(s)).toMatch(/1 of your own photo isn’t on this phone, and the backup file doesn’t contain photos themselves/);
    expect(await m.covers.pinCovers()).toEqual({});
    expect(await m.links.pinLinks()).toEqual({ [ids.mor.id]: [IG] });
  });

  test('onto a phone that already pinned the same place: one pin, both boards, both links, its own cover kept', async () => {
    require('expo-sqlite').__resetAll();
    const m = load();
    const mine = await m.pins.createBoard({ name: 'Adelaide Hills' });
    const pin = await m.pins.pinTo([mine.id], { kind: 'place', place: { ...MORIALTA, id: 'curated:morialta' } });
    const own = { url: 'https://www.tiktok.com/@x/video/1', app: 'tiktok', at: 5 };
    await m.db.kvSet('pins:links', { [pin.id]: [own] });
    const myCover = `${m.fs.documentDirectory}photos/mine.jpg`;
    await m.fs.writeAsStringAsync(myCover, 'mine');
    await m.covers.setPinCover(pin.id, myCover);
    const s = await m.imp.importBackup(m.imp.parseBackup(file));
    expect(s).toMatchObject({ boards: 2, pins: 1 }); // Morialta joins the pin already here
    const st = await m.pins.loadPins(true);
    expect(st.pins.map((p) => p.place.name).sort()).toEqual(['Morialta Conservation Park', 'Mount Barker Summit']);
    expect(st.boards.map((b) => b.name).sort()).toEqual(['Adelaide Hills', 'Bali 2027', 'Hills weekend']);
    expect(st.entries.filter((e) => e.pinId === pin.id)).toHaveLength(2);
    expect(st.pins.find((p) => p.id === pin.id)?.note ?? null).toBeNull(); // this phone's own pin is left as it is
    expect((await m.links.pinLinks())[pin.id]).toEqual([own, IG]);
    expect((await m.covers.pinCovers())[pin.id].local).toBe(myCover);
  });

  test('a damaged pins section is refused before anything changes', () => {
    const { parseBackup } = load().imp;
    expect(() => parseBackup(JSON.stringify({ app: 'Road Less Travelled', pins: { boards: 'oops' } }))).toThrow(/damaged/);
    expect(() => parseBackup(JSON.stringify({ app: 'Road Less Travelled', pinSourceLinks: [] }))).toThrow(/damaged/);
  });
});
