/** A character's made voice, switched on here only: a whole line in its own sounds or in the phone's voice, never half; and its own words, after the plain ones. */
import * as fs from 'node:fs';
import * as path from 'node:path';
const mockKv = new Map<string, unknown>(), mockFiles = new Map<string, string>();
const mockOwn = { state: async () => ({ volume: 1, silent: false, outside: [], car: false, aids: false, playing: false }), voices: async () => [], speaking: () => false, stop: async () => {}, say: jest.fn(async (..._: any[]) => ({ how: 'said' })), play: jest.fn(async (..._: any[]) => ({ how: 'said' })) };
jest.mock('../../../modules/rlt-voice', () => ({ ownVoice: () => mockOwn }));
jest.mock('../../data/db', () => ({ kvGet: async (k: string, d: unknown) => (mockKv.has(k) ? mockKv.get(k) : d), kvSet: async (k: string, v: unknown) => { mockKv.set(k, v); } }));
jest.mock('../../config/characters', () => ({ CHARACTERS: true, TRY_PACK: 'beeps', SOUND_PACKS: { beeps: 1 }, characterFile: require('../../../assets/voices/characters.json') }));
jest.mock('react-native', () => ({ Platform: { OS: 'ios' }, AppState: {}, AccessibilityInfo: { isScreenReaderEnabled: async () => false }, Image: { resolveAssetSource: () => ({ uri: 'file:///app/beeps.zip' }) } }));
jest.mock('expo-file-system/legacy', () => ({ EncodingType: { Base64: 'base64' }, documentDirectory: 'file:///doc/', cacheDirectory: 'file:///cache/', getInfoAsync: async (f: string) => ({ exists: mockFiles.has(f) }), makeDirectoryAsync: async () => {}, writeAsStringAsync: async (f: string, s: string) => { mockFiles.set(f, s); }, readAsStringAsync: async () => require('node:fs').readFileSync(require('node:path').join(__dirname, '../../../assets/voices/beeps.zip')).toString('base64') }));
let mockG: any = null; const mockSubs = new Set<() => void>(); let mockNow = 0;
jest.mock('../guidance', () => ({ guidance: () => mockG, clock: () => mockNow, subscribeGuidance: (f: () => void) => { mockSubs.add(f); return () => mockSubs.delete(f); } }));
jest.mock('../ask', () => ({ asking: () => ({ step: 'off' }) }));
import { setUnits } from '../../core/units';
import { startTalking } from '../characters';
import { say, setMuted } from '../voice';

beforeAll(() => setUnits('km')); afterAll(() => setUnits('auto'));
beforeEach(() => { mockOwn.say.mockClear(); mockOwn.play.mockClear(); });
const rest = async () => { for (let i = 0; i < 40; i++) await new Promise((r) => setImmediate(r)); };
test('known roads are played from the phone, each sound once in order; the rest is said whole by the phone’s voice; and a sound that fails is too', async () => {
  await say('In 300 metres, turn left onto Port Road.'); await rest();
  expect(mockOwn.play).toHaveBeenCalledTimes(1); expect(mockOwn.say).not.toHaveBeenCalled();
  const files = mockOwn.play.mock.calls[0][0] as string[]; expect(files).toHaveLength(3); expect(files.every((f) => mockFiles.has(f) && f.startsWith('file:///doc/voices/beeps-'))).toBe(true);
  await say('Turn left onto Nobody’s Lane.'); await rest(); expect(mockOwn.play).toHaveBeenCalledTimes(1); expect(mockOwn.say.mock.calls[0][0]).toBe('Turn left onto Nobody’s Lane.');
  mockOwn.play.mockResolvedValueOnce({ how: 'failed' }); await say('New route.'); await rest(); expect(mockOwn.say.mock.calls[1][0]).toBe('New route.');
});
test('its own words come after the plain ones, are kept for next time, and not with the sound off', async () => {
  const view = { phase: 'following', toNext: 9000, next: { turn: 'left', at: 9000 }, then: null, gps: 'good', ahead: [] }, go = async () => { for (let s = 0; s < 30; s++) { mockNow += 1000; mockSubs.forEach((f) => f()); await rest(); } };
  mockG = { view, nav: { short: 0 }, trip: {}, fix: { speed: 15 }, line: 'Starting. Head off.', lines: 1 };
  await setMuted(true); let off = startTalking(); await go(); expect(mockOwn.play).not.toHaveBeenCalled(); off();
  await setMuted(false); off = startTalking(); await rest(); expect(mockOwn.play).not.toHaveBeenCalled(); await go(); expect(mockOwn.play).toHaveBeenCalledTimes(1);
  const own = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../assets/voices/characters.json'), 'utf8')).characters[0].words.setOff; expect(own).toContain((mockKv.get('nav:characterSaid') as string[])[0]);
  off(); expect(mockSubs.size).toBe(0);
});
