import { Platform } from 'react-native';

const mockSaid: any[] = []; let mockBroken = false, mockVoices: any[] = [], mockAsk: (() => Promise<any[]>) | null = null;
jest.mock('expo-speech', () => ({ getAvailableVoicesAsync: () => (mockAsk ? mockAsk() : Promise.resolve(mockVoices)), stop: async () => { mockSaid.push('stop'); }, speak: (t: string, o: any) => { if (mockBroken) throw new Error('no voice'); mockSaid.push([t, o]); } }));
import { chosenVoice, forEar, forgetVoices, hush, say, setMuted, setVoice, tryVoice, voiceToUse } from '../voice';
import { kvGet } from '../../data/db';
beforeEach(async () => { await setVoice(null); forgetVoices(); mockSaid.length = 0; mockBroken = false; mockVoices = [KAREN]; mockAsk = null; });
const KAREN = { identifier: 'com.apple.voice.compact.en-AU.Karen', name: 'Karen', language: 'en-AU', quality: 'Default' };

test('a newer direction replaces the one being said, and short names are said in full', async () => {
  await say('Turn right onto Sample Rd.');
  expect(mockSaid[0]).toBe('stop'); expect(mockSaid[1][0]).toBe('Turn right onto Sample Road.');
  expect(forEar('Keep left onto A13, then Mt Pretend Hwy')).toBe('Keep left onto A 13, then Mount Pretend Highway');
});
test('on an iPhone it has a sound session of its own, so music is turned down rather than stopped', async () => {
  const was = Platform.OS; (Platform as any).OS = 'ios'; await say('Hello'); (Platform as any).OS = was;
  expect(mockSaid[1][1]).toMatchObject({ useApplicationAudioSession: false }); expect(mockSaid[1][1].language).toMatch(/^en-/);
});
test('muted says nothing, stops what was being said, and is remembered', async () => {
  await setMuted(true); expect(mockSaid).toEqual(['stop']); await say('Turn right'); expect(mockSaid).toEqual(['stop']);
  expect(await (require('../../data/db') as typeof import('../../data/db')).kvGet('nav:mute', false)).toBe(true);
  await setMuted(false); await say('Turn right'); expect(mockSaid).toHaveLength(3);
});
test('a phone with no voice is no problem', async () => { mockBroken = true; await expect(say('Turn right')).resolves.toBeUndefined(); });

test('with nothing chosen the phone is not even asked for its voices, and speaks as it always did', async () => {
  const asked = jest.fn(async () => [KAREN]); mockAsk = asked; await say('Turn left'); expect(asked).not.toHaveBeenCalled(); expect(mockSaid[1][1].voice).toBeUndefined();
});
test('the voice chosen is the one that speaks, and is remembered on this phone', async () => {
  await setVoice({ id: KAREN.identifier, title: 'Karen' }); await say('Turn left'); expect(mockSaid[1][1].voice).toBe(KAREN.identifier);
  expect(await kvGet('nav:voice', null)).toEqual({ id: KAREN.identifier, title: 'Karen' }); expect(await chosenVoice()).toMatchObject({ title: 'Karen' });
});
test('a chosen voice that has gone, or a phone that will not say which it has, still speaks', async () => {
  await setVoice({ id: 'gone', title: 'Gone' });
  await say('Turn left'); expect(mockSaid.at(-1)[0]).toBe('Turn left'); expect(mockSaid.at(-1)[1].voice).toBeUndefined();
  forgetVoices(); mockAsk = async () => { throw new Error('no'); }; await say('Turn right'); expect(mockSaid.at(-1)[0]).toBe('Turn right'); expect(mockSaid.at(-1)[1].voice).toBeUndefined();
  forgetVoices(); mockAsk = () => new Promise(() => {}); await say('Keep left'); expect(mockSaid.at(-1)[0]).toBe('Keep left');
});
test('a voice that fails as it speaks: the same words again in the phone’s own, and not tried again', async () => {
  await setVoice({ id: KAREN.identifier, title: 'Karen' }); await say('Turn left'); mockSaid.at(-1)[1].onError(new Error('not there')); await new Promise((r) => setTimeout(r, 5));
  expect(mockSaid.at(-1)[0]).toBe('Turn left'); expect(mockSaid.at(-1)[1].voice).toBeUndefined(); expect(await voiceToUse()).toBeUndefined();
});
test('an older direction still waiting for its voice is never said after a newer one, or after being hushed', async () => {
  await setVoice({ id: KAREN.identifier, title: 'Karen' }); mockSaid.length = 0;
  await Promise.all([say('Old'), say('New')]); expect(mockSaid.filter((x) => x !== 'stop').map((x) => x[0])).toEqual(['New']);
  forgetVoices(); const late = say('Too late'); hush(); await late; expect(mockSaid.flat()).not.toContain('Too late');
});
test('trying a voice says a real line in it, even with directions muted', async () => {
  await setMuted(true); mockSaid.length = 0; await tryVoice(KAREN.identifier); await setMuted(false);
  const line = mockSaid.find((x) => x !== 'stop'); expect(line[0]).toMatch(/^In (200 metres|600 feet), turn left\.$/); expect(line[1].voice).toBe(KAREN.identifier);
});
