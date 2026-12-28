/** The iPhone widgets load before the first screen: nothing about them may stop the app from opening. */
const kept: any[] = [];
let broken = false;
/** As the iPhone's settings store: null anywhere is refused with an error. */
const keep = (v: any) => { if (broken || JSON.stringify(v).includes('null')) throw new Error('Exception in HostFunction: <unknown>'); kept.push(v); };
jest.mock('expo-widgets', () => ({
  widgetsDirectory: null,
  createWidget: (_n: string, _l: unknown, p: any) => { keep(p); return { updateSnapshot: keep }; },
}), { virtual: true });
jest.mock('@expo/ui/swift-ui', () => ({}), { virtual: true });
jest.mock('@expo/ui/swift-ui/modifiers', () => ({}), { virtual: true });
import { EMPTY_WIDGET } from '../types';

const load = () => { let m: any; jest.isolateModules(() => { m = require('../RoadWidgets.ios'); }); return m; };
beforeEach(() => { kept.length = 0; broken = false; });

test('a new install, with no badge or maps yet, is accepted', () => {
  const w = load();
  expect(kept).toHaveLength(2);
  w.updateRoadWidgets({ ...EMPTY_WIDGET, headline: '12 km', mapLight: 'file:///a.png' });
  expect(kept[2]).toMatchObject({ headline: '12 km', mapLight: 'file:///a.png' });
  expect('badge' in kept[2]).toBe(false);
});
test('widgets that cannot be set up never stop the app from opening', () => {
  broken = true;
  const w = load();
  expect(() => w.updateRoadWidgets(EMPTY_WIDGET)).not.toThrow();
});
