/** Fake expo-file-system (legacy API) backed by a temporary folder on disk. */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const g = globalThis as any;
g.__fsRoot ??= fs.mkdtempSync(path.join(os.tmpdir(), 'rlt-fs-'));
export const documentDirectory = `file://${g.__fsRoot}/`;
export const cacheDirectory = `file://${g.__fsRoot}/cache/`;
export const EncodingType = { UTF8: 'utf8', Base64: 'base64' } as const;

const p = (uri: string) => uri.replace(/^file:\/\//, '');

export async function getInfoAsync(uri: string) {
  try {
    const s = fs.statSync(p(uri));
    return { exists: true, isDirectory: s.isDirectory(), size: s.size, uri };
  } catch {
    return { exists: false, isDirectory: false, uri };
  }
}
export async function readAsStringAsync(uri: string, o?: { encoding?: string }) {
  return fs.readFileSync(p(uri)).toString(o?.encoding === 'base64' ? 'base64' : 'utf8');
}
export async function writeAsStringAsync(uri: string, data: string, o?: { encoding?: string }) {
  fs.mkdirSync(path.dirname(p(uri)), { recursive: true });
  fs.writeFileSync(p(uri), Buffer.from(data, o?.encoding === 'base64' ? 'base64' : 'utf8'));
}
export async function makeDirectoryAsync(uri: string) {
  fs.mkdirSync(p(uri), { recursive: true });
}
export async function copyAsync({ from, to }: { from: string; to: string }) {
  fs.mkdirSync(path.dirname(p(to)), { recursive: true });
  fs.copyFileSync(p(from), p(to));
}
export async function deleteAsync(uri: string, o?: { idempotent?: boolean }) {
  try {
    fs.rmSync(p(uri), { recursive: true, force: !!o?.idempotent });
  } catch (e) {
    if (!o?.idempotent) throw e;
  }
}
export async function readDirectoryAsync(uri: string) {
  return fs.readdirSync(p(uri));
}
