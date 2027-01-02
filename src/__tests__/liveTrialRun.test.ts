/** The practice run of live sharing's trial ("[live]"): its version of the app is its own, goes to nobody, and every part of the run is really run. */
import * as fs from 'fs';
import * as path from 'path';
const yaml = require('js-yaml');

const root = path.join(__dirname, '../..'), read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const wf = yaml.load(read('.github/workflows/live-test.yml')) as any, TAG = "contains(github.event.head_commit.message, '[live]')", ON = `\${{ ${TAG} && '1' || '' }}`;
const flows = fs.readdirSync(path.join(root, 'tools/live-test/flows')).filter((f) => /^\d.*\.yaml$/.test(f)).map((f) => f.replace(/\.yaml$/, ''));
const parts = new RegExp(`${TAG.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} && '([^']+)'`).exec(wf.env.ONLY)![1].split(' ');

test('the switch is on for "[live]" only, in the two jobs that look at it', () => {
  expect(wf.jobs.android.env).toEqual({ EXPO_PUBLIC_LIVE_PILOT: ON });
  expect(wf.jobs.iphone.env).toMatchObject({ EXPO_PUBLIC_LIVE_PILOT: ON, EXPO_PUBLIC_STORE: ON }); // as ios.yml makes Savannah's
  expect(wf.env).not.toHaveProperty('EXPO_PUBLIC_LIVE_PILOT'); expect(wf.jobs.outing.env).toBeUndefined();
  expect(wf.concurrency.group).toContain(`${TAG} && '-live' || ''`);
  for (const job of ['android', 'iphone']) expect(wf.jobs[job].if).not.toContain('[live]');
});

test('its app is kept under a name of its own, so neither walkthrough can pick up the other’s', () => {
  for (const [job, own, usual] of [['android', 'live-trial-apk', 'live-apk'], ['iphone', 'live-trial-simapp', 'live-simapp']]) {
    const keys = wf.jobs[job].steps.filter((s: any) => /^actions\/cache\//.test(s.uses ?? '')).map((s: any) => s.with.key);
    expect(keys).toEqual(Array(2).fill(`\${{ ${TAG} && '${own}' || contains(github.event.head_commit.message, '[ask]') && format('${usual.replace('live', 'ask')}-{0}', hashFiles('tools/live-test/ask-practice.js')) || '${usual}' }}-\${{ steps.key.outputs.k }}`));
  }
  expect(JSON.stringify(wf.jobs.outing)).not.toContain('live-trial');
});

test('no version anybody gets has the practice phones’ way in', () => {
  const ios = yaml.load(read('.github/workflows/ios.yml')) as any, android = yaml.load(read('.github/workflows/android.yml')) as any;
  expect(JSON.stringify(ios)).not.toContain('SAMPLE_DATA'); // not in one single step
  const given = Object.entries(android.jobs as Record<string, any>).filter(([, j]) => JSON.stringify(j).includes('LIVE_PILOT') || JSON.stringify(j).includes('"EXPO_PUBLIC_STORE"'));
  expect(given.length).toBeGreaterThan(1); for (const [name, j] of given) expect([name, JSON.stringify(j).includes('SAMPLE_DATA')]).toEqual([name, false]);
  const load = (env: Record<string, string>) => { const was = { ...process.env }; for (const k of ['EXPO_PUBLIC_STORE', 'EXPO_PUBLIC_LIVE_PILOT', 'EXPO_PUBLIC_SAMPLE_DATA']) delete process.env[k]; Object.assign(process.env, env); let r: any; jest.isolateModules(() => { r = require('../config/release'); }); process.env = was; return r.PRACTICE_TRIAL; };
  const S = { EXPO_PUBLIC_STORE: '1' }, L = { EXPO_PUBLIC_LIVE_PILOT: '1' }, D = { EXPO_PUBLIC_SAMPLE_DATA: '1' };
  expect(load({ ...S, ...L, ...D })).toBe(true); for (const e of [{}, S, L, D, { ...S, ...L }, { ...S, ...D }]) expect(load(e)).toBe(false);
});

test('every part named is there, and each of the trial’s own runs only when named', () => {
  const own = flows.filter((f) => /trial/.test(f)); expect(own).toHaveLength(8);
  for (const p of parts) expect(flows).toContain(p);
  for (const p of own) expect(parts).toContain(p);
  const run = read('tools/live-test/run.sh'); expect(run).toContain('{ [ "$n" = 03-trial-on ] || [[ "$n" = 5[1-7]-trial-* ]]; } && [[ " ${ONLY:-} " != *" $n "* ]] && continue');
  for (const p of own) expect(p === '03-trial-on' || /^5[1-7]-trial-/.test(p)).toBe(true);
  expect(run).toMatch(/\[\[ " \$\{ONLY:-\} " != \*" 03-trial-on "\* \]\] \|\| export RLT_TRIAL=1\nnpx tsx/); // the trial's rules go with the trial's app
});

test('every step a part asks for is one the throwaway server knows, and each place is a made-up one well away from any other walkthrough’s', () => {
  const server = read('tools/live-test/server.ts') + read('tools/live-test/trial.ts'), dir = path.join(root, 'tools/live-test/flows');
  const asked = fs.readdirSync(dir).filter((f) => /trial.*\.yaml$/.test(f)).flatMap((f) => [...fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/STEP: '?([a-z-]+)/g)].map((m) => m[1]));
  expect(asked.length).toBeGreaterThan(70);
  for (const a of new Set(asked)) expect([a, new RegExp(`^    '?${a}'?: async`, 'm').test(server) || server.includes(`'${a}': async`)]).toEqual([a, true]);
  expect(server).not.toMatch(/supabase\.co/); // nothing here knows the real one
});
