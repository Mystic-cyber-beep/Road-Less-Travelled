/** Making the film: what is handed to the phone, and what happens when a step fails. The encoder itself needs a phone. */
import type { Film } from '../../core/tripFilm';

const film: Film = { maps: [{ center: [138.6, -34.9], zoom: 12 }, { center: [138.7, -34.9], zoom: 12 }], ms: 3000, note: '', hidden: { stops: 0, photos: 0, line: false }, leftOut: { photos: 0, videos: 0 },
  scenes: [{ kind: 'move', ms: 2000, map: 0, line: [1, 1, 0, 2, 2, 1], color: '#000000', dashed: false, sprite: 'train', head: 'On a train', sub: '' }, { kind: 'photo', ms: 1000, uri: 'file:///a.jpg', head: 'A', sub: '', credit: 'c' }] };
function load(o: { create?: (x: any) => Promise<string>; make?: (p: string) => Promise<string> } = {}) {
  jest.resetModules();
  const native = { make: jest.fn(o.make ?? (async () => 'file:///films/x.mp4')), progress: () => 0.5, cancel: jest.fn(), keep: jest.fn(async () => true) }, createImage = jest.fn(o.create ?? (async () => 'file:///tmp/map.png'));
  jest.doMock('../../../modules/rlt-film', () => ({ filmModule: native }));
  jest.doMock('@maplibre/maplibre-react-native', () => ({ StaticMapImageManager: { createImage } }), { virtual: true });
  jest.doMock('react-native', () => ({ Image: { resolveAssetSource: () => ({ uri: 'assets_markers_train0' }) } }));
  jest.doMock('../../theme', () => ({ MAP_STYLES: { light: 'style' } }));
  return { m: require('../tripFilm') as typeof import('../tripFilm'), native, createImage };
}
afterAll(() => { for (const x of ['../../../modules/rlt-film', '@maplibre/maplibre-react-native', 'react-native', '../../theme']) jest.dontMock(x); });

test('hands over its map pictures, its photos and the marker’s pictures, and says how far it is', async () => {
  const { m, native, createImage } = load(), seen: number[] = [];
  expect(await m.makeFilm(film, (k) => seen.push(k))).toEqual({ ok: true, uri: 'file:///films/x.mp4' });
  expect(createImage).toHaveBeenCalledTimes(2);
  const p = JSON.parse(native.make.mock.calls[0][0]);
  expect(p).toMatchObject({ w: 720, h: 1280, fps: 24, maps: [{ uri: 'file:///tmp/map.png' }, { uri: 'file:///tmp/map.png' }] });
  expect(p.scenes[0].art).toHaveLength(16); expect(p.scenes[1].uri).toBe('file:///a.jpg'); expect(p.mapCredit).toMatch(/OpenStreetMap/);
  expect(seen).toEqual([0.175, 0.35]);
});
test('no map, no film: it is never made with a blank one', async () => {
  const { m, native } = load({ create: async () => { throw new Error('offline'); } });
  expect(await m.makeFilm(film, () => {})).toEqual({ ok: false, why: 'map' });
  expect(native.make).not.toHaveBeenCalled();
});
test('stopping is stopping, and a failure is said', async () => {
  const a = load({ create: async () => { a.m.stopFilm(); return 'file:///tmp/map.png'; } });
  expect(await a.m.makeFilm(film, () => {})).toEqual({ ok: false, why: 'stopped' }); expect(a.native.make).not.toHaveBeenCalled();
  const b = load({ make: async () => { throw new Error('codec'); } });
  expect(await b.m.makeFilm(film, () => {})).toEqual({ ok: false, why: 'failed' });
});
test('the file’s name is the title, without anything a file can’t be called', async () => {
  const { m, native } = load();
  expect(await m.keepFilm('file:///x.mp4', 'Bali / 2027: “day” 1')).toBe(true);
  expect(native.keep).toHaveBeenCalledWith('file:///x.mp4', 'Bali  2027 day 1.mp4');
});
test('without the native half nothing is offered', () => {
  jest.resetModules(); jest.dontMock('../../../modules/rlt-film');
  expect((require('../../../modules/rlt-film') as typeof import('../../../modules/rlt-film')).filmModule).toBeNull();
});
