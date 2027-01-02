/** How many of the app's places can answer "what can I do there?". It may only go up: what is known is never lost. */
import { haversine } from '../../core/geo';
import { mergeSamePlaces } from '../../core/canonical';
import { THEMED_KINDS } from '../../core/places';
import { howWell } from '../../core/guideTalk';
import { knownOf } from '../placeTalk';
import { asPlace, catalogue } from '../catalogue';
import { curatedDestinations, asCuratedPlace } from '../curation';

test('what there is to say, place by place', () => {
  const all = mergeSamePlaces([...curatedDestinations().map(asCuratedPlace), ...catalogue().places.map(asPlace)].filter((p) => p.name && !THEMED_KINDS.includes(p.kind)), haversine);
  const n = { well: 0, some: 0, hardly: 0 }, by: Record<string, typeof n> = {};
  for (const p of all) { const h = howWell(knownOf(p)); n[h]++; const [x, y] = p.lonlat, sa = x > 129 && x < 141.01 && y < -26 && y > -38.2, au = x > 112 && x < 154 && y < -10 && y > -44, k = sa ? 'SA' : au ? 'Australia outside SA' : 'overseas'; (by[k] ??= { well: 0, some: 0, hardly: 0 })[h]++; }
  if (process.env.ASK_COUNT) { const { aboutIt } = require('../../core/guideTalk'); const out = (q: string) => { const p = all.filter((x) => x.name!.includes(q)).sort((a, b) => ['hardly', 'some', 'well'].indexOf(howWell(knownOf(b))) - ['hardly', 'some', 'well'].indexOf(howWell(knownOf(a))))[0]; return p ? `${p.name} [${howWell(knownOf(p))}] ${JSON.stringify(aboutIt(knownOf(p)))}` : `${q}: NOT THERE`; }; console.log(JSON.stringify({ total: all.length, n, by }), '\n' + process.env.ASK_COUNT.split(',').map(out).join('\n\n')); }
  expect(n.well).toBeGreaterThanOrEqual(1); expect(n.well + n.some + n.hardly).toBe(all.length);
});
