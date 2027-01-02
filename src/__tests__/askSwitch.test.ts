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
  expect((await run(made.mods.android.manifest, { manifest: {} })).manifest.queries).toEqual([{ intent: [{ action: [{ $: { 'android:name': plugin.EARS } }] }] }]);
});

test('nothing in it can keep a sound or send one anywhere itself', () => {
  for (const f of ['modules/rlt-ask/ios/on/AskModule.swift', 'modules/rlt-ask/android/src/main/java/app/roadlesstravelled/ask/AskModule.kt']) {
    const s = read(f); expect(s).not.toMatch(/AVAudioFile|AVAudioRecorder|MediaRecorder|FileOutputStream|URLSession|HttpURL|UserDefaults|SharedPreferences|NSLog|Log\.\w\(|print\(/);
  }
});

test('no workflow makes a version anybody gets with it', () => {
  for (const f of fs.readdirSync(path.join(root, '.github/workflows')).filter((x) => x !== 'live-test.yml')) expect([f, read(`.github/workflows/${f}`).includes('EXPO_PUBLIC_ASK')]).toEqual([f, false]);
});
