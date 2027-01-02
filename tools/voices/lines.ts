/**
 * Writes what has to be made for the voices with their own words: docs/voices/CHARACTERS.md for reading, and with a folder's name one list for
 * each character to be made from (what is said, and its letters). Asks nothing of anyone and costs nothing.
 *   npx tsx tools/voices/lines.ts [folder]
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { Character, LineSet, MOMENTS, Moment, lettersIn, plainSets, readCharacters, secondsFor } from '../../src/core/characters';
import { setUnits } from '../../src/core/units';

const ROOT = path.resolve(__dirname, '../..'), read = (f: string) => JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/voices', f), 'utf8'));
const WHEN: Record<Moment, [string, string]> = {
  setOff: ['Setting off', 'After the first plain direction, once.'], wrongTurn: ['After a wrong turn', 'Once the new way is found, never while it is being looked for.'],
  quiet: ['A long stretch with nothing coming', 'After five quiet minutes, then not again for twelve.'], arrive: ['Arriving', 'After “You’re there.”'],
};
const n = (x: number) => x.toLocaleString('en-AU');
/** As they are said: "Mt" in full. */
export const roadNames = (forEar: (s: string) => string): string[] => [...new Set((read('adelaide-roads.json').names as string[]).map(forEar))];
export function sets(forEar: (s: string) => string): { plain: LineSet[]; roads: string[]; characters: Character[] } {
  setUnits('km');
  return { plain: plainSets(), roads: roadNames(forEar).map((x) => `${x}.`), characters: readCharacters(read('characters.json')) };
}
export function page(forEar: (s: string) => string): string {
  const { plain, roads, characters } = sets(forEar), everyone = lettersIn(plain.flatMap((s) => s.lines)), road = lettersIn(roads), own = (c: Character) => MOMENTS.reduce((a, m) => a + lettersIn(c.words[m]), 0);
  const size = (letters: number, clips: number) => ((letters / 14 + clips * 0.3) * 48_000) / 8 / 1e6; // 48 kbit/s, one channel
  const clips = plain.reduce((a, s) => a + s.lines.length, 0) + roads.length, total = characters.map((c) => own(c) + everyone + road);
  return [
    '# Voices with their own words', '',
    'Nothing here is in the app yet, and no voice has been made or paid for. The words are drafts: change, cross out or add anything. You pick every voice.', '',
    'The directions themselves never change: “In 300 metres, turn left onto Port Road.” is said first, in the same plain words, by everyone. A character only adds a few words of their own at four moments, never with a turn close, never twice in one drive, and not at all when the sound is off.', '',
    ...characters.flatMap((c) => [`## ${c.name}`, '', c.about, '', ...MOMENTS.flatMap((m) => [`**${WHEN[m][0]}.** ${WHEN[m][1]}`, '', ...c.words[m].map((l) => `- ${l.replace(/'/g, '’')}`), ''])]),
    '## How much there is to make', '', 'Letters are counted the way voice makers usually charge: with spaces and full stops.', '',
    '| What | Lines | Letters |', '|---|---|---|',
    ...plain.map((s) => `| ${s.title} | ${s.lines.length} | ${n(lettersIn(s.lines))} |`), `| Road names, the ${roads.length} most useful round Adelaide | ${roads.length} | ${n(road)} |`,
    `| **The plain directions, for each voice** | **${clips}** | **${n(everyone + road)}** |`,
    ...characters.map((c) => `| ${c.name}: their own words | ${MOMENTS.reduce((a, m) => a + c.words[m].length, 0)} | ${n(own(c))} |`),
    ...characters.map((c, i) => `| **${c.name}, everything** | | **${n(total[i])}** |`),
    `| **All of it, made once** | | **${n(total.reduce((a, b) => a + b, 0))}** |`, '',
    `Made three times over to get each line right, that is ${n(total.reduce((a, b) => a + b, 0) * 3)}. Each character would take about ${size(Math.max(...total), clips + 34).toFixed(0)} MB on the phone.`, '',
    'These are in kilometres and metres. Miles and feet, for other countries, would be one more small set.', '',
    '## Streets a voice has never learnt', '', 'There are about 13,800 road names round Adelaide, far too many to make for every voice. With the 300 most useful ones, about a third of the directions on a made-up drive still have a street in them that the voice doesn’t know (300 drives, home to somewhere, 14 km each). Two ways to go, yours to pick:', '',
    '1. Your phone’s ordinary voice says that whole direction. The name is heard, but there are two voices in nearly every drive.', '2. Your character says it without the name: “In 300 metres, turn left.” One voice all the way, and the name is on the screen.', '',
    '## Every plain line', '', ...plain.flatMap((s) => [`**${s.title}** (${n(lettersIn(s.lines))} letters)`, '', s.lines.join(' · '), '']),
    `**Road names** (${n(road)} letters)`, '', roads.map((r) => r.slice(0, -1)).join(' · '), '', 'Road names © OpenStreetMap contributors.', '',
  ].join('\n');
}
/** One character's list, for making: every clip once. */
export const toMake = (c: Character, forEar: (s: string) => string) => { const { plain, roads } = sets(forEar); return [...new Set([...plain.flatMap((s) => s.lines), ...roads, ...MOMENTS.flatMap((m) => c.words[m])])].map((text) => ({ text, letters: text.length, seconds: Math.round(secondsFor(text) * 10) / 10 })); };

if (require.main === module) {
  const { forEar } = require('../../src/core/forEar') as typeof import('../../src/core/forEar');
  fs.writeFileSync(path.join(ROOT, 'docs/voices/CHARACTERS.md'), page(forEar));
  const to = process.argv[2];
  if (to) { fs.mkdirSync(to, { recursive: true }); for (const c of sets(forEar).characters) fs.writeFileSync(path.join(to, `${c.id}.json`), JSON.stringify(toMake(c, forEar), null, 1)); }
}
