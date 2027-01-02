import { allBackedUp, backupLine, backupWords } from '../backupWords';

const b = (x: object) => ({ journeys: 1, roads: 1, discoveries: 1, photos: 9, waiting: 0, stuck: 0, onlyHere: 0, ...x });
test('it is only ever all backed up when it is', () => {
  for (const waiting of [0, 2]) for (const stuck of [0, 1, 3]) for (const onlyHere of [0, 4]) {
    const s = b({ waiting, stuck, onlyHere }), w = backupWords(s), all = !waiting && !stuck && !onlyHere, said = [w.line, ...w.notes, backupLine('a@b.c', s)].join(' ');
    expect(allBackedUp(s)).toBe(all); expect(/all of this is backed up|everything/i.test(said)).toBe(all); expect(w.worry).toBe(!all);
    if (stuck) expect(said).toMatch(new RegExp(`${stuck} photos? (isn|aren)’t backed up`));
    if (stuck || onlyHere) expect(said).toMatch(/safe on this phone|only on this phone/), expect(said).toContain('Export all my data');
  }
});
test('walks, notes and pins the backup has no room for are named, and nothing is called backed up', () => {
  const say = (kept: object) => { const s = b({ kept: { walks: 0, notes: 0, pins: 0, ...kept } }), w = backupWords(s); return { all: allBackedUp(s), line: w.line, note: w.notes[0], way: backupLine('a@b.c', s), copy: w.notes[1] }; };
  expect(say({}).all).toBe(true);
  expect(say({ walks: 3, notes: 2, pins: 14 })).toMatchObject({ all: false, line: 'The rest is backed up.', note: '3 walks, the notes and purposes on 2 trips and 14 pins are only on this phone. The backup can’t hold them yet, so if you lose this phone, they’re gone.', way: 'Signed in as a@b.c. Some things are only on this phone' });
  expect(say({ walks: 1 }).note).toBe('1 walk is only on this phone. The backup can’t hold it yet, so if you lose this phone, it’s gone.');
  expect(say({ notes: 1 }).note).toMatch(/^The notes and purposes on 1 trip are only on this phone/);
  expect(say({ pins: 1 }).copy).toContain('Export all my data');
  for (const f of ['src/app/account.tsx', 'src/app/privacy.tsx']) expect((require('fs') as typeof import('fs')).readFileSync(f, 'utf8')).toContain('{NOT_YET_BACKED_UP}');
});
test('no page says it another way', () => {
  const { readFileSync, readdirSync } = require('fs') as typeof import('fs');
  const says = (readdirSync('src', { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !f.includes('__tests__') && /all backed up|everything (is|’s) (backed|safe)|everything comes back|Backed up as/i.test(readFileSync(`src/${f}`, 'utf8').replace(/\/\*[^]*?\*\/|\/\/.*/g, '')));
  expect(says).toEqual([]);
});

test('the support page quotes what Account and backup really says', () => {
  const page = require('fs').readFileSync(require('path').join(__dirname, '../../../docs/legal/SUPPORT.md'), 'utf8') as string, all = b({}), some = b({ kept: { walks: 2, notes: 0, pins: 1 } });
  for (const x of [all, some]) expect(page).toContain(`"${backupWords(x as any).line.replace(/\.$/, '')}"`);
  expect(page).not.toMatch(/All backed up|marked as been/); expect(page).toContain('come back as Want to go');
});

describe('once walks, notes, trip photos and pins are saved online too', () => {
  const { allBackedUp, backupLine, backupWords, BACKED_UP_NOW } = require('../backupWords') as typeof import('../backupWords');
  const b = (x: object = {}, o: object = {}) => ({ journeys: 3, roads: 9, discoveries: 1, photos: 4, waiting: 0, stuck: 0, onlyHere: 0, kept: { walks: 0, notes: 0, pins: 0 }, online: { going: 0, coming: 0, noRoom: 0, smaller: 0, ...o }, ...x });
  test('all of it, and only then', () => {
    expect(backupWords(b())).toEqual({ line: 'All of this is backed up.', worry: false, notes: [] }); expect(allBackedUp(b())).toBe(true); expect(backupLine('a@example.com', b())).toBe('Signed in as a@example.com');
    for (const o of [{ going: 2 }, { coming: 1 }, { noRoom: 3 }]) { expect(allBackedUp(b({}, o))).toBe(false); expect(backupWords(b({}, o)).line).toBe('The rest is backed up.'); expect(backupWords(b({}, o)).notes.length).toBeGreaterThan(0); }
  });
  test('few words for what isn’t yet, and why', () => {
    expect(backupWords(b({}, { going: 2 })).notes).toEqual(['2 photos still to save. They go up by themselves on Wi-Fi.']);
    expect(backupWords(b({}, { coming: 1 })).notes).toEqual(['1 photo still to come to this phone. It comes by itself on Wi-Fi.']);
    expect(backupWords(b({}, { smaller: 1 })).notes).toEqual(['1 photo is saved online a little smaller than here.']);
    expect(backupWords(b({ onlyHere: 2 })).notes[0]).toBe('2 photos and videos are only on this phone. Videos and your profile photo aren’t saved online yet.');
    expect(backupWords(b({}, { noRoom: 1 })).notes[0]).toMatch(/no room online/);
    expect(BACKED_UP_NOW).toMatch(/Not yet: videos and your profile photo/);
  });
});

test('deleted on another phone and still here: said, and never called all backed up', () => {
  const none = { drives: 0, places: 0, walks: 0, notes: 0, pins: 0, boards: 0, other: 0, photos: 0 }, b = (away: object) => ({ journeys: 3, roads: 9, discoveries: 1, photos: 4, waiting: 0, stuck: 0, onlyHere: 0, away: { ...none, ...away } });
  expect(allBackedUp(b({}))).toBe(true); expect(backupWords(b({})).line).toBe('All of this is backed up.');
  for (const k of Object.keys(none)) { expect(allBackedUp(b({ [k]: 1 }))).toBe(false); expect(backupWords(b({ [k]: 1 })).line).toBe('The rest is backed up.'); }
  expect(backupWords(b({ walks: 1, drives: 2, other: 4 })).notes[0]).toBe('1 walk, 2 drives and some other things were deleted from your backup on another phone. They’re still here, but only on this phone.');
  expect(backupLine('a@example.com', b({ places: 1 }))).toMatch(/Some things are only on this phone$/);
});
