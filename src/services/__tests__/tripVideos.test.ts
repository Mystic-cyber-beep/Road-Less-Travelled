/**
 * Videos in a trip story: the person's own files, kept on this phone, at the stop they choose. The native
 * parts (the phone's chooser, the player) are stand-ins here; the files and the database are real.
 */
import * as path from 'node:path';
import { suggestStop } from '../../core/tripStory';

const CLIP = `file://${path.join(__dirname, '../../../assets/demo/clip.mp4')}`, T = Date.UTC(2026, 5, 4, 23, 18), MIN = 60_000;
const g = globalThis as any;
let picked: any[] = [], asked: any = null;

function load(o: { video?: boolean } = {}) {
  jest.resetModules();
  jest.doMock('expo-image-picker', () => ({ launchImageLibraryAsync: async (x: any) => { asked = x; if (picked[0] === 'no room') throw new Error('ENOSPC'); return { canceled: !picked.length, assets: picked }; } }), { virtual: true });
  if (o.video === false) jest.doMock('expo-video', () => { throw new Error("Cannot find native module 'ExpoVideo'"); }, { virtual: true });
  else jest.doMock('expo-video', () => ({ VideoView: () => null, useVideoPlayer: () => null, createVideoPlayer: () => ({ generateThumbnailsAsync: async () => [{ still: true }], release() {} }) }), { virtual: true });
  jest.doMock('../cloud', () => ({ signOut: async () => {}, deleteAccountRemote: async () => {}, cloud: () => null }));
  jest.doMock('expo-image-manipulator', () => ({
    SaveFormat: { JPEG: 'jpeg' },
    ImageManipulator: { manipulate: (x: any) => ({ renderAsync: async () => {
      if (!x?.still) throw new Error('photos are kept as they are in tests');
      const fs = require('expo-file-system/legacy'), uri = `${fs.cacheDirectory}still.jpg`;
      return { saveAsync: async () => { await fs.writeAsStringAsync(uri, 'a still'); return { uri }; } };
    } }) },
  }));
  return {
    trips: require('../tripStories') as typeof import('../tripStories'), pins: require('../pins') as typeof import('../pins'), exp: require('../dataExport') as typeof import('../dataExport'), imp: require('../dataImport') as typeof import('../dataImport'),
    store: require('../../state/store') as typeof import('../../state/store'), db: require('../../data/db') as typeof import('../../data/db'), fs: require('expo-file-system/legacy') as any, video: require('../videoPlayer') as typeof import('../videoPlayer'),
  };
}
type M = ReturnType<typeof load>;
const there = async (m: M, uri: any) => (await m.fs.getInfoAsync(uri)).exists as boolean;
/** what the phone's chooser hands over: a copy in the app's cache */
async function choose(m: M, o: Record<string, unknown> = {}) {
  const uri = `${m.fs.cacheDirectory}ImagePicker/${Math.random().toString(36).slice(2)}.MOV`;
  await m.fs.copyAsync({ from: CLIP, to: uri });
  return { uri, type: 'video', duration: 6000, width: 480, height: 270, fileSize: 59_005, ...o };
}
async function trip(o: { video?: boolean } = {}) {
  require('expo-sqlite').__resetAll();
  const m = load(o);
  m.store.store.set({ me: { ...m.store.store.get().me, id: 'u1' } });
  const b = await m.pins.createBoard({ name: 'Weekend' });
  await m.trips.makeTrip(b.id, 'Australia/Adelaide');
  const lunch = await m.trips.saveStop(b.id, null, { name: 'Lunch', start: T - 20 * MIN, end: T + 20 * MIN }), beach = await m.trips.saveStop(b.id, null, { name: 'Beach', start: T + 180 * MIN, end: T + 200 * MIN });
  return { m, b, lunch, beach, story: async () => (await m.trips.loadStory(b.id))! };
}
beforeEach(() => { picked = []; g.__answer = undefined; g.__alerts.length = 0; g.__fsFree = undefined; });
beforeAll(() => { g.__alerts ??= []; });

test('a chosen video is kept on this phone with its own time, a still and its length; its time only suggests a stop', async () => {
  const { m, b, beach, story } = await trip(), a = await choose(m);
  picked = [a];
  const [id] = await m.trips.pickPhotos(b.id, beach, 'Australia/Adelaide');
  expect(asked.mediaTypes).toEqual(['images', 'videos']);
  const s = await story(), v = s.stops.find((x) => x.name === 'Beach')!.media[0];
  // it stays where the person put it, whatever its clock says
  expect(v).toMatchObject({ id, kind: 'video', takenAt: T, takenZoneAssumed: false, durationMs: 6000, missing: false });
  expect(suggestStop(v.takenAt, s.stops)!.name).toBe('Lunch');
  expect(v.uri).toMatch(/\/photos\/[\w-]+\.mov$/);
  expect(await there(m, v.uri)).toBe(true); expect(await there(m, v.poster)).toBe(true);
  expect(await there(m, a.uri)).toBe(false); // the chooser's copy became ours: the space isn't used twice
  expect(await there(m, `${m.fs.cacheDirectory}still.jpg`)).toBe(false);
  expect(await there(m, CLIP)).toBe(true); // and the original is untouched
  // moved only when told to
  await m.trips.movePhoto(id, suggestStop(v.takenAt, s.stops)!.id);
  expect((await story()).stops.find((x) => x.name === 'Lunch')!.media.map((x) => x.id)).toEqual([id]);
  expect((await m.trips.listTrips())[0].media).toBe('1 video');
});

test('a very long video asks first; left out, nothing of it stays behind', async () => {
  const { m, b, lunch, story } = await trip(), a = await choose(m, { duration: 14 * MIN, fileSize: 1.9e9 });
  picked = [a]; g.__answer = 'Leave it out'; g.__fsFree = 6e9;
  expect(await m.trips.pickPhotos(b.id, lunch, 'UTC')).toEqual([]);
  expect(g.__alerts[0]).toMatchObject({ title: 'Keep this video in the trip?', buttons: ['Leave it out', 'Keep it'] });
  expect(g.__alerts[0].text).toMatch(/14 min long and takes 1\.9 GB.*6\.0 GB would be left/);
  expect(await there(m, a.uri)).toBe(false);
  picked = [await choose(m, { duration: 14 * MIN, fileSize: 1.9e9 })]; g.__answer = 'Keep it';
  expect(await m.trips.pickPhotos(b.id, lunch, 'UTC')).toHaveLength(1);
  expect((await story()).stops.find((x) => x.name === 'Lunch')!.media).toHaveLength(1);
});

test('no room, or a file that went before it could be kept: said, and no half a story', async () => {
  const { m, b, lunch, story } = await trip(), a = await choose(m);
  await m.fs.deleteAsync(a.uri);
  picked = [a, await choose(m)];
  expect(await m.trips.pickPhotos(b.id, lunch, 'UTC')).toHaveLength(1);
  expect((await story()).stops.find((x) => x.name === 'Lunch')!.media).toHaveLength(1);
  picked = ['no room'];
  expect(await m.trips.pickPhotos(b.id, lunch, 'UTC')).toEqual([]);
});

test('without the player in the build, videos are not offered and the rest works', async () => {
  const { m, b, lunch, story } = await trip({ video: false });
  expect(m.video.canPlayVideos()).toBe(false);
  expect(await m.video.clipStill(CLIP, 6000)).toBeNull();
  await m.fs.writeAsStringAsync(`${m.fs.cacheDirectory}a.jpg`, 'jpeg');
  picked = [{ uri: `${m.fs.cacheDirectory}a.jpg`, type: 'image' }];
  expect(await m.trips.pickPhotos(b.id, lunch, 'UTC')).toHaveLength(1);
  expect(asked.mediaTypes).toEqual(['images']);
  expect((await story()).stops.find((x) => x.name === 'Lunch')!.media[0].kind).toBe('photo');
});

test('a video whose file has gone is missing, not broken; taken out, its files go with it', async () => {
  const { m, b, lunch, story } = await trip();
  picked = [await choose(m), await choose(m)];
  const [one, two] = await m.trips.pickPhotos(b.id, lunch, 'UTC'), get = async (id: string) => (await story()).stops.flatMap((s) => s.media).find((x) => x.id === id);
  await m.fs.deleteAsync((await get(one))!.uri);
  expect(await get(one)).toMatchObject({ missing: true, kind: 'video' });
  const v = (await get(two))!;
  await m.trips.removePhoto(two);
  expect(await get(two)).toBeUndefined();
  expect(await there(m, v.uri)).toBe(false); expect(await there(m, v.poster)).toBe(false);
});

test('videos go with the trip, and with "delete everything"', async () => {
  const { m, b, lunch, story } = await trip(), add = async () => { picked = [await choose(m)]; await m.trips.pickPhotos(b.id, lunch, 'UTC'); return (await story()).stops.flatMap((s) => s.media)[0]; };
  const v = await add();
  await m.trips.deleteTrip(b.id);
  expect(await there(m, v.uri)).toBe(false); expect(await there(m, v.poster)).toBe(false);
  await m.trips.makeTrip(b.id);
  picked = [await choose(m)];
  await m.trips.pickPhotos(b.id, null, 'UTC');
  const w = (await story()).loose[0];
  expect(await there(m, w.uri)).toBe(true);
  await m.exp.deleteEverything();
  expect(await there(m, w.uri)).toBe(false); expect(await there(m, w.poster)).toBe(false);
  expect(await (await m.db.getDb()).getAllAsync('SELECT * FROM trip_media')).toEqual([]);
});

test('an export says which video goes where, not where it was taken, and a restore from the small file says plainly it holds no videos', async () => {
  const { m, b, lunch, story } = await trip();
  picked = [await choose(m)];
  await m.trips.pickPhotos(b.id, lunch, 'UTC');
  const { data } = await m.exp.exportData(), file = JSON.stringify(data), v = (await story()).stops.flatMap((s) => s.media)[0];
  const row = data.tripStories!.media![0];
  expect(row).toMatchObject({ kind: 'video', event_id: lunch });
  expect(Object.keys(row).filter((k) => /lat|lon|gps|place|loc/i.test(k))).toEqual([]);
  expect(file.length).toBeLessThan(20_000); // no video inside
  // on another phone
  await m.fs.deleteAsync(v.uri);
  require('expo-sqlite').__resetAll();
  const n = load();
  n.store.store.set({ me: { ...n.store.store.get().me, id: 'u2' } });
  const r = await n.imp.importBackup(n.imp.parseBackup(file));
  expect(r).toMatchObject({ trips: 1, videosMissing: 1, photosMissing: 0 });
  expect(n.imp.summaryText(r)).toMatch(/1 of your own video isn’t on this phone and this kind of backup file doesn’t hold videos/);
});

test('the screen is held on, let go once, and let go by itself after a while', async () => {
  const did: string[] = [];
  jest.resetModules();
  jest.doMock('expo', () => ({ requireOptionalNativeModule: () => ({ activate: async () => { did.push('on'); }, deactivate: async () => { did.push('off'); } }) }), { virtual: true });
  const { holdAwake } = require('../keepAwake') as typeof import('../keepAwake'), soon = (ms = 5) => new Promise((ok) => setTimeout(ok, ms));
  const free = holdAwake();
  await soon(); expect(did).toEqual(['on']);
  free(); free();
  await soon(); expect(did).toEqual(['on', 'off']);
  holdAwake(20);
  await soon(60); expect(did).toEqual(['on', 'off', 'on', 'off']);
  jest.dontMock('expo');
});
