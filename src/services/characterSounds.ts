import { strFromU8, unzipSync } from 'fflate';
import { SOUND_PACKS, TRY_PACK, characterFile } from '../config/characters';
import { Character, readCharacters, soundsIn } from '../core/characters';
import { kvGet, kvSet } from '../data/db';

/**
 * A character's made sounds: one file for each (a zip of short clips and a list of what each says), unpacked once into the app's own folder, so a
 * line is put together and played with no reception and nothing is asked of anyone. A pack that is missing or broken is the same as none.
 */
const CHOSEN = 'nav:character';
let all: Character[] | null = null;
export const characters = (): Character[] => (all ??= readCharacters(characterFile));
/** None chosen: the directions are as they always were. */
export async function chosenCharacter(): Promise<Character | null> {
  const id = await kvGet<string | null>(CHOSEN, null).catch(() => null);
  return characters().find((c) => c.id === id) ?? (TRY_PACK ? characters()[0] ?? null : null);
}
export const setCharacter = (id: string | null): Promise<void> => kvSet(CHOSEN, id);

export type Sounds = Map<string, string>;
/** A breath of nothing, for a car that was asleep and swallows the first half second. */
export const HUSH = '~';
const packs = new Map<string, Promise<Sounds | null>>();
/** What the list in a pack says is in it: what is said -> the name of its clip. */
export function readPack(zip: Record<string, Uint8Array>): Map<string, string> {
  const l = JSON.parse(strFromU8(zip['index.json'])) as { clips?: Record<string, string> };
  return new Map(Object.entries(l.clips ?? {}).filter(([, f]) => /^[\w-]+\.(mp3|m4a|wav)$/.test(f) && !!zip[f]));
}
async function unpack(name: string): Promise<Sounds | null> {
  const asset = SOUND_PACKS[name];
  if (asset == null) return null;
  const { Image } = require('react-native') as typeof import('react-native'), F = require('expo-file-system/legacy') as typeof import('expo-file-system/legacy');
  const uri = Image.resolveAssetSource(asset)?.uri ?? '';
  if (!uri || uri.startsWith('http')) return null;
  let file = uri;
  if (!uri.startsWith('file:')) { file = `${F.cacheDirectory}voice-${name}.zip`; await F.copyAsync({ from: uri, to: file }); } // inside the app on Android, where it can't be read
  const bytes = Uint8Array.from(atob(await F.readAsStringAsync(file, { encoding: F.EncodingType.Base64 })), (c) => c.charCodeAt(0)), zip = unzipSync(bytes), list = readPack(zip);
  const folder = `${F.documentDirectory}voices/${name}-${bytes.length}/`, done = `${folder}done`, out: Sounds = new Map([...list].map(([k, f]) => [k, folder + f]));
  if (!(await F.getInfoAsync(done)).exists) {
    await F.makeDirectoryAsync(folder, { intermediates: true });
    for (const f of new Set(list.values())) await F.writeAsStringAsync(folder + f, base64(zip[f]), { encoding: F.EncodingType.Base64 });
    await F.writeAsStringAsync(done, ''); // whole, or done again
  }
  return out;
}
const base64 = (b: Uint8Array): string => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
export const packOf = (c: Character): string | null => c.pack ?? TRY_PACK;
export function soundsOf(c: Character): Promise<Sounds | null> {
  const name = packOf(c);
  if (!name) return Promise.resolve(null);
  let p = packs.get(name);
  if (!p) { p = unpack(name).catch(() => null); packs.set(name, p); }
  return p;
}
/** The files for a whole line, in order. Null: some of it was never made, so the phone's own voice says all of it. */
export async function soundsFor(text: string, at: 'phone' | 'car'): Promise<string[] | null> {
  const c = await chosenCharacter(), s = c && (await soundsOf(c)), keys = s && soundsIn(text, (k) => s.has(k), c.unnamed);
  if (!s || !keys) return null;
  const files = keys.map((k) => s.get(k)!), hush = s.get(HUSH);
  return at === 'car' && hush ? [hush, ...files] : files;
}
