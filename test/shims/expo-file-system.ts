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
export async function moveAsync({ from, to }: { from: string; to: string }) {
  fs.mkdirSync(path.dirname(p(to)), { recursive: true });
  fs.renameSync(p(from), p(to));
}
export async function getFreeDiskStorageAsync() {
  return g.__freeDisk ?? 50e9;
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

/** The newer File API, for reading a few bytes out of a large file. */
export const FileMode = { ReadOnly: 'r' } as const;
export class File {
  constructor(private uri: string) {}
  open() {
    const fd = fs.openSync(p(this.uri), 'r');
    return {
      offset: 0 as number | null, size: fs.fstatSync(fd).size as number | null,
      async readBytes(n: number) { const b = new Uint8Array(n), got = fs.readSync(fd, b, 0, n, this.offset); this.offset! += got; return b.slice(0, got); },
      close() { fs.closeSync(fd); },
    };
  }
}
