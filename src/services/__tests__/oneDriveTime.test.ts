import { signFor } from '../../core/bigFeed';
import { driveWords } from '../../core/closer';
import { driveSaid } from '../../core/driveEstimate';
import { haversine } from '../../core/geo';
import { legEstimate } from '../../core/outings';
import { planFromBoard } from '../../core/pins';
import { DEFAULT_PREFS } from '../../core/outings';
import { curatedNear, driveTo } from '../curation';
import { withEnd } from '../pins';

const inMinutes = (words: string) => { const h = /(\d+) h/.exec(words)?.[1] ?? '0', m = /(\d+) min/.exec(words)?.[1] ?? /h (\d+)/.exec(words)?.[1] ?? '0'; return +h * 60 + +m; };

test('from one spot, a place is the same drive away on Discover, in the Feed, in My Pins and in a plan', () => {
  let n = 0;
  for (const here of [[138.6035, -34.9545], [138.6007, -34.9285], [138.4945, -34.92], [138.55, -35.55]] as [number, number][])
    for (const p of curatedNear([138.6, -34.93], 150)) {
      const min = legEstimate(here, driveTo(p)).min, plan = driveSaid(min), feed = signFor(haversine(here, p.lonlat), false, driveTo(p), here), discover = driveWords(min);
      expect([p.name, inMinutes(feed)]).toEqual([p.name, inMinutes(plan)]);
      expect([p.name, inMinutes(discover.replace(/ hours?/, ' h').replace(/ minutes/, ' min'))]).toEqual([p.name, inMinutes(plan)]);
      n++;
    }
  expect(n).toBeGreaterThan(40);
});

test('a day planned from pins measures to the same car park', () => {
  const from: [number, number] = [138.6035, -34.9545];
  for (const p of curatedNear([138.6, -34.93], 60)) {
    const pin = withEnd({ id: p.id, place: { ...p, name: p.name! } } as any);
    const plan = planFromBoard({ boardId: 'b', boardName: 'b', from, startName: 'here', pins: [pin], prefs: { ...DEFAULT_PREFS, minutes: 720 } as any });
    if (plan.outing && !p.route) expect([p.name, driveSaid(plan.outing.stops[0].legMin)]).toEqual([p.name, driveSaid(legEstimate(from, driveTo(p)).min)]);
  }
});
