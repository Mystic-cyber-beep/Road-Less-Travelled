import { dayRange } from '../../core/mapRange';

const at = (d: number, h: number, mi = 0) => new Date(2026, 11, d, h, mi).getTime();

describe('the live map for one day, from the database', () => {
  let svc: typeof import('../mapRange');
  let me: string;
  beforeAll(async () => {
    require('expo-sqlite').__resetAll();
    jest.resetModules();
    const db = require('../../data/db') as typeof import('../../data/db');
    const { store } = require('../../state/store') as typeof import('../../state/store');
    svc = require('../mapRange');
    me = store.get().me.id;
    const d = await db.getDb();
    const trip = async (id: string, user: string, start: number, mins: number, purpose: string | null, activity = 'drive', reverse = false) => {
      await d.runAsync('INSERT INTO journeys (id, user_id, started_at, ended_at, status, updated_at, purpose, activity) VALUES (?, ?, ?, ?, ?, 0, ?, ?)', id, user, start, start + mins * 60_000, 'done', purpose, activity);
      for (let i = 0; i <= mins; i++) {
        const k = reverse ? mins - i : i;
        await d.runAsync('INSERT INTO points (journey_id, seg, t, lat, lon) VALUES (?, 0, ?, ?, ?)', id, start + i * 60_000, -35, 138.5 + k * 0.01);
      }
    };
    await trip('there', me, at(25, 9), 10, 'adventure');
    await trip('back', me, at(25, 15), 10, 'adventure', 'drive', true); // the same road again, later
    await trip('work', me, at(25, 18), 5, 'work');
    await trip('walk', me, at(25, 19), 5, null, 'walk');
    await trip('night', me, at(25, 23, 55), 10, 'adventure'); // across midnight
    await trip('other', 'someone-else', at(25, 10), 10, 'adventure'); // another account on the phone
  });

  test('only my routes that day, the same road twice, a walk dashed, a midnight trip split', async () => {
    const r = dayRange(at(25, 12)) as any;
    const m = await svc.loadRangeMap(r, { color: '#123456' });
    expect(m.journeys).toBe(5);
    const ids = new Set(m.fc.features.map((f: any) => f.properties.journey));
    expect(ids.has('other')).toBe(false);
    expect(m.fc.features.filter((f: any) => f.properties.walk === 1)).toHaveLength(1);
    // there and back count twice; the midnight trip only its first 4 minutes
    const there = m.fc.features.find((f: any) => f.properties.journey === 'there')!.geometry as any;
    const night = m.fc.features.find((f: any) => f.properties.journey === 'night')!.geometry as any;
    expect(there.coordinates).toHaveLength(11);
    expect(night.coordinates).toHaveLength(5);
    const next = await svc.loadRangeMap(dayRange(at(26, 12)) as any, { color: '#123456' });
    expect(next.journeys).toBe(1);
    expect(next.fc.features[0].geometry).toMatchObject({ type: 'LineString' });
  });

  test('By purpose: work hidden when only adventures are chosen; walks still shown', async () => {
    const m = await svc.loadRangeMap(dayRange(at(25, 12)) as any, { color: '#123456', purposes: ['adventure'] });
    const ids = m.fc.features.map((f: any) => f.properties.journey);
    expect(ids).not.toContain('work');
    expect(ids).toContain('walk');
  });

  test('an empty day says so (no lines, nothing invented)', async () => {
    const m = await svc.loadRangeMap(dayRange(at(20, 12)) as any, { color: '#123456' });
    expect(m).toMatchObject({ journeys: 0, driveKm: 0, walkKm: 0, ms: 0 });
    expect(m.fc.features).toHaveLength(0);
  });
});
