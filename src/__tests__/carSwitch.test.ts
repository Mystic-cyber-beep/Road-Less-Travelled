/** Our map on the car's screen (plugins/withCar.js): off, the app is made exactly as if it weren't there; on, only the named parts are added. */
import * as fs from 'fs';
import * as path from 'path';
const yaml = require('js-yaml');
const plugin = require('../../plugins/withCar.js');

const root = path.join(__dirname, '../..'), read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const NAV = { EXPO_PUBLIC_NAVIGATION: '1' }, ON = { ...NAV, EXPO_PUBLIC_CAR: '1' }, KEYS = ['EXPO_PUBLIC_NAVIGATION', 'EXPO_PUBLIC_CAR', 'EXPO_PUBLIC_STORE'];
const withEnv = <T,>(env: Record<string, string>, f: () => T): T => {
  const was = { ...process.env };
  for (const k of KEYS) delete process.env[k];
  Object.assign(process.env, env);
  try { return f(); } finally { for (const k of KEYS) if (was[k] === undefined) delete process.env[k]; else process.env[k] = was[k]; }
};
const offs: Record<string, string>[] = [{}, NAV, { EXPO_PUBLIC_CAR: '1' }, { ...NAV, EXPO_PUBLIC_CAR: '0' }, { ...ON, EXPO_PUBLIC_STORE: '1' }];

test('off unless asked for, only with directions, and never in a version for the stores; the app and the way it is made agree', () => {
  const app = (env: Record<string, string>) => withEnv(env, () => { let c: boolean; jest.isolateModules(() => { c = require('../config/release').CAR; }); return c!; });
  expect([app(ON), withEnv(ON, () => plugin.carOn())]).toEqual([true, true]);
  for (const env of offs) expect([env, app(env), withEnv(env, () => plugin.carOn())]).toEqual([env, false, false]);
});

test('off, nothing at all is asked of the made app: no permission, no entitlement, no scene, no file', () => {
  for (const env of offs) {
    const config = { name: 'Road', slug: 'road', ios: { infoPlist: { a: 1 } }, android: { permissions: ['x'] } }, before = JSON.stringify(config);
    expect(withEnv(env, () => plugin(config))).toBe(config);
    expect(JSON.stringify(config)).toBe(before); // no `mods`: nothing is changed later either
  }
  // and no car part is anywhere else in the app's settings, where the switch couldn't take it out
  const app = JSON.parse(read('app.json')).expo;
  expect(app.plugins).toContain('./plugins/withCar');
  expect(JSON.stringify({ ...app, plugins: app.plugins.filter((p: unknown) => p !== './plugins/withCar') })).not.toMatch(/carplay|androidx\.car|CPTemplate|withCar/i);
  expect(Object.keys(JSON.parse(read('package.json')).dependencies).filter((d) => /carplay|auto-play|android-auto/i.test(d))).toEqual([]);
});

describe('on', () => {
  const mods = () => withEnv(ON, () => plugin({ name: 'Road', slug: 'road' })).mods;
  const run = async (mod: any, modResults: any, modRequest = {}) => (await mod({ name: 'Road', slug: 'road', modResults, modRequest: { nextMod: async (c: any) => c, ...modRequest } })).modResults;

  test('only the iPhone’s settings are touched so far, and only three of them', () => {
    expect(Object.keys(mods())).toEqual(['ios']);
    expect(Object.keys(mods().ios).sort()).toEqual(['entitlements', 'infoPlist', 'xcodeproj']);
  });

  test('one entitlement, and one more screen beside the phone’s own', async () => {
    expect(await run(mods().ios.entitlements, { old: 1 })).toEqual({ old: 1, 'com.apple.developer.carplay-maps': true });
    const phone = [{ UISceneConfigurationName: 'Default Configuration', UISceneDelegateClassName: 'SceneDelegate' }];
    const plist = () => ({ UIBackgroundModes: ['location', 'fetch'], UIApplicationSceneManifest: { UIApplicationSupportsMultipleScenes: false, UISceneConfigurations: { UIWindowSceneSessionRoleApplication: phone } } });
    expect(await run(mods().ios.infoPlist, plist())).toEqual({
      UIBackgroundModes: ['location', 'fetch'],
      UIApplicationSceneManifest: { UIApplicationSupportsMultipleScenes: true, UISceneConfigurations: { UIWindowSceneSessionRoleApplication: phone, [plugin.ROLE]: [{ UISceneClassName: 'CPTemplateApplicationScene', UISceneConfigurationName: 'Car', UISceneDelegateClassName: 'RLTCarScene' }] } },
    });
    await expect(run(mods().ios.infoPlist, {})).rejects.toThrow('scene'); // never a car screen with no app
  });

  test('the files it puts in are there: the class the settings name, and both maps whole', () => {
    for (const f of Object.keys(plugin.FILES)) expect([f, fs.existsSync(path.join(root, f))]).toEqual([f, true]);
    const swift = read('plugins/car/RLTCarScene.swift');
    expect(swift).toContain('@objc(RLTCarScene)');
    for (const [from, as] of Object.entries(plugin.FILES as Record<string, string>)) if (as.endsWith('.json')) {
      expect(swift).toContain(`"${as.replace('.json', '')}"`);
      expect(JSON.parse(read(from)).layers.length).toBeGreaterThan(40);
    }
    // the map's makers are named in the car too, in the phone's own words; it never asks for anything there, and nothing it notes down is a place
    expect(read('src/components/Sky.tsx')).toContain('© OpenStreetMap, OpenMapTiles, OpenFreeMap'); expect(swift).toContain('© OpenStreetMap, OpenMapTiles, OpenFreeMap');
    expect(swift).toContain('shouldRequestAuthorizationToUseLocationServices = false'); expect(swift).not.toMatch(/request(WhenInUse|Always)Authorization\(/);
    for (const line of swift.split('\n').filter((l) => /note\(/.test(l))) expect(line).not.toMatch(/coordinate|latitude|longitude|location\./i);
  });
});

test('only the practice iPhone is ever made with it: no version anybody gets, and no other practice run', () => {
  for (const f of fs.readdirSync(path.join(root, '.github/workflows')).filter((x) => x !== 'live-test.yml')) expect([f, read(`.github/workflows/${f}`).includes('EXPO_PUBLIC_CAR')]).toEqual([f, false]);
  const wf = yaml.load(read('.github/workflows/live-test.yml')) as any, TAG = "contains(github.event.head_commit.message, '[car]')";
  expect(wf.env).not.toHaveProperty('EXPO_PUBLIC_CAR');
  for (const [name, job] of Object.entries(wf.jobs as Record<string, any>)) {
    expect([name, JSON.stringify(job).includes('EXPO_PUBLIC_CAR')]).toEqual([name, name === 'car']);
    if (name === 'car') continue;
    if (name === 'outing') expect(job.if).not.toContain('[car]'); else expect([name, job.if.includes(`!${TAG}`)]).toEqual([name, true]);
  }
  expect(wf.jobs.car.if).toBe(`\${{ ${TAG} }}`);
  expect(wf.concurrency.group).toContain(`${TAG} && '-car' || ''`); // stops nobody else's run
  const keys = wf.jobs.car.steps.filter((s: any) => /^actions\/cache\//.test(s.uses ?? '')).map((s: any) => s.with.key);
  expect(keys).toEqual(Array(2).fill('car-simapp-${{ steps.key.outputs.k }}'));
  // every word the practice run looks for is one the car's screen really says
  const swift = read('plugins/car/RLTCarScene.swift'), sh = read('tools/live-test/car.sh');
  const words = [...sh.matchAll(/said '([^']+)'/g)].map((m) => m[1]); expect(words.length).toBe(6); words.push('disconnected', 'pressed: ', '"rlt-car-try"', '"Finding where you are"', 'day, lost, cut', 'asking again', 'connected in the background', 'day, lost, cut, killed');
  // each way back it looks after is one the car tries, in the same order; and only on a Mac's pretend iPhone
  const back = sh.match(/for w in ([a-z ]+); do\n\s+said "way back: \$w"/)![1].split(' '); expect([...swift.matchAll(/^ {6}\("(\w+)", \{/gm)].map((m) => m[1])).toEqual(back);
  expect(swift).toMatch(/#if targetEnvironment\(simulator\)\n {4}if behind, Parts\.wanted == \.killed/);
  // another map only where the library doesn't ask again by itself
  expect(swift).toContain('if wasCut || NSClassFromString("MLRNAskAgain") == nil { map?.styleURL = style }');
  // and it may only call the map good after reading it off a picture: a picture that isn't there is no answer (run 136)
  expect(sh).toMatch(/ours\(\) \{[^\n]*\[ -n "\$p" \] && "\$W" find "\$p" "\$OURS"[^\n]*! home/); expect(sh).toContain('OURS="OpenStreetMap|OpenMapTiles|OpenFreeMap"'); expect(sh).toMatch(/if said 'in front' 1 && ours "try-\$try-21s"; then SEEN=/);
  for (const w of words) expect([w, swift.includes(w)]).toEqual([w, true]);
});
