import type { Said, VoiceState } from '../../modules/rlt-voice';

/** What is said about the sound itself: too low, and what came of trying it. Pure. */
export const quiet = (s: VoiceState | null): string | null => (s?.silent ? 'Do Not Disturb is stopping all sound on this phone.' : s && s.volume <= 0 ? 'The sound is turned right down. Turn it up before you go.' : null);
/** The speaker's own loudness can't be read while the phone is playing somewhere else. */
export const known = (at: 'phone' | 'car', s: VoiceState | null) => at === 'car' || !(s?.car || s?.outside.length);

/** What to tell them after trying it. */
export function heardWords(r: { said: Said; at: 'phone' | 'car'; state: VoiceState | null }, ios: boolean): string | null {
  const { how, from } = r.said, out = !!(r.state?.car || r.state?.outside.length);
  if (how === 'newer' || how === 'stopped') return null;
  if (how === 'none') return `This phone has no voice ready. In its settings, search for “${ios ? 'spoken content' : 'text to speech'}”.`;
  if (how !== 'said') return 'The phone wouldn’t play it. Try again, or try the other choice.';
  if (r.state?.silent || (known(r.at, r.state) && quiet(r.state))) return quiet(r.state);
  if (r.at === 'phone') {
    if (from && from !== 'phone') return 'The phone sent it to what it’s connected to, not its own speaker.';
    return out ? 'That came from the phone itself. Too quiet? Turn the phone up while it’s speaking.' : 'Heard nothing? Turn the phone up while it’s speaking.';
  }
  return out ? 'Heard nothing? The car may be playing something else. Choose This phone.' : 'The phone isn’t connected to a car just now, so that came from the phone itself.';
}
