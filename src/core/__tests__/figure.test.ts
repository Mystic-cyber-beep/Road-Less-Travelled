import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { CARRY, HAIR, SKIN, WHO, isPerson, paint, personId, readFigure, readPerson, unpack } from '../figure';
import { DEFAULT_LOOK, markerFor, onFoot, readLook, readMarker, spriteOf, travelMarker, walkerOf } from '../vehicleMarkers';

const me = { who: 'a', skin: 3, hair: 1 } as const;

describe('the little person you choose to be', () => {
  test('nobody who already had one is changed, and nothing unknown is believed', () => {
    const before = readLook({ drive: '4wd', walk: 'walkhat', trail: false, rest: 'walk' });
    expect(before.figure).toBeNull();
    expect([walkerOf(before), markerFor(before, 'walk'), travelMarker(before, 'walk')]).toEqual(['walkhat', 'walkhat', 'walkhat']);
    expect(readFigure({ who: 'c', skin: 1, hair: 1 })).toBeNull();
    expect(readFigure({ who: 'b', skin: 99, hair: '1' })).toEqual({ who: 'b', skin: null, hair: null });
  });
  test('the same figure for the map, a walk and the people you share with; a dot stays a dot', () => {
    const look = { ...DEFAULT_LOOK, walk: 'walkdog' as const, figure: me };
    expect([walkerOf(look), markerFor(look, 'walk'), travelMarker(look, 'walk')]).toEqual(['pa331', 'pa331', 'pa331']);
    expect(markerFor(look)).toBe('car');
    expect(walkerOf({ ...look, walk: 'dot' })).toBe('dot');
    expect(onFoot('pa331')).toBe(true);
    expect(spriteOf('pa331', 90, 0, 2)).toEqual({ n: 18, turn: 0 });
  });
  test('every one of them fits the live server and is read back; a newer kind of person is still a person', () => {
    for (const who of WHO) for (const carry of CARRY) SKIN.forEach((_, skin) => HAIR.forEach((__, hair) => {
      const id = personId({ who, skin, hair }, carry);
      expect(id).toMatch(/^[a-z0-9]{1,12}$/);
      expect(readPerson(id)).toEqual({ who, carry, skin, hair });
    }));
    expect(['pa012', 'walk', 'pz9999', 'pa990', 'truck', 'spaceship', null].map(readMarker)).toEqual(['pa012', 'walk', 'walk', 'walk', 'truck', 'dot', 'dot']);
    expect(isPerson('pa099')).toBe(false);
  });
  const dir = path.join(__dirname, '../../../assets/figures'), files = fs.readdirSync(dir);
  test('each set has the 24 map pictures and three big ones, and altogether they stay small', () => {
    expect(files).toHaveLength(WHO.length * CARRY.length);
    for (const f of files) {
      const set = unpack(new Uint8Array(fs.readFileSync(path.join(dir, f))));
      expect(set.map((x) => x.name)).toEqual([...[0, 1, 2].flatMap((s) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => `${i}-${s}`)), 'big-0', 'big-1', 'big-2']);
      expect(set[24].skin).toBeGreaterThan(5);
      expect(set[0].hair + set[4].hair).toBeGreaterThan(5);
    }
    expect(files.reduce((n, f) => n + fs.statSync(path.join(dir, f)).size, 0)).toBeLessThan(1_100_000);
  });
  test('colouring changes the skin and hair colours and nothing else, and the picture is still sound', () => {
    const x = unpack(new Uint8Array(fs.readFileSync(path.join(dir, 'apack.zip'))))[24], dark = paint(x, 4, 0), fair = paint(x, 0, 0);
    expect(dark).toHaveLength(x.png.length);
    const at = Buffer.from(dark).indexOf('PLTE'), n = Buffer.from(dark).readUInt32BE(at - 4), changed = [...dark].flatMap((v, i) => (v !== x.png[i] ? [i] : []));
    expect(Math.min(...changed)).toBeGreaterThanOrEqual(at + 4);
    // the crc of the list may change too (the four bytes after it), and nothing past that
    expect(changed.filter((i) => i >= at + 4 + (x.skin + x.hair) * 3).every((i) => i >= at + 4 + n && i < at + 8 + n)).toBe(true);
    expect(Buffer.from(dark).readUInt32BE(at + 4 + n)).toBe((zlib as any).crc32(dark.subarray(at, at + 4 + n)));
    const light = (b: Uint8Array) => b.subarray(at + 4, at + 4 + x.skin * 3).reduce((a, v) => a + v, 0);
    expect(light(dark)).toBeLessThan(light(fair) * 0.6);
  });
});
