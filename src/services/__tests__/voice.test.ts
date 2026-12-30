import { Platform } from 'react-native';

const mockSaid: any[] = []; let mockBroken = false;
jest.mock('expo-speech', () => ({ stop: async () => { mockSaid.push('stop'); }, speak: (t: string, o: any) => { if (mockBroken) throw new Error('no voice'); mockSaid.push([t, o]); } }));
import { forEar, say, setMuted } from '../voice';
beforeEach(() => { mockSaid.length = 0; mockBroken = false; });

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
