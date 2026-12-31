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
    return { exists: true, isDirectory: s.isDirectory(), size: s.size, uri, modificationTime: s.mtimeMs / 1000 };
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

export async function moveAsync({ from, to }: { from: string; to: string }) {
  fs.mkdirSync(path.dirname(p(to)), { recursive: true });
  fs.renameSync(p(from), p(to));
}
export async function downloadAsync(url: string, to: string, opts?: { headers?: Record<string, string> }) {
  const r = await fetch(url, { headers: opts?.headers }), b = Buffer.from(await r.arrayBuffer());
  fs.mkdirSync(path.dirname(p(to)), { recursive: true });
  fs.writeFileSync(p(to), b);
  return { status: r.status, uri: to };
}
/** Free space on the phone: tests set g.__fsFree; writing through a file handle uses it up. */
export const getFreeDiskStorageAsync = async () => g.__fsFree ?? 50e9;

export const FileMode = { ReadWrite: 'rw', ReadOnly: 'r', WriteOnly: 'w', Append: 'wa', Truncate: 'wt' } as const;
/** The newer File, as far as the app uses it: open for reading or writing a piece at a time. */
export class File {
  constructor(public uri: string) {}
  open(mode: string) {
    const fd = fs.openSync(p(this.uri), mode === 'r' ? 'r' : 'r+');
    let at = 0;
    g.__fsOpen = (g.__fsOpen ?? 0) + 1;
    return {
      get offset() { return at; },
      set offset(v: number) { at = v; },
      get size() { return fs.fstatSync(fd).size; },
      async readBytes(n: number) {
        g.__fsBiggest = Math.max(g.__fsBiggest ?? 0, n);
        const b = Buffer.alloc(n), got = fs.readSync(fd, b, 0, n, at);
        at += got;
        return new Uint8Array(b.buffer, b.byteOffset, got).slice();
      },
      async writeBytes(b: Uint8Array) {
        if (g.__fsFree != null) { if (b.length > g.__fsFree) throw new Error('No space left on device'); g.__fsFree -= b.length; }
        g.__fsOnWrite?.();
        fs.writeSync(fd, b, 0, b.length, at);
        at += b.length;
      },
      close() { fs.closeSync(fd); g.__fsOpen--; },
    };
  }
}
