/**
 * Nobody is sent to the water, or up a track, without what we know is dangerous there said in the same breath. Every place and every town
 * the guide can speak of, every answer it can give. The words looked for here are written apart from the ones the app uses (core/careWords.ts).
 */
import { mergeSamePlaces } from '../../core/canonical';
import { haversine } from '../../core/geo';
import type { Topic } from '../../core/ask';
import { Known, aboutIt, aboutTopic, withWarnings } from '../../core/guideTalk';
import { THEMED_KINDS } from '../../core/places';
import { asPlace, catalogue, catalogueSameAs } from '../catalogue';
import { asCuratedPlace, curatedDestinations, curatedFor } from '../curation';
import { knownOf, knownOfTown, towns } from '../placeTalk';

const WET = /\b(swim|swims|swimming|beach|beaches|rock ?pools?|cliffs?|cliff-top|clifftop|wade|wading|surf|surfing|snorkel|snorkelling|dive|diving|paddle(?! steamer)|paddling|kayak\w*|the sand)\b/i;
const DRY = /\b(walk|walks|walking|trail|trails|track|tracks|path|boardwalk|climb|hike)\b/i;
/** told apart, so one is never taken to do for another */
const HARM: [string, RegExp, (said: string) => boolean][] = [
  ['rips and deep water', /\brips?\b|hidden gutters|not patrolled|no patrols|nobody patrols|deep suddenly|strong currents|heavy surf|do not swim|nobody (should|may) swim|isn.t recommended|not a beach to swim/i, (s) => WET.test(s)],
  ['algal bloom', /algal/i, (s) => WET.test(s)],
  ['closed trails', /trails are closed|walks? (is|are) closed/i, (s) => DRY.test(s)],
  ['crumbling or slippery', /crumbl|slippery|keep back from the edge|away from the foot of the cliffs|wearing away|rocks can fall|washed-out|badly worn|rockfall|snakes/i, (s) => DRY.test(s) || /cliff/i.test(s)],
];
const TOPICS: Topic[] = ['walk', 'play', 'toilets', 'picnic', 'dogs', 'parking', 'cost', 'hours', 'season', 'water', 'view', 'fire', 'closed'];
const words = (k: Known, more: (string | null | undefined)[] = []) => [k.why, k.access, k.walk?.note, ...(k.care ?? []), ...more].filter(Boolean).join(' ');
const answers = (k: Known): string[] => { const a = aboutIt(k); return [...(a ? [a.first, ...a.more] : []), ...TOPICS.map((t) => aboutTopic(k, t)), withWarnings(k, `${k.name}, 3 kilometres to the north. ${k.why ?? ''}`)]; };
function lacking(k: Known, all: string): string[] {
  const out: string[] = [], name = new RegExp(k.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
  for (const a of answers(k)) {
    const body = a.replace(name, '');
    for (const [what, r, when] of HARM) if (when(body) && r.test(all) && !r.test(a)) out.push(`${k.name}: ${what}: ${a}`);
    if (k.closed && (WET.test(body) || DRY.test(body)) && !a.includes(k.closed.split('. ')[1]?.slice(0, 25) ?? k.closed)) out.push(`${k.name}: closed: ${a}`);
    if (k.care?.length && DRY.test(body) && !a.includes(k.care[0].split('. ')[0])) out.push(`${k.name}: today’s warning: ${a}`);
    if (/fire danger/i.test(all) && DRY.test(body) && !k.closed && !k.care?.length && !/fire danger/i.test(a) && !HARM.slice(2).some(([, x]) => x.test(a)) && !/clos|stay |keep back|danger|hot day|steep drop|snake|flood|experienced/i.test(a)) out.push(`${k.name}: fire: ${a}`);
  }
  return out;
}
const places = () => mergeSamePlaces([...curatedDestinations().map(asCuratedPlace), ...catalogue().places.map(asPlace)].filter((p) => p.name && !THEMED_KINDS.includes(p.kind)), haversine);

test('every place: no swim, beach, cliff or walk without its warning, in the same answer', () => {
  const bad: string[] = []; let warned = 0;
  for (const p of places()) {
    const k = knownOf(p), c = curatedFor(p)?.curation, e = catalogueSameAs(p), all = words(k, [c?.access, c?.why, e?.info.access, e?.info.description, e?.evidence?.pick?.why]);
    if (HARM.some(([, r]) => r.test(all)) || k.closed || k.care?.length) warned++;
    bad.push(...lacking(k, all));
  }
  expect(bad).toEqual([]); expect(warned).toBeGreaterThan(50);
});
test('every town the same', () => {
  const bad = towns().flatMap((t) => { const k = knownOfTown(t); return lacking(k, words(k)); });
  expect(bad).toEqual([]);
  const v = aboutIt(knownOfTown(towns().find((t) => t.name === 'Victor Harbor')!))!; expect([v.first, ...v.more].filter((x) => /for a swim/.test(x))).toEqual([expect.stringMatching(/for a swim\..*algal bloom/)]);
});
test('a warning is never the only reason an answer grows too long to hear', () => {
  const long = [...places().map((p) => knownOf(p)), ...towns().map(knownOfTown)].flatMap((k) => { const a = aboutIt(k); return a ? [a.first] : []; }).map((s) => s.split(' ').length).sort((a, b) => a - b);
  expect(long[Math.floor(long.length * 0.95)]).toBeLessThanOrEqual(60); expect(long.at(-1)).toBeLessThanOrEqual(100); // Blowhole Beach: what is closed, the rip and the bloom
});
test('a place whose water is shut says so even when asked about swimming and nothing is written down', () => {
  const k: Known = { name: 'Some Ponds', closed: 'Partly closed. Nobody may swim here for now.' };
  expect(aboutTopic(k, 'water')).toBe('I don’t have anything about swimming at Some Ponds. Partly closed. Nobody may swim here for now.');
});
