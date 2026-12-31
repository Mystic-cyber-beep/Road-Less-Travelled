/** My Pins as it is really drawn: the page's own components are run, and what comes out is read. Only the phone's own pieces are stood in for. */
jest.mock('react-native', () => ({ ...jest.requireActual('../../../../test/shims/react-native'), View: 'View', Pressable: 'Pressable', Modal: 'Modal', ScrollView: 'ScrollView', FlatList: 'FlatList', Text: 'Text', TextInput: 'TextInput', StyleSheet: { create: (x: any) => x, flatten: (x: any) => x, absoluteFill: {}, hairlineWidth: 1 },
  useWindowDimensions: () => ({ width: 411, height: 914, fontScale: 1 }), useColorScheme: () => 'light', Animated: { Value: class { interpolate() { return 0; } }, View: 'View' }, Easing: { out: () => 0, inOut: () => 0, ease: 0, bezier: () => 0 }, AccessibilityInfo: { addEventListener: () => ({ remove() {} }), isReduceMotionEnabled: async () => false }, Dimensions: { get: () => ({ width: 411, height: 914 }) } }));
jest.mock('expo-image', () => ({ Image: 'Photo' })); jest.mock('expo-router', () => ({ router: {} })); jest.mock('expo-linear-gradient', () => ({ LinearGradient: 'View' })); jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Icon' }));
jest.mock('react-native-svg', () => new Proxy({ __esModule: true, default: 'Svg' }, { get: (o: any, k: string) => o[k] ?? k })); jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../../PinPicture', () => ({ PinPicture: 'PinPicture', SpotMap: 'SpotMap', usePinPhoto: (p: any) => (globalThis as any).__photo?.(p) ?? null }));
jest.mock('../parts', () => ({ SpotPrint: 'SpotPrint', TakeMe: 'TakeMe', MapBy: 'MapBy', firstName: (s: any) => s.name, useFirstScreen: () => ({ h: 340, tall: 340, onBox() {}, measure: () => () => {} }) }));
jest.mock('../RoadPost', () => ({ PlaceRow: 'PlaceRow', ROUND: { stop: 10, card: 40 }, picW: (w: number) => w - 32, RoadStop: 'RoadStop' }));
jest.mock('../../FeedPhoto', () => ({ FeedPhoto: 'FeedPhoto' })); jest.mock('../../FeedCard', () => ({ placeOf: () => null })); jest.mock('../../PosterPage', () => ({ BIG: {}, usePage: () => ({}) })); jest.mock('../../brand', () => ({ useStatusBar() {} })); jest.mock('../../ui', () => ({ Button: 'Button', T: 'T' }));
jest.mock('../../../theme', () => ({ useTheme: () => ({ dark: false, header: '#eee', muted: '#666', text: '#000' }) }));
import * as React from 'react';
import { MAP_BY } from '../../../core/bigFeed';
import { newPin } from '../../../core/pins';
import { makeWallScroll } from '../../../services/wallScroll';
import { LookPins } from '../LookPins';

/** Runs a component once, the way React would for its first drawing. */
const inside = (React as any).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
const hooks = { useState: (v: any) => [typeof v === 'function' ? v() : v, () => {}], useMemo: (f: any) => f(), useCallback: (f: any) => f, useRef: (v: any) => ({ current: v }), useEffect() {}, useSyncExternalStore: (_: any, f: any) => f(), useContext: (c: any) => c._currentValue, useId: () => 'x' };
function drawn(node: any, out: { type: string; props: any }[] = []): typeof out {
  if (Array.isArray(node)) { node.forEach((x) => drawn(x, out)); return out; }
  if (!node || typeof node !== 'object') return out;
  const f = typeof node.type === 'function' ? node.type : node.type?.type;
  if (f) return drawn(f(node.props), out);
  if (typeof node.type === 'string') out.push({ type: node.type, props: node.props });
  drawn(node.props?.picture, out); drawn(node.props?.children, out); return out;
}
const words = (xs: ReturnType<typeof drawn>) => xs.filter((x) => x.type === 'T').map((x) => [x.props.children].flat().join(''));
function page(photo: any, extra: object = {}) {
  (globalThis as any).__photo = () => photo;
  const pin = { ...newPin({ kind: 'place', place: { id: 'made-up:1', name: 'Example Lookout', kind: 'lookout', lonlat: [138.6, -34.9] } as any }, 'p1', 1), ...extra };
  const was = inside.H; inside.H = hooks;
  try { return drawn(React.createElement(LookPins as any, { plan: null, pins: [pin], most: 24, add: null, box: 800, clear: 90, here: [138.6, -34.9], width: 411, all: [], onOpen() {}, scroll: makeWallScroll(), top: 0 })); } finally { inside.H = was; }
}
const has = (xs: ReturnType<typeof drawn>, type: string) => xs.filter((x) => x.type === type);

describe('the picture and the words under it always go together', () => {
  test('your own photo is the picture, and says only you see it', () => {
    const mine = { source: { uri: 'file:///mine.jpg' }, credit: 'Your photo, private to you', short: '' }, xs = page(mine);
    expect(words(xs)).toContain('Your photo, private to you');
    expect(has(xs, 'SpotPrint')).toHaveLength(0); expect(has(xs, 'PinPicture')[0].props.photo).toBe(mine);
  });
  test('a photo found online is the picture, with who took it', () => {
    const found = { source: { uri: 'https://example.org/a.jpg' }, credit: 'Photo: Sam Example · CC BY 4.0', short: '© Sam Example · CC BY 4.0' }, xs = page(found);
    expect(words(xs)).toContain('Photo: Sam Example');
    expect(has(xs, 'SpotPrint')).toHaveLength(0); expect(has(xs, 'PinPicture')[0].props.photo).toBe(found);
  });
  test('no photo: the map, and whose map it is', () => {
    const xs = page(null);
    expect(has(xs, 'SpotPrint')).toHaveLength(1); expect(has(xs, 'PinPicture')).toHaveLength(0); expect(words(xs)).toContain(MAP_BY);
  });
});

test('your own photo of a pin is only ever asked for on your own pages', () => {
  const fs = require('fs'), path = require('path'), root = path.join(__dirname, '../../..'), found: string[] = [];
  const look = (d: string) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) { if (f.name !== '__tests__') look(p); } else if (/\.tsx?$/.test(f.name) && /pinCovers'|usePinPhoto|pins:covers/.test(fs.readFileSync(p, 'utf8'))) found.push(path.relative(root, p)); } };
  look(root);
  // the three in data/ only say whose it is, when more than one person uses the phone. dataExport is your own backup, on your phone. The shared boards, postcards and everything that is sent aren't here, and must not be. PinWall's `Print` is given places, never your pins, for a card
  expect(found.sort()).toEqual(['app/pins/index.tsx', 'components/PinPicture.tsx', 'components/PinSheet.tsx', 'components/PinWall.tsx', 'components/look/LookPins.tsx', 'data/joinKept.ts', 'data/pinOwner.ts', 'data/whose.ts', 'services/dataExport.ts', 'services/dataImport.ts', 'services/onlyHere.ts', 'services/pinCovers.ts', 'services/pins.ts']);
});
