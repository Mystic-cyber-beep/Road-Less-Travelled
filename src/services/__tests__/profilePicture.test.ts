/** Your own picture: kept, replaced, removed and deleted on this phone only. The "photos" are made-up bytes. */
import * as FS from 'expo-file-system/legacy';
const EXIF = 'EXIF-GPS-34.0,138.0';
let size = { width: 3000, height: 2000 }, fail = '', made: { from: string; crop?: any; resize?: any }[] = [], n = 0;
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: { manipulate: (from: string) => {
    const job: any = { from }; let s = { ...size }; made.push(job);
    const ctx: any = {
      crop: (c: any) => { job.crop = c; s = { width: c.width, height: c.height }; return ctx; },
      resize: (r: any) => { job.resize = r; const k = r.width ? r.width / s.width : r.height / s.height; s = { width: Math.round(s.width * k), height: Math.round(s.height * k) }; return ctx; },
      renderAsync: async () => { if (fail === 'open') throw new Error('not a picture'); return { ...s, saveAsync: async () => {
        const uri = `${FS.cacheDirectory}ImageManipulator/${++n}.jpg`; await FS.writeAsStringAsync(uri, `pixels ${n}`); return { uri, ...s }; } }; },
    };
    return ctx;
  } },
}));
jest.mock('../cloud', () => ({ signOut: async () => {}, deleteAccountRemote: async () => {} })); // never a real server
let picked: any = null;
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: async () => picked }), { virtual: true });
const dbm = require('../../data/db') as typeof import('../../data/db');
const { store, DEFAULT_ME } = require('../../state/store') as typeof import('../../state/store');
const S = require('../profilePicture') as typeof import('../profilePicture');
const C = require('../../core/profilePicture') as typeof import('../../core/profilePicture');
const files = async (d: string) => FS.readDirectoryAsync(`${d}`).catch(() => [] as string[]);
const PHOTOS = `${FS.documentDirectory}photos/`;
const mine = async () => (await files(PHOTOS)).filter((f) => f.startsWith('me-'));
const now = () => S.pictureOf(store.get().me.id);
const pick = async () => {
  const uri = `${FS.cacheDirectory}ImagePicker/x${++n}.jpg`;
  await FS.writeAsStringAsync(uri, EXIF); picked = { canceled: false, assets: [{ uri }] };
  return (await S.pickPicture())!;
};
beforeAll(async () => { await FS.writeAsStringAsync(`${PHOTOS}trip.jpg`, 'a trip photo'); });
beforeEach(() => { made = []; fail = ''; size = { width: 3000, height: 2000 }; });

test('nothing chosen: the emoji stays, as it always was', async () => {
  await S.loadPicture();
  expect(now()).toBeNull();
  expect(store.get().me.emoji).toBe(DEFAULT_ME.emoji);
});
test('choosing a photo keeps a small new square, and no copy that says where it was taken', async () => {
  const w = await pick();
  expect(made[0].resize).toEqual({ width: 2048 });
  expect(await files(`${FS.cacheDirectory}ImagePicker/`)).toEqual([]);
  await S.savePicture(w, { zoom: 2, x: 0, y: 0 });
  expect(made[1].crop.width).toBe(made[1].crop.height); expect(made[1].resize).toEqual({ width: 512, height: 512 });
  const [f, ...more] = await mine(); expect(more).toEqual([]);
  expect(await FS.readAsStringAsync(PHOTOS + f)).toMatch(/^pixels/);
  expect(now()).toEqual({ use: 'photo', photo: f }); expect(S.photoUri(now())).toBe(PHOTOS + f);
  expect(await files(`${FS.cacheDirectory}ImageManipulator/`)).toEqual([]);
  S.forgetPicture(); await S.loadPicture(); // opened again
  expect(now()).toEqual({ use: 'photo', photo: f });
});
test('changing your mind, or a photo that will not open, changes nothing', async () => {
  const before = now();
  picked = { canceled: true }; expect(await S.pickPicture()).toBeNull();
  fail = 'open'; await expect(pick()).rejects.toThrow();
  expect(await files(`${FS.cacheDirectory}ImagePicker/`)).toEqual([]);
  fail = ''; const w = await pick(); await S.discardWorking(w);
  expect(await files(`${FS.cacheDirectory}ImageManipulator/`)).toEqual([]);
  expect(now()).toEqual(before); expect(await mine()).toEqual([before!.photo]);
  await S.discardWorking({ uri: `${PHOTOS}trip.jpg`, width: 1, height: 1 }); // never anything but a temporary copy
  expect(await files(PHOTOS)).toContain('trip.jpg');
});
test('replacing keeps only the new one; if saving fails the old one stays', async () => {
  const old = now()!.photo!;
  const w = await pick(), db = await dbm.getDb(), run = db.runAsync.bind(db);
  (db as any).runAsync = async (sql: string, ...a: any[]) => { if (/kv/i.test(sql)) throw new Error('disk full'); return (run as any)(sql, ...a); };
  await expect(S.savePicture(w, C.CENTRED)).rejects.toThrow();
  (db as any).runAsync = run;
  expect(now()!.photo).toBe(old); expect(await mine()).toEqual([old]);
  await S.savePicture(w, C.CENTRED);
  expect(now()!.photo).not.toBe(old); expect(await mine()).toEqual([now()!.photo]);
});
test('an emblem or initials instead, the photo still there to go back to, then removed for good', async () => {
  const { photo } = now()!;
  await S.choosePicture({ use: 'emblem', emblem: 'wave' });
  expect(now()).toEqual({ use: 'emblem', emblem: 'wave', photo });
  await S.choosePicture({ use: 'initials' }); await S.choosePicture({ use: 'photo' });
  expect(now()).toEqual({ use: 'photo', emblem: 'wave', photo });
  await S.removePicture();
  expect(now()).toEqual({ use: 'emblem', emblem: 'wave' });
  expect(await mine()).toEqual([]); expect(await files(PHOTOS)).toContain('trip.jpg');
});
test('it follows you into an account, and never shows for anyone else on this phone', async () => {
  await S.savePicture(await pick(), C.CENTRED);
  const photo = now()!.photo;
  store.set({ me: { ...DEFAULT_ME, id: 'made-up-a' } }); await S.claim('made-up-a');
  expect(now()!.photo).toBe(photo);
  store.set({ me: { ...DEFAULT_ME, id: 'made-up-b' } }); await S.claim('made-up-b');
  expect(now()).toBeNull();
  await S.choosePicture({ use: 'emblem', emblem: 'camp' });
  store.set({ me: { ...DEFAULT_ME, id: 'made-up-a' } });
  expect(now()!.photo).toBe(photo); expect(await mine()).toEqual([photo]);
});
test('not in an export without photos, and nothing that talks to a server knows about it', async () => {
  const { exportData } = require('../dataExport') as typeof import('../dataExport');
  const out = JSON.stringify((await exportData()).data);
  expect(out).not.toContain(now()!.photo!); expect(out).not.toContain('me:picture');
  for (const f of ['cloud', 'sync', 'live', 'liveServer', 'sharedBoards', 'communityTest', 'bootstrap']) expect(require('fs').readFileSync(require('path').join(__dirname, `../${f}.ts`), 'utf8')).not.toMatch(/profilePicture|me:picture/);
});
test('"delete all my data" removes the photo and the choice', async () => {
  const { deleteEverything } = require('../dataExport') as typeof import('../dataExport');
  await deleteEverything();
  expect(await mine()).toEqual([]); expect(now()).toBeNull();
  expect(await dbm.kvGet('me:picture', null)).toBeNull();
  await S.loadPicture(); expect(now()).toBeNull();
});

describe('framing', () => {
  const img = { width: 3000, height: 2000 };
  test('the crop is always a square inside the photo, whatever the drag and zoom', () => {
    expect(C.cropOf(img, C.CENTRED)).toEqual({ originX: 500, originY: 0, width: 2000, height: 2000 });
    expect(C.cropOf(img, { zoom: 1, x: 9, y: 9 })).toEqual({ originX: 0, originY: 0, width: 2000, height: 2000 });
    expect(C.cropOf(img, { zoom: 2, x: -9, y: -9 })).toEqual({ originX: 2000, originY: 1000, width: 1000, height: 1000 });
    for (const s of [img, { width: 700, height: 1111 }, { width: 1, height: 1 }]) for (const z of [0.2, 1, 1.7, 99]) for (const m of [-2, -0.31, 0, 0.4]) {
      const c = C.cropOf(s, { zoom: z, x: m, y: -m });
      expect(c.width).toBe(c.height); expect(c.width).toBeGreaterThan(0);
      expect(c.originX).toBeGreaterThanOrEqual(0); expect(c.originY).toBeGreaterThanOrEqual(0);
      expect(c.originX + c.width).toBeLessThanOrEqual(s.width); expect(c.originY + c.height).toBeLessThanOrEqual(s.height);
    }
  });
  test('zooming keeps the middle where it is', () => {
    const a = C.settle(img, { zoom: 2, x: 0.2, y: 0.1 }), b = C.zoomed(img, a, 1.5), mid = (c: any) => [c.originX + c.width / 2, c.originY + c.height / 2];
    mid(C.cropOf(img, b)).forEach((v, i) => expect(Math.abs(v - mid(C.cropOf(img, a))[i])).toBeLessThanOrEqual(1));
    expect(C.zoomed(img, a, 0.01).zoom).toBe(1);
  });
});
test('initials, readable writing, and a damaged saved choice', () => {
  expect(['Alex Rivers', 'sam', '  ', 'Ana de la Cruz', 'émile', '李 雷', '🌻 Joy', 'Explorer B (test)', undefined].map(C.initialsOf)).toEqual(['AR', 'S', '', 'AC', 'É', '李雷', 'J', 'EB', '']);
  expect([C.inkOn('#FFD23F'), C.inkOn('#8338EC')]).toEqual(['#1B2620', '#FFFFFF']);
  expect(C.readPicture({ use: 'photo', photo: '../../etc/x' })).toEqual({ use: 'emoji' });
  expect(C.readPicture({ use: 'emblem', emblem: 'spaceship' })).toEqual({ use: 'emoji' });
  expect(C.readPicture('x')).toBeNull();
});
