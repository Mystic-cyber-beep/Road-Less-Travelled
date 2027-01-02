import { readFileSync } from 'fs';
import { join } from 'path';
import { Platform } from 'react-native';

const mockOld: string[] = [], mockSaid: any[][] = [];
let mockEnd: ((r: any) => void)[] = [], mockAnswer: ((a: any[]) => any) | null = null, mockState: any;
const mockOwn = {
  state: async () => mockState, voices: async () => [{ identifier: 'en-au-x-aub-local', name: 'en-au-x-aub-local', language: 'en-AU', quality: 'Enhanced' }], speaking: () => false, stop: jest.fn(async () => {}),
  say: (...a: any[]) => { mockSaid.push(a); return mockAnswer ? Promise.resolve().then(() => mockAnswer!(a)) : new Promise((r) => mockEnd.push(r)); },
};
jest.mock('../../../modules/rlt-voice', () => ({ ownVoice: () => mockOwn }));
jest.mock('expo-speech', () => ({ stop: async () => {}, isSpeakingAsync: async () => false, speak: (t: string) => { mockOld.push(t); } }));
import { forgetVoices, hearIt, hush, placeFor, say, setMuted, setOnFoot, setVoice, setWhere, speaking, tryVoice, voicesToOffer } from '../voice';
import { heardWords } from '../../core/voiceWords';
import { firstWords } from '../../core/navVoice';

const ALONE = { volume: 0.5, silent: false, outside: [] as string[], car: false, aids: false, playing: false }, CAR = { ...ALONE, outside: ['bluetooth'] };
const wait = (ms = 10) => new Promise((r) => setTimeout(r, ms));
beforeEach(async () => { hush(); await setMuted(false); await setVoice(null); forgetVoices(); setOnFoot(false); mockSaid.length = 0; mockOld.length = 0; mockEnd = []; mockAnswer = () => ({ how: 'said' }); mockState = ALONE; });

test('with nothing chosen: a drive is heard from the phone itself, a walk and hearing aids where they are connected', () => {
  expect(placeFor(null, CAR, false, false)).toBe('phone'); expect(placeFor(null, { ...ALONE, car: true }, false, false)).toBe('phone'); expect(placeFor(null, null, false, false)).toBe('phone');
  expect(placeFor(null, CAR, true, false)).toBe('car'); expect(placeFor('phone', CAR, true, false)).toBe('car'); expect(placeFor(null, { ...CAR, aids: true }, false, false)).toBe('car');
  // an iPhone: CarPlay plays a prompt over its radio; a car on the radio with only Bluetooth may not
  expect(placeFor(null, { ...ALONE, car: true }, false, true)).toBe('car'); expect(placeFor(null, { ...CAR, playing: true }, false, true)).toBe('car'); expect(placeFor(null, CAR, false, true)).toBe('phone');
  for (const ios of [true, false]) { expect(placeFor('car', CAR, false, ios)).toBe('car'); expect(placeFor('phone', { ...CAR, aids: true, car: true }, false, ios)).toBe('phone'); }
});
test('the voice picked speaks whichever way it goes out, and nothing is said the old way', async () => {
  const [v] = await voicesToOffer(); await setVoice(v); mockState = CAR;
  await say('Turn left onto Sample Rd'); await wait(); await setWhere('car'); await say('Turn right'); await wait();
  expect(mockSaid).toEqual([['Turn left onto Sample Road', v.id, null, 0.97, true], ['Turn right', v.id, null, 0.97, false]]); expect(mockOld).toEqual([]);
  await setWhere('phone'); mockSaid.length = 0; await tryVoice(v.id); await wait(); expect(mockSaid[0]).toEqual([expect.stringMatching(/^In .* turn left\.$/), v.id, null, 0.97, true]);
});
test('a voice that fails: the same words in the phone’s own; refused altogether: the old way, once', async () => {
  const [v] = await voicesToOffer(); await setVoice(v); mockAnswer = (a) => ({ how: a[1] ? 'voice' : 'said' });
  await say('Turn left'); await wait(); expect(mockSaid.map((a) => a[1])).toEqual([v.id, null]); expect(mockOld).toEqual([]);
  mockAnswer = () => ({ how: 'failed' }); await say('Turn right'); await wait(); expect(mockOld).toEqual(['Turn right']);
  mockAnswer = () => { throw new Error('gone'); }; await expect(say('Keep left')).resolves.toBeUndefined(); await wait(); expect(mockOld).toEqual(['Turn right', 'Keep left']);
});
test('the first words are heard to their end, the newest direction follows, and hushing lets go at once', async () => {
  mockAnswer = null; await say('Starting. Head off on Sample Road.'); await wait(); expect(await speaking()).toBe(true);
  const a = say('In 800 metres, turn left.'), b = say('In 300 metres, turn left.'); await wait(); expect(mockSaid).toHaveLength(1);
  mockEnd[0]({ how: 'said' }); await a; await b; await wait(); expect(mockSaid.map((x) => x[0])).toEqual(['Starting. Head off on Sample Road.', 'In 300 metres, turn left.']);
  await say('Turn left.'); await wait(); expect(mockSaid).toHaveLength(3); // anything else gives way
  await say('Starting. Turn left.'); await wait(); hush(); await say('Turn right.'); await wait(); expect(mockSaid.at(-1)![0]).toBe('Turn right.'); expect(mockOwn.stop).toHaveBeenCalled();
  mockEnd.forEach((f) => f({ how: 'newer' })); await wait(); expect(await speaking()).toBe(false);
});
test('the first words', () => {
  expect(firstWords({ steps: [{ turn: 'start', road: 'Sample Road', at: 0 } as any] })).toBe('Starting. Head off on Sample Road.');
  expect(firstWords({ steps: [] })).toBe('Starting. Follow the line on the map.'); expect(firstWords({ steps: [{ turn: 'start', at: 0 } as any] }, true)).toMatch(/^Carrying on\./);
});
test('Hear it goes the very same way, muted or not, and says plainly what went wrong', async () => {
  await setMuted(true); await setWhere('phone'); mockState = CAR; mockAnswer = () => ({ how: 'said', from: 'phone' });
  const r = await hearIt(false); expect(mockSaid[0][4]).toBe(true); expect(heardWords(r, false)).toMatch(/^That came from the phone itself/);
  const w = (said: any, at: 'phone' | 'car', state: any) => heardWords({ said, at, state }, false), ok = { how: 'said' };
  expect(w(ok, 'phone', { ...ALONE, volume: 0 })).toMatch(/turned right down/); expect(w(ok, 'car', { ...CAR, volume: 0 })).toMatch(/turned right down/); expect(w(ok, 'phone', { ...CAR, volume: 0 })).not.toMatch(/turned right down/);
  expect(w(ok, 'phone', { ...CAR, silent: true })).toMatch(/Do Not Disturb/); expect(w({ how: 'said', from: 'bluetooth' }, 'phone', CAR)).toMatch(/not its own speaker/);
  expect(w(ok, 'car', CAR)).toMatch(/Choose This phone/); expect(w(ok, 'car', ALONE)).toMatch(/isn’t connected/); expect(w({ how: 'none' }, 'car', CAR)).toMatch(/text to speech/); expect(w({ how: 'failed' }, 'car', CAR)).toMatch(/wouldn’t play/); expect(w({ how: 'newer' }, 'car', CAR)).toBeNull();
});
test('on an iPhone the words are asked for in English', async () => {
  const was = Platform.OS; (Platform as any).OS = 'ios'; await say('Hello'); await wait(); (Platform as any).OS = was; expect(mockSaid[0][2]).toMatch(/^en-/);
});

const read = (f: string) => readFileSync(join(__dirname, '../../..', f), 'utf8');
test('Android is told it is guidance and asked to turn the rest down, and the file made for the phone’s speaker never stays', () => {
  const k = read('modules/rlt-voice/android/src/main/java/app/roadlesstravelled/voice/VoiceModule.kt');
  for (const x of ['USAGE_ASSISTANCE_NAVIGATION_GUIDANCE', 'CONTENT_TYPE_SPEECH', 'AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK', 'abandonAudioFocusRequest', 'TYPE_BUILTIN_SPEAKER', 'setPreferredDevice', 'cacheDir']) expect(k).toContain(x);
  expect(k.slice(k.indexOf('private fun finish'))).toMatch(/drop\(j\)\s+letGo\(\)/); expect(k).not.toContain('Log.');
  expect(read('modules/rlt-voice/android/src/main/AndroidManifest.xml')).not.toContain('uses-permission');
  expect(read('modules/rlt-voice/ios/VoiceModule.swift')).not.toMatch(/requestRecordPermission|AVAudioRecorder|inputNode|AVAudioEngine/);
});
