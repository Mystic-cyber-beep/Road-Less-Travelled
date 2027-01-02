/**
 * The two maps on the car's screen (plugins/car/day.json, night.json) are the phone's own main map, by day and the one blue night, with the
 * gold of their own roads in them, and can't drift from it. Changed the phone's map? CAR_MAPS=write npx jest carMaps   writes both again.
 */
jest.mock('@maplibre/maplibre-react-native', () => ({ Layer: 'Layer', GeoJSONSource: 'GeoJSONSource' }));
jest.mock('react', () => ({ ...jest.requireActual('react'), useMemo: (f: () => unknown) => f() }));
const mockGone = jest.fn(async (..._: any[]) => {}), mockWritten = jest.fn(async (..._: any[]) => {});
jest.mock('expo-file-system/legacy', () => ({ documentDirectory: 'file:///here/', deleteAsync: (...a: any[]) => mockGone(...a), writeAsStringAsync: (...a: any[]) => mockWritten(...a) }));
import * as fs from 'fs';
import * as path from 'path';
import { OwnRoads } from '../components/OwnRoads';
import { GOLD, GOLD_DAY } from '../core/litMap';
import { Poster, litPoster, posterFor } from '../services/posterMap';
import { UNDER_NAMES } from '../services/mapStyle';
import { accountChanged } from '../state/accountChange';
import { carRoads } from '../services/carRoads';

const root = path.join(__dirname, '../..'), swift = fs.readFileSync(path.join(root, 'plugins/car/RLTCarScene.swift'), 'utf8');
function made(p: Poster) {
  const style = JSON.parse(p.mapStyle), night = !!p.lit, tree = (OwnRoads as any).type({ data: '', look: p.look, road: p.ink.road, edge: p.ink.casing, land: p.ink.land, bold: 1, wander: false, lit: night && 'mine', day: night ? false : 'gold', whose: false });
  const roads = (tree.props.children as any[]).map(({ props: { beforeId, ...l } }) => { expect(beforeId).toBe(UNDER_NAMES); return { ...l, source: tree.props.id }; });
  style.sources[tree.props.id] = { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, tolerance: tree.props.tolerance };
  const at = style.layers.findIndex((l: any) => l.id === UNDER_NAMES); expect(at).toBeGreaterThan(0);
  style.layers.splice(at, 0, ...roads);
  return style;
}

test.each([['day', () => posterFor('gulf')], ['night', () => litPoster(posterFor('gulf'))]] as [string, () => Poster][])('by %s the car wears the phone’s own map', (name, poster) => {
  const file = path.join(root, `plugins/car/${name}.json`), want = made(poster());
  if (process.env.CAR_MAPS === 'write') fs.writeFileSync(file, `${JSON.stringify(want)}\n`);
  const has = JSON.parse(fs.readFileSync(file, 'utf8'));
  expect(has).toEqual(JSON.parse(JSON.stringify(want)));
  const gold = has.layers.filter((l: any) => l.source === 'rlt-explored');
  expect(gold.length).toBe(5); expect(gold.map((l: any) => l.paint['line-color'])).toContain(name === 'night' ? GOLD.road : GOLD_DAY.road);
  expect(swift).toContain('withIdentifier: "rlt-explored"');
});

test('their own roads are written where the car looks, never anybody else’s, and go when they may be out of date or somebody else signs in', async () => {
  const me = { kind: 'me' } as const, all = { kind: 'family' } as const, at = 'file:///here/car-roads.json';
  expect(swift).toContain('"car-roads.json"');
  await carRoads(all, 'everyone', 0); expect(mockWritten).not.toHaveBeenCalled(); expect(mockGone).not.toHaveBeenCalled();
  await carRoads(me, 'mine', 0); await carRoads(me, 'mine', 1); expect(mockWritten.mock.calls).toEqual([[at, 'mine']]);
  await carRoads(all, 'everyone', 1); expect(mockGone).not.toHaveBeenCalled(); // only looked at somebody else's: theirs are still true
  await carRoads(all, 'everyone', 2); expect(mockGone).toHaveBeenCalledTimes(1);
  await carRoads(me, 'mine', 2); expect(mockWritten).toHaveBeenCalledTimes(2);
  await accountChanged(); expect(mockGone).toHaveBeenCalledTimes(2);
});
