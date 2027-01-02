#!/usr/bin/env node
/**
 * Only for "[ask]" in live-test.yml. A pretend phone has nobody to speak to it, and may have nothing that can listen, so before that one
 * copy of the app is made this puts a go-between in front of the phone's ears (modules/rlt-ask/index.ts, in the job's own checkout and
 * nowhere else). The real microphone is opened first each time and what became of it is told to the throwaway server; the question itself
 * is then typed by the walkthrough (41-ask, "ask-say"). Nothing of this is in the app's own code.
 */
const fs = require('fs'), path = require('path');
const FILE = path.join(__dirname, '../../modules/rlt-ask/index.ts');

const PRACTICE = `
// ——— tools/live-test/ask-practice.js: on a pretend phone only
const DESK = 'http://localhost:8788/';
const tellDesk = (q: string) => { fetch(DESK + 'ask-heard?' + q).catch(() => {}); };
let noEars: boolean | null = null, yes = false, turn = 0;
export const earState = (language: string): EarState => {
  const s = phoneState(language); if (noEars == null) { noEars = !s.any; tellDesk('ears=' + (s.any ? (s.onDevice ? 'on the phone itself' : 'online only') : 'none') + '&allowed=' + s.allowed); }
  return s.any ? s : { any: true, onDevice: true, allowed: yes ? 'yes' : 'not asked' };
};
export const allowEars = async (): Promise<boolean> => { const ok = noEars ? true : await phoneAllow(); yes = ok; tellDesk('microphone=' + (noEars ? 'nothing to ask' : ok ? 'yes' : 'no')); return ok; };
export async function hearOne(language: string, online: boolean, names: string[]): Promise<string[]> {
  const mine = ++turn, from = Date.now(); tellDesk('open=1');
  const real = noEars ? Promise.resolve() : phoneHear(language, online, names).then((l) => tellDesk('real=ended, ' + l.length + ' heard&ms=' + (Date.now() - from)), (e) => tellDesk('real=failed, ' + e.message + '&ms=' + (Date.now() - from)));
  try {
    while (mine === turn && Date.now() - from < 90_000) {
      const r = await fetch(DESK + 'ask-words').then((x) => x.json()).catch(() => null);
      if (mine === turn && r?.words) { phoneStop(); await Promise.race([real, new Promise((f) => setTimeout(f, 1500))]); return r.words; }
      await new Promise((f) => setTimeout(f, 400));
    }
    return [];
  } finally { tellDesk('open=-1'); }
}
export const stopEars = (): void => { turn++; phoneStop(); };
`;
/** The app's own file with the go-between in it. Anything not where it was expected is an error, never a copy that only half listens. */
function practise(source) {
  let s = source;
  for (const [was, now] of [['export const earState =', 'const phoneState ='], ['export const allowEars =', 'const phoneAllow ='], ['export async function hearOne(', 'async function phoneHear('], ['export const stopEars =', 'const phoneStop =']]) {
    if (s.split(was).length !== 2) throw new Error(`modules/rlt-ask/index.ts has changed: "${was}"`);
    s = s.replace(was, now);
  }
  return s + PRACTICE;
}
module.exports = { practise };

if (require.main === module) {
  const e = process.env;
  if (e.EXPO_PUBLIC_ASK !== '1' || e.EXPO_PUBLIC_SAMPLE_DATA !== '1' || e.EXPO_PUBLIC_STORE === '1' || !e.GITHUB_ACTIONS) throw new Error('only for the "[ask]" practice copy, in its own job');
  fs.writeFileSync(FILE, practise(fs.readFileSync(FILE, 'utf8')));
  console.log('a typed question can be asked in this practice copy');
}
