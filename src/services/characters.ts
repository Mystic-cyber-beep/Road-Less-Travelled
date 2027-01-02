import { AccessibilityInfo } from 'react-native';
import { Talk, cover, newTalk, talk } from '../core/characters';
import { kvGet, kvSet } from '../data/db';
import { asking } from './ask';
import { chosenCharacter, packOf, soundsOf } from './characterSounds';
import { clock, guidance, subscribeGuidance } from './guidance';
import { isMuted, say, speaking } from './voice';

/** A character's own few words while directions run, after the plain ones and well clear of the next (core/characters.ts has the rules). Ends with the page. */
const SAID = 'nav:characterSaid', KEEP = 80;
export function startTalking(): () => void {
  let on = true, busy = false, t: Talk | null = null, reader = false;
  AccessibilityInfo.isScreenReaderEnabled().then((x) => { reader = x; }, () => {});
  const ready = Promise.all([chosenCharacter(), kvGet<string[]>(SAID, []).catch((): string[] => [])]).then(async ([c, recent]) => {
    if (!c) return null;
    const s = packOf(c) ? await soundsOf(c) : null;
    // with a made voice, only what was made in it: a joke in two voices is no joke
    return { c: s ? { ...c, words: Object.fromEntries(Object.entries(c.words).map(([m, l]) => [m, l.filter((x) => cover(x, (k) => s.has(k)))])) as typeof c.words } : c, recent };
  }).catch(() => null);
  const look = async () => {
    if (!on || busy || !guidance()) return;
    busy = true;
    try {
      const r = await ready, g = guidance(), now = clock();
      if (!r || !g || !on) return;
      t ??= newTalk(now, !!g.line?.startsWith('Carrying on.'));
      const x = talk(t, r.c, { now, view: g.view, speed: g.fix?.speed ?? null, line: g.line, lines: g.lines, short: !!g.nav.short, walk: g.trip.walk, quiet: isMuted() || reader || asking().step !== 'off', recent: r.recent }, (n) => Math.floor(Math.random() * n));
      if (x.say && (await speaking())) return; // somebody is: later, if it still fits
      if (x.say && guidance()?.lines !== g.lines) return;
      t = x.talk;
      if (!x.say) return;
      say(x.say).catch(() => {});
      r.recent = [...r.recent.filter((l) => l !== x.say), x.say].slice(-KEEP);
      kvSet(SAID, r.recent).catch(() => {});
    } finally { busy = false; }
  };
  const off = subscribeGuidance(() => { look().catch(() => {}); });
  look().catch(() => {});
  return () => { on = false; off(); };
}
