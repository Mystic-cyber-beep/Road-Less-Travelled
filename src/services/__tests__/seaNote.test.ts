/** One warning for the sea off South Australia, at every salt-water place that brings people to it, from one file with its page and day. */
import { mergeSamePlaces } from '../../core/canonical';
import { haversine } from '../../core/geo';
import type { Topic } from '../../core/ask';
import { aboutIt, aboutTopic, withWarnings } from '../../core/guideTalk';
import { THEMED_KINDS } from '../../core/places';
import { accessRead, asPlace, catalogue } from '../catalogue';
import { dayWords } from '../closures';
import { asCuratedPlace, curatedDestinations, curatedFor, plannerNote } from '../curation';
import { knownOf, knownOfTown, towns } from '../placeTalk';
import { saltWater, seaLineFor, seaNotes } from '../seaNote';

const NOTE = seaNotes().note!.says, [W, S, E, N] = [129, -38.1, 141.003, -26];
const inSA = (p: { lonlat: [number, number] }) => p.lonlat[0] >= W && p.lonlat[0] <= E && p.lonlat[1] >= S && p.lonlat[1] <= N;
const places = () => mergeSamePlaces([...curatedDestinations().map(asCuratedPlace), ...catalogue().places.map(asPlace)].filter((p) => p.name && !THEMED_KINDS.includes(p.kind) && inSA(p)), haversine);
/** written apart from the app's own list (core/careWords.ts) */
const WET = /\b(swim|swims|swimming|beach|beaches|rock ?pools?|wade|wading|surf|surfing|snorkel|snorkelling|dive|diving|paddle(?! steamer)|paddling|kayak\w*|canoe\w*|the sand|reef|sea caves?)\b/i;
const TOPICS: Topic[] = ['walk', 'play', 'toilets', 'picnic', 'dogs', 'parking', 'cost', 'hours', 'season', 'water', 'view', 'fire', 'closed'];

test('the note has its page and its day, says the month, and never that anywhere is clear or safe', () => {
  const n = seaNotes().note!;
  expect(n.page).toBe('https://southaustralia.com/alerts/algal-bloom'); expect(n.at).toMatch(/^20\d\d-\d\d-\d\d$/);
  expect(n.says).toContain(dayWords(n.at).split(' ').slice(1).join(' ')); expect(n.says).not.toMatch(/\bsafe|all clear|fine to|no bloom/i); expect(n.says.length).toBeLessThanOrEqual(130);
});
test('it is written in one place only', () => {
  for (const f of ['worldPicks', 'curatedPlaces', 'townFacts', 'closures']) expect([f, /algal/i.test(JSON.stringify(require(`../../data/${f}.json`)))]).toEqual([f, false]);
});
test('every place that speaks of getting in the water has been sorted into salt or fresh by somebody', () => {
  const unsorted = places().filter((p) => { const k = knownOf(p); return WET.test([p.name, k.why, k.access, k.walk?.note].join(' ')) && saltWater(p) === null; }).map((p) => `${p.id} ${p.name}: ${p.lonlat}`);
  expect(unsorted).toEqual([]);
});
test('said in the same answer, every time, at the places named', () => {
  const all = places(), named = ['Glenelg Beach', 'Port Noarlunga Jetty', 'Encounter Marine Park', 'Moonta Bay Jetty', 'Beachport Jetty', 'Lincoln National Park', 'Troubridge Island Conservation Park', 'Emu Bay Beach', 'Stokes Bay Beach', 'Brown Beach', 'Hanson Bay', 'Western River Cove',
    'Waitpinga Beach', 'Parsons Beach', 'Tunkalilla Beach', 'Blowhole Beach', 'Fishery Beach', 'Morgan\'s Beach', 'Aldinga Beach', 'Henley Beach', 'Second Valley', 'Port Willunga', 'Grange Beach'];
  for (const n of named) { const p = all.find((x) => x.name === n); expect([n, !!p && knownOf(p).sea]).toEqual([n, NOTE]); }
});
test('salt water: no answer brings anybody to it without the note. Fresh water: never said', () => {
  const bad: string[] = []; let salt = 0;
  for (const k of [...places().map((p) => ({ ...knownOf(p), salt: saltWater(p) })), ...towns().map((t) => ({ ...knownOfTown(t), salt: t.id in seaNotes().sea }))]) {
    const a = aboutIt(k), said = [...(a ? [a.first, ...a.more] : []), withWarnings(k, `${k.name}, 3 kilometres to the north.`)];
    if (k.salt) salt++;
    // "I don’t have anything about dogs at Henley Beach" brings nobody to the water: there, its name alone doesn't count
    const wet = (s: string) => WET.test(s), asked = TOPICS.map((t) => aboutTopic(k, t)), missed = [...said.filter((s) => wet(s) && !s.includes(NOTE)), ...asked.filter((s) => wet(s.split(k.name).join('')) && !s.includes(NOTE))];
    bad.push(...(k.salt ? missed : [...said, ...asked].filter((s) => s.includes(NOTE))).map((s) => `${k.name}: ${s}`));
  }
  expect(bad).toEqual([]); expect(salt).toBeGreaterThan(130);
});
test('on the screens it is a line of its own, and never inside the words read from a page', () => {
  const at = (name: string) => places().find((x) => x.name === name)!;
  for (const n of ['Glenelg Beach', 'Henley Beach', 'Waitpinga Beach', 'Lincoln National Park', 'Grange Beach', 'Second Valley', 'Ingalalla Falls']) expect([n, seaLineFor(at(n))]).toEqual([n, NOTE]);
  for (const n of ['Ewens Ponds', 'Milang Jetty', 'Myponga Reservoir Reserve', 'Happy Valley Reservoir']) expect([n, seaLineFor(at(n))]).toEqual([n, null]);
  for (const p of places()) { const c = curatedFor(p); expect(`${c ? plannerNote(c).access : ''} ${accessRead(p) ?? ''}`).not.toMatch(/algal/i); }
});
test('none of our own words promise clear or clean water at the sea', () => {
  const bad = places().filter((p) => saltWater(p)).flatMap((p) => { const k = knownOf(p); return /\b(clear|clearer|clean|cleaner|pristine)\b[^.]* (water|sea|waters)\b/i.test(`${k.why ?? ''} ${k.access ?? ''}`) ? [`${p.name}: ${k.why} ${k.access}`] : []; });
  expect(bad).toEqual([]);
});
test('taken away in the one place, it is gone everywhere', () => {
  const d = seaNotes(), kept = d.note;
  try { d.note = null; for (const p of places()) expect(`${knownOf(p).sea ?? ''}${seaLineFor(p) ?? ''}`).not.toMatch(/algal/i); for (const t of towns()) expect(knownOfTown(t).sea).toBeNull(); } finally { d.note = kept; }
});
test('what was read of a town on an earlier day is said with that day, and never the town’s', () => {
  let n = 0;
  for (const t of towns()) {
    const k = knownOfTown(t), a = aboutIt(k)!, said = [a.first, ...a.more, ...TOPICS.map((x) => aboutTopic(k, x))];
    for (const e of t.earlier ?? []) { expect(e.at < t.at).toBe(true); expect(e.facts.length).toBeGreaterThan(0);
      for (const f of e.facts) { n++; expect(t.access).not.toContain(f); const hit = said.filter((s) => s.includes(f.slice(0, 30))); expect(hit.length).toBeGreaterThan(0); for (const s of hit) { expect(s).toContain(`As of ${dayWords(e.at)}, ${f.slice(0, 30)}`); expect(s).not.toMatch(new RegExp(`${dayWords(t.at)}, it said: [^]*As of`)); } } }
  }
  expect(n).toBe(3);
});
test('an earlier page’s hours are said with their own day, apart from the town’s', () => {
  const k = { name: 'Sometown', why: 'A town.', access: 'The hall is open 9 am to 5 pm. As of 30 December 2026, the mill is open 10 am to 4 pm.', read: '2 January 2027' };
  expect(aboutTopic(k, 'hours')).toBe('As of 30 December 2026, the mill is open 10 am to 4 pm. When we read its page on 2 January 2027, it said: The hall is open 9 am to 5 pm. Check its page before you go.');
});
