/** "Ask out loud" (plugins/withAsk.js): off, the made app has no microphone in it at all; on, only what listening needs is added. */
import * as fs from 'fs';
import * as path from 'path';
const plugin = require('../../plugins/withAsk.js');

const root = path.join(__dirname, '../..'), read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const NAV = { EXPO_PUBLIC_NAVIGATION: '1' }, ON = { ...NAV, EXPO_PUBLIC_ASK: '1' }, KEYS = ['EXPO_PUBLIC_NAVIGATION', 'EXPO_PUBLIC_ASK', 'EXPO_PUBLIC_STORE'];
const withEnv = <T,>(env: Record<string, string>, f: () => T): T => {
  const was = { ...process.env };
  for (const k of KEYS) delete process.env[k];
  Object.assign(process.env, env);
  try { return f(); } finally { for (const k of KEYS) if (was[k] === undefined) delete process.env[k]; else process.env[k] = was[k]; }
};
const offs: Record<string, string>[] = [{}, NAV, { EXPO_PUBLIC_ASK: '1' }, { ...NAV, EXPO_PUBLIC_ASK: '0' }, { ...ON, EXPO_PUBLIC_STORE: '1' }];
const app = JSON.parse(read('app.json')).expo;

test('off unless asked for, only with directions, and never for the stores; the app and the way it is made agree', () => {
  const is = (env: Record<string, string>) => withEnv(env, () => { let a: boolean; jest.isolateModules(() => { a = require('../config/release').ASK; }); return a!; });
  expect([is(ON), withEnv(ON, () => plugin.askOn())]).toEqual([true, true]);
  for (const env of offs) expect([env, is(env), withEnv(env, () => plugin.askOn())]).toEqual([env, false, false]);
});

test('off, the microphone is not in the made app: still blocked on Android, no words for the iPhone to ask with, nothing changed later', () => {
  for (const env of offs) {
    const config = JSON.parse(JSON.stringify(app)), before = JSON.stringify(config), made = withEnv(env, () => plugin(config));
    expect(made).toBe(config); expect(JSON.stringify(made)).toBe(before);
    expect(made.android.blockedPermissions).toContain(plugin.MIC); expect(made.android.permissions ?? []).not.toContain(plugin.MIC);
  }
  expect(app.plugins).toContain('./plugins/withAsk');
  const rest = JSON.stringify({ ...app, plugins: app.plugins.filter((p: unknown) => p !== './plugins/withAsk'), android: { ...app.android, blockedPermissions: [] } });
  expect(rest).not.toMatch(/NSMicrophone|NSSpeech|RECORD_AUDIO|RecognitionService/);
  expect(Object.keys(JSON.parse(read('package.json')).dependencies).filter((d) => /speech-recognition|voice|expo-(av|audio)$/i.test(d))).toEqual([]);
});

test('off, the iPhone’s part is an empty one, so no microphone or speech is even named in what Apple looks at', () => {
  const pod = read('modules/rlt-ask/ios/RltAsk.podspec'), off = read('modules/rlt-ask/ios/off/AskModule.swift');
  for (const k of KEYS) expect(pod).toContain(k); // the same three as above
  expect(pod).toMatch(/source_files\s*=\s*on \? 'on\/\*\.swift' : 'off\/\*\.swift'/);
  expect(off).not.toMatch(/Speech|AVFoundation|AVAudio|microphone/i);
});
test('and Android’s own part asks for nothing by itself', () => { expect(read('modules/rlt-ask/android/src/main/AndroidManifest.xml')).not.toMatch(/uses-permission|RecognitionService/); });

test('on: the microphone, the phone’s speech service, and plain words for why', async () => {
  const made = withEnv(ON, () => plugin(JSON.parse(JSON.stringify(app))));
  expect(made.android.permissions).toContain(plugin.MIC); expect(made.android.blockedPermissions).not.toContain(plugin.MIC);
  expect(made.android.blockedPermissions).toEqual(app.android.blockedPermissions.filter((p: string) => p !== plugin.MIC));
  const run = async (mod: any, modResults: any) => (await mod({ ...made, modResults, modRequest: { nextMod: async (c: any) => c } })).modResults;
  expect(await run(made.mods.ios.infoPlist, { a: 1 })).toEqual({ a: 1, ...plugin.WORDS });
  // the photo picker's own block, as it stands in the made file by then, is gone; and this is listed before it, so it runs after it
  const perms = (await run(made.mods.android.manifest, { manifest: { 'uses-permission': [{ $: { 'android:name': plugin.MIC, 'tools:node': 'remove' } }, { $: { 'android:name': 'x' } }] } })).manifest['uses-permission'];
  expect(perms).toEqual([{ $: { 'android:name': 'x' } }, { $: { 'android:name': plugin.MIC } }]);
  const names = app.plugins.map((p: any) => (Array.isArray(p) ? p[0] : p)); expect(names.indexOf('./plugins/withAsk')).toBeLessThan(names.indexOf('expo-image-picker'));
  expect((await run(made.mods.android.manifest, { manifest: {} })).manifest.queries).toEqual([{ intent: [{ action: [{ $: { 'android:name': plugin.EARS } }] }] }]);
});

test('nothing in it can keep a sound or send one anywhere itself', () => {
  for (const f of ['modules/rlt-ask/ios/on/AskModule.swift', 'modules/rlt-ask/android/src/main/java/app/roadlesstravelled/ask/AskModule.kt']) {
    const s = read(f); expect(s).not.toMatch(/AVAudioFile|AVAudioRecorder|MediaRecorder|FileOutputStream|URLSession|HttpURL|UserDefaults|SharedPreferences|NSLog|Log\.\w\(|print\(/);
  }
});

test('no version anybody gets is made with it: one practice copy is, in a lane of its own', () => {
  for (const f of fs.readdirSync(path.join(root, '.github/workflows')).filter((x) => x !== 'live-test.yml')) expect([f, /EXPO_PUBLIC_ASK|ask-practice/.test(read(`.github/workflows/${f}`))]).toEqual([f, false]);
  for (const f of ['app.json', 'app.config.js', 'package.json', 'eas.json', '.env', '.env.production'].filter((x) => fs.existsSync(path.join(root, x)))) expect([f, read(f).includes('EXPO_PUBLIC_ASK')]).toEqual([f, false]);
  const wf = require('js-yaml').load(read('.github/workflows/live-test.yml')), HAS = (t: string) => `contains(github.event.head_commit.message, '[${t}]')`, OWN = `\${{ ${HAS('ask')} && !${HAS('live')} && '1' || '' }}`;
  // on the two steps that make the practice copies and nowhere else; each puts the go-between in before anything is made, and makes no copy for the stores
  const given = Object.entries(wf.jobs as Record<string, any>).flatMap(([j, x]) => [...(JSON.stringify(x.env ?? {}).includes('_ASK') ? [`${j} env`] : []), ...x.steps.filter((t: any) => t.env && 'EXPO_PUBLIC_ASK' in t.env).map((t: any) => { expect(t.env.EXPO_PUBLIC_ASK).toBe(OWN); expect(t.run).toMatch(/\[ -z "\$EXPO_PUBLIC_ASK" \] \|\| node tools\/live-test\/ask-practice\.js\n\s*npx expo prebuild/); return j; })]);
  expect(given).toEqual(['android', 'iphone']); expect(wf.env).not.toHaveProperty('EXPO_PUBLIC_ASK'); expect(wf.env.EXPO_PUBLIC_SAMPLE_DATA).toBe('1');
  const made = wf.jobs.android.steps.find((t: any) => t.env?.EXPO_PUBLIC_ASK).run as string; expect(made.indexOf('$EXPO_PUBLIC_LIVE_PILOT$EXPO_PUBLIC_ASK" ] || exit 0')).toBeGreaterThan(0); expect(made.indexOf('|| exit 0')).toBeLessThan(made.indexOf('EXPO_PUBLIC_STORE=1'));
  expect(wf.jobs.iphone.steps.find((t: any) => t.name === 'And as the App Store gets it').if).toContain(`!${HAS('ask')}`);
  // kept under names of its own, so no other run can pick it up, and it can't stop another run
  for (const [job, own] of [['android', 'ask-apk'], ['iphone', 'ask-simapp']]) { const keys = wf.jobs[job].steps.map((t: any) => t.with?.key).filter(Boolean); expect(keys).toHaveLength(2); for (const k of keys) expect(k).toContain(`${HAS('ask')} && format('${own}-{0}', hashFiles('tools/live-test/ask-practice.js')) ||`); }
  expect(JSON.stringify(wf.jobs.outing) + JSON.stringify(wf.jobs.car)).not.toContain('ask-'); expect(wf.concurrency.group).toContain(`${HAS('ask')} && '-ask'`); expect(wf.env.ONLY).toContain(`${HAS('ask')} && '41-ask'`);
  // its second answer is a sentence kept about the place: when that is rewritten, the walkthrough has to be too
  expect(read('tools/live-test/flows/41-ask.yaml')).toContain("'Dogs only on a lead.*'"); expect(JSON.stringify(require('../data/worldPicks.json').places.find((p: any) => p.id === 'pick:morialta-cp'))).toContain('Dogs only on a lead');
  const run = read('tools/live-test/run.sh'); expect(run).toContain('[ "$n" = 41-ask ] && [[ " ${ONLY:-} " != *" $n "* ]] && continue');
});

test('the question typed for a pretend phone: only put in by that lane, and the phone’s own ears still go first', async () => {
  const ts = require('typescript'), { practise } = require('../../tools/live-test/ask-practice.js'), real = read('modules/rlt-ask/index.ts');
  expect(real + read('src/services/ask.ts')).not.toMatch(/8788|ask-words/);
  expect(() => practise('export const nothing = 1;')).toThrow(/has changed/);
  const out = ts.transpileModule(practise(real), { reportDiagnostics: true, compilerOptions: { module: 'commonjs', target: 'es2022' } }); expect(out.diagnostics).toEqual([]);
  const did: string[] = [], typed: (string[] | null)[] = []; let any = true;
  const native = { state: () => ({ any, onDevice: true, allowed: 'not asked' }), allow: async () => { did.push('allow'); return true; }, listen: () => { did.push('listen'); return Promise.resolve([]); }, stop: async () => { did.push('stop'); } };
  const load = () => { const m: any = { exports: {} }; new Function('module', 'exports', 'require', 'fetch', out.outputText)(m, m.exports, () => ({ requireOptionalNativeModule: () => native }), async (u: string) => { if (!/ask-words$/.test(u)) did.push(decodeURIComponent(u.split('?')[1])); return { json: async () => ({ words: typed.shift() ?? null }) }; }); return m.exports; };
  let m = load(); expect(m.earState('en-AU')).toEqual({ any: true, onDevice: true, allowed: 'not asked' }); expect(await m.allowEars()).toBe(true); typed.push(null, ['nearest toilet']);
  expect(await m.hearOne('en-AU', false, [])).toEqual(['nearest toilet']); expect(did.indexOf('listen')).toBeLessThan(did.indexOf('stop')); expect(did).toContain('open=1'); expect(did.at(-1)).toBe('open=-1');
  const p = m.hearOne('en-AU', false, []); m.stopEars(); expect(await p).toEqual([]); // stopped: nothing heard, and not listening
  any = false; did.length = 0; m = load(); expect(m.earState('en-AU')).toMatchObject({ any: true, allowed: 'not asked' }); await m.allowEars(); expect(m.earState('en-AU').allowed).toBe('yes'); typed.push(['x']); expect(await m.hearOne('en-AU', false, [])).toEqual(['x']); expect(did).not.toContain('listen'); expect(did[0]).toMatch(/^ears=none/);
});
