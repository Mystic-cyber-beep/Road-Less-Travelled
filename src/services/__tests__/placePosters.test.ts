/** Pictures drawn from the map for places without a photo: what is asked for, what is kept, and what never leaves. */
import * as fs from 'node:fs';
import { LonLat, haversine } from '../../core/geo';
import { SPOT, STILL, artLook, deepOf, placeStill, posterShot } from '../../core/placePoster';
import { LOOKS, NIGHT, contrast } from '../../core/posterMap';
import { Place, PlaceKind } from '../../core/places';
import { asPlace, catalogue } from '../catalogue';
import { photoOf } from '../closer';
import { ownPhotoFor, submitPhotos, withdrawContribution } from '../contributions';

const g = globalThis as any;
let online = true, answer: (o: any) => Promise<string>, asked: any[] = [], n = 0;
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { fetch: async () => ({ isConnected: online }) } }));
jest.mock('@maplibre/maplibre-react-native', () => ({ StaticMapImageManager: { createImage: (o: any) => { asked.push(o); return answer(o); } } }));
// the "smaller copy" is the same file: resizing isn't available here
jest.mock('expo-image-manipulator', () => ({ SaveFormat: { JPEG: 'jpeg' }, ImageManipulator: { manipulate: (uri: string) => ({ resize() { return this; }, renderAsync: async () => ({ saveAsync: async () => { const to = `${uri}.small.jpg`; require('node:fs').copyFileSync(uri.replace('file://', ''), to.replace('file://', '')); return { uri: to }; } }) }) } }));
const picture = (bytes: number) => { const f = `${g.__fsRoot}/shot${++n}.png`; fs.writeFileSync(f, Buffer.alloc(bytes, 7)); return `file://${f}`; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
let S: typeof import('../placePosters');
beforeEach(() => { online = true; asked = []; answer = async () => picture(60_000); jest.isolateModules(() => { S = require('../placePosters'); }); fs.rmSync(`${g.__fsRoot}/cache/place-posters`, { recursive: true, force: true }); });

const bare = catalogue().places.filter((e) => e.name && !photoOf(asPlace(e))).map(asPlace);
const ask = (p: Place, ms = 3000) => new Promise<string | null>((ok) => { const t = setTimeout(() => { stop(); ok(null); }, ms), stop = S.askStill(p, false, (u) => { clearTimeout(t); ok(u); }); });

test('the picture is of that very place, high in the frame, whatever the kind or side of the world', () => {
  for (const [kind, at] of [['cafe', [138.6, -34.9]], ['beach', [17.394, 69.479]], ['reserve', [168.57, -44.99]], ['lookout', [0.01, 0.01]]] as [PlaceKind, LonLat][]) {
    const s = posterShot(`x-${kind}`, kind, at, 'gulf'), mpp = (78271.517 * Math.cos((at[1] * Math.PI) / 180)) / 2 ** s.zoom, ground = haversine(s.center, at) / mpp;
    const p = (s.pitch * Math.PI) / 180, eye = 1.5 * STILL.height, up = (ground * Math.cos(p) * eye) / (eye + ground * Math.sin(p));
    expect(Math.abs(0.5 - up / STILL.height - SPOT)).toBeLessThan(0.01);
    expect(posterShot(`x-${kind}`, kind, at, 'gulf')).toEqual(s);
  }
});
test('poster colours, no words, and only the map host the app already uses', () => {
  for (const kind of ['cafe', 'beach', 'reserve'] as PlaceKind[]) for (let i = 0; i < 8; i++) {
    const s = posterShot(`p${i}`, kind, [138.6, -34.9], artLook(i % 2 === 0)), st = JSON.parse(s.mapStyle);
    expect(st.layers.some((l: any) => l.type === 'symbol')).toBe(false); expect(st.glyphs).toBeUndefined();
    expect([...s.mapStyle.matchAll(/https?:\/\/([^/"]+)/g)].map((m) => m[1])).toEqual(['tiles.openfreemap.org']);
    expect(s.look).toBe(i % 2 ? 'gulf' : 'night');
  }
  expect(artLook('afterdark')).toBe('dark'); for (const l of [...LOOKS, NIGHT]) expect(contrast('#FFFFFF', deepOf(l))).toBeGreaterThan(7);
});
test('the land fills a card of any shape below the horizon, with the place on it and sky above', () => {
  for (const [w, h] of [[390, 844], [358, 200], [170, 220], [120, 90], [844, 390], [320, 640]]) for (const spot of [0.25, 0.5, 0.8]) {
    const b = placeStill(w, h, spot);
    expect(b.left).toBeLessThanOrEqual(0.01); expect(b.left + b.width).toBeGreaterThanOrEqual(w - 0.01); expect(b.top + b.height).toBeGreaterThanOrEqual(h - 0.01);
    expect(b.spotY).toBeCloseTo(h * spot); expect(b.horizon).toBeGreaterThan(b.top); expect(b.clear).toBeGreaterThan(b.horizon); expect(b.clear).toBeLessThan(b.spotY);
  }
});
test('day and night are two pictures', async () => {
  const a = await ask(bare[30]), b = await new Promise<string>((ok) => S.askStill(bare[30], true, ok));
  expect(a).not.toBe(b); expect(asked.map((x) => JSON.parse(x.mapStyle).name)).toEqual(['Road Less Travelled: Gulf', 'Road Less Travelled: After sunset']);
});
test('made once, kept, and there without reception', async () => {
  const u = await ask(bare[0]); expect(u).toMatch(/place-posters\/.+\.jpg$/); expect(asked).toHaveLength(1);
  online = false; jest.isolateModules(() => { S = require('../placePosters'); });
  expect(await ask(bare[0])).toBe(u); expect(asked).toHaveLength(1);
});
test('a private place, or where somebody is, is never asked for', async () => {
  const home: Place = { id: 'saved-1', kind: 'other' as any, name: 'Home', lonlat: [138.6101, -34.9301], source: 'osm', info: {} };
  expect(S.publicSpot(home)).toBeNull(); expect(await ask(home, 700)).toBeNull(); expect(asked).toEqual([]);
  // a pin dropped near a listed place, carrying its id: the list's position is used, not the pin's
  const p = bare[1], moved = { ...p, lonlat: [p.lonlat[0] + 0.004, p.lonlat[1] + 0.004] as LonLat };
  expect(S.publicSpot(moved)!.at).toEqual(p.lonlat);
});
test('offline asks for nothing; a flat empty picture is thrown away', async () => {
  online = false; expect(await ask(bare[2], 500)).toBeNull(); expect(asked).toEqual([]);
  jest.isolateModules(() => { S = require('../placePosters'); });
  online = true; answer = async () => picture(9_000);
  expect(await ask(bare[3], 800)).toBeNull(); expect(asked).toHaveLength(1);
  expect(fs.existsSync(`${g.__fsRoot}/cache/place-posters`) ? fs.readdirSync(`${g.__fsRoot}/cache/place-posters`) : []).toEqual([]);
});
test('three failures and it rests, instead of trying every card in the list', async () => {
  answer = async () => { throw new Error('no'); };
  const stops = bare.slice(4, 12).map((p) => S.askStill(p, false, () => {}));
  await wait(900); expect(asked).toHaveLength(3); stops.forEach((f) => f());
});
test('a card scrolled away before its turn is dropped', async () => {
  answer = async () => { await wait(150); return picture(60_000); };
  const stops = bare.slice(12, 18).map((p) => S.askStill(p, false, () => {}));
  await wait(60); stops.forEach((s) => s());
  await wait(700); expect(asked.length).toBeLessThanOrEqual(1);
});
test('one from before, with the library’s credits in it, does until its new one is made', async () => {
  const u = (await ask(bare[40]))!, name = u.split('/').pop()!, dir = `${g.__fsRoot}/cache/place-posters`, was = name.replace('-3.jpg', '-2.jpg'); fs.renameSync(`${dir}/${name}`, `${dir}/${was}`); asked = [];
  jest.isolateModules(() => { S = require('../placePosters'); }); online = false; const old: string[] = [], stop = S.askStill(bare[40], false, (x) => old.push(x)); await wait(300); stop(); expect(old).toHaveLength(1); expect(old[0]).toMatch(/-2\.jpg$/); expect(fs.readdirSync(dir)).toEqual([was]);
  jest.isolateModules(() => { S = require('../placePosters'); }); online = true; const got: string[] = []; S.askStill(bare[40], false, (x) => got.push(x.split('-').pop()!)); await wait(400);
  expect(got).toEqual(['2.jpg', '3.jpg']); expect(asked).toHaveLength(1); expect(asked[0].attribution).toBe(false); expect(fs.readdirSync(dir)).toEqual([name]);
});
test('never more than the limit on the phone, newest kept', async () => {
  const dir = `${g.__fsRoot}/cache/place-posters`; fs.mkdirSync(dir, { recursive: true });
  for (let i = 0; i < S.MAX_STILLS + 20; i++) fs.writeFileSync(`${dir}/old${i}-gulf-2.jpg`, 'x');
  fs.writeFileSync(`${dir}/older-0.jpg`, 'x');
  const u = (await ask(bare[20]))!; await wait(50);
  const left = fs.readdirSync(dir); expect(left.length).toBe(S.MAX_STILLS); expect(left).toContain(u.split('/').pop()); expect(left).not.toContain('older-0.jpg');
});
test('their own first photo shows on their own phone straight away, and goes when taken back', async () => {
  const p = bare[21]; expect(await ownPhotoFor(p.id)).toBeNull();
  fs.copyFileSync('test/fixtures/photos/says-where.jpg', `${g.__fsRoot}/cache/own.jpg`);
  const [c] = await submitPhotos(p, [`file://${g.__fsRoot}/cache/own.jpg`], { caption: '', creditName: 'Sam' });
  if (c) { expect((await ownPhotoFor([p.id]))?.id).toBe(c.id); await withdrawContribution(c.id); }
  expect(await ownPhotoFor(p.id)).toBeNull(); expect(c).toBeTruthy();
});
