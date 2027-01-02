/** An iPhone build with saving online on goes to the test iPhone and no further (tools/ios/keep-mark.mjs, docs/BACKUP_SWITCH_ON.md). */
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as path from 'node:path';

const ROOT = path.join(__dirname, '../..'), yml = fs.readFileSync(path.join(ROOT, '.github/workflows/ios.yml'), 'utf8');
const run = (args: string[], env: Record<string, string> = {}) => new Promise<{ code: number | null; said: string }>((done) => {
  const p = spawn('node', [path.join(ROOT, 'tools/ios/keep-mark.mjs'), ...args], { env: { PATH: process.env.PATH!, ...env } as any }); let said = '';
  p.stdout.on('data', (b) => { said += b; }); p.stderr.on('data', (b) => { said += b; }); p.on('close', (code) => done({ code, said }));
});

test('an archive: a marked one, and a later one that doesn’t say, are refused. Those from before go on', async () => {
  expect(await run(['archive', '300', 'yes'])).toMatchObject({ code: 1, said: expect.stringContaining('test iPhone only') });
  expect((await run(['archive', '300', 'no'])).code).toBe(0);
  for (const odd of ['', 'maybe']) expect((await run(['archive', '300', odd])).code).toBe(1);
  expect((await run(['archive', '169', ''])).code).toBe(0); expect((await run(['archive', '169', 'yes'])).code).toBe(1); expect((await run(['archive', '', 'no'])).code).toBe(1);
});

test('beta review: by the name of the run that made it, and not when GitHub doesn’t say', async () => {
  const title: Record<number, string> = { 300: 'iPhone app, TEST PHONES ONLY, keep_online=yes', 299: 'iPhone app, keep_online=no', 298: 'A change that says keep_online=yes or not', 169: 'iPhone app' };
  const all = Array.from({ length: 200 }, (_, i) => ({ run_number: 300 - i, display_title: title[300 - i] ?? 'x' })); let ok = true;
  const s = http.createServer((q, r) => { const page = Number(new URL(q.url!, 'http://x').searchParams.get('page')); r.statusCode = ok ? 200 : 403; r.end(JSON.stringify({ workflow_runs: all.slice((page - 1) * 100, page * 100) })); });
  await new Promise<void>((f) => s.listen(0, '127.0.0.1', f));
  const env = { GITHUB_API_URL: `http://127.0.0.1:${(s.address() as any).port}`, GITHUB_REPOSITORY: 'a/b', GITHUB_TOKEN: 'x' }, of = async (n: number) => (await run(['run', String(n)], env)).code;
  try {
    expect([await of(300), await of(299), await of(298), await of(169), await of(999)]).toEqual([1, 0, 1, 0, 1]); // 169, on the second page: today's approved ones
    ok = false; expect(await of(299)).toBe(1); expect(await of(169)).toBe(1);
  } finally { s.close(); }
});

test('the workflow marks every signed build, and asks before anything goes to Apple', () => {
  const at = (x: string) => { expect(yml).toContain(x); return yml.indexOf(x); };
  expect(at("run-name: ${{ inputs.testflight && (inputs.keep_online && 'iPhone app, TEST PHONES ONLY, keep_online=yes' || 'iPhone app, keep_online=no') || '' }}")).toBeGreaterThan(0);
  expect(at('Add :RLTKeepOnline string $M')).toBeLessThan(at('for f in "$APP"/Frameworks/*'));
  expect(at('keep-mark.mjs run "$BUILD"')).toBeLessThan(at('beta-review.mjs "$BUILD"'));
  expect(at('keep-mark.mjs archive')).toBeLessThan(at('Make a temporary signing certificate'));
});
