/** My Pins as it is really drawn: the page's own components are run, and what comes out is read. Only the phone's own pieces are stood in for. */
jest.mock('react-native', () => ({ ...jest.requireActual('../../../test/shims/react-native'), View: 'View', Pressable: 'Pressable', Modal: 'Modal', ScrollView: 'ScrollView', FlatList: 'FlatList', Text: 'Text', TextInput: 'TextInput', StyleSheet: { create: (x: any) => x, flatten: (x: any) => x, absoluteFill: {}, hairlineWidth: 1 },
  useWindowDimensions: () => ({ width: 411, height: 914, fontScale: 1 }), useColorScheme: () => 'light', Animated: { Value: class { interpolate() { return 0; } }, View: 'View' }, Easing: { out: () => 0, inOut: () => 0, ease: 0, bezier: () => 0 }, AccessibilityInfo: { addEventListener: () => ({ remove() {} }), isReduceMotionEnabled: async () => false }, Dimensions: { get: () => ({ width: 411, height: 914 }) } }));
jest.mock('expo-image', () => ({ Image: 'Photo' })); jest.mock('expo-router', () => ({ router: {} })); jest.mock('expo-linear-gradient', () => ({ LinearGradient: 'View' })); jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Icon' }));
jest.mock('react-native-svg', () => new Proxy({ __esModule: true, default: 'Svg' }, { get: (o: any, k: string) => o[k] ?? k })); jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../BackButton', () => ({ BackButton: 'BackButton' })); jest.mock('../PinPicture', () => ({ PinPicture: 'PinPicture' })); jest.mock('../PostcardArt', () => ({ INK: '#000', PAPER_WHITE: '#fff', SUN: '#fc0' })); jest.mock('../brand', () => ({ useStatusBar() {} })); jest.mock('../ui', () => ({ T: 'T', Button: 'Button', SquareButton: 'SquareButton', BigTitle: 'BigTitle' }));
jest.mock('../../theme', () => ({ useTheme: () => ({ dark: false }), useSky: () => ({ id: 'gulf', sky: ['#5FBDBE', '#A9D9CE', '#FFEFC9'], skyText: '#0B2F34', sea: '#0B7F8C' }), CREDIT: { photo: {}, map: {} } }));
const mockShapes: Record<string, number> = {};
jest.mock('../../services/pinShapes', () => ({ usePinShapes: () => true, pinShape: (p: any) => mockShapes[p.id] ?? 1.3, learnPinShape: () => false })); jest.mock('../../services/pinCovers', () => ({ usePinCovers: () => ({}) })); jest.mock('../../services/beenDays', () => ({ useBeenDays: () => ({}) }));
jest.mock('../../services/placeGallery', () => ({ hasKnownPhoto: (p: any) => p.id !== 'made-up:0' }));
jest.mock('../../services/openAgain', () => ({ useOpenAgain: () => new Set() })); jest.mock('../../services/closures', () => ({ closureFor: (p: any) => (p.id === 'made-up:3' ? { label: 'Closed for now' } : null) }));
import * as React from 'react';
import { newPin } from '../../core/pins';
import { makeWallScroll } from '../../services/wallScroll';
import { LOOSE, around, closest, smallBoards } from '../../core/pinWall';
import { ME, SeaBoard, SmallBoards, lean, nameSize } from '../PinUp';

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
const pin = (i: number) => newPin({ kind: 'place', place: { id: `made-up:${i}`, name: `Example ${i}`, kind: 'lookout', lonlat: [138.6, -34.9] } as any }, `p${i}`, 1);
const board = (n: number, more: object = {}) => { const was = inside.H; inside.H = hooks; try { return drawn(React.createElement(SeaBoard as any, { pins: Array.from({ length: n }, (_, i) => pin(i)), width: 354, onOpen() {}, scroll: makeWallScroll(), ...more })); } finally { inside.H = was; } };
const has = (xs: ReturnType<typeof drawn>, type: string) => xs.filter((x) => x.type === type), prints = (xs: ReturnType<typeof drawn>) => xs.filter((x) => x.type === 'Pressable'), pinsIn = (xs: ReturnType<typeof drawn>, color: string) => xs.filter((x) => x.type === 'Circle' && x.props.fill === color).length;

test.each([1, 2, 12, 200])('%i pins: every one is up once, with its name and one pin in it', (n) => {
  const xs = board(n), said = words(xs);
  expect(prints(xs)).toHaveLength(n); for (let i = 0; i < n; i++) expect(said.filter((x) => x === `Example ${i}`)).toHaveLength(1);
  expect(pinsIn(xs, ME.color)).toBe(n);
  // two hundred at once, and only the few at the top have a picture until it is known where the rest are
  expect(has(xs, 'PinPicture').length).toBeLessThanOrEqual(8); expect(has(xs, 'PinPicture').length).toBe(Math.min(n, 8));
});
test('a long word in a name is written smaller, not cut in two, and a short one never is', () => {
  expect(nameSize('Hallett Cove Conservation Park', 126, 2, 20)).toBe(16); expect(nameSize('Henley Beach', 126, 2, 20)).toBe(20); expect(nameSize('Hallett Cove Conservation Park', 150, 1, 20)).toBe(20);
});
test('nothing is laid on a photo', () => { for (const x of has(board(5), 'PinPicture')) expect(x.props.children).toBeUndefined(); });
test('a print hangs the same way whatever else is up, and never by much', () => { for (let i = 0; i < 300; i++) { const a = lean(`p${i}`); expect(a).toBe(lean(`p${i}`)); expect(Math.abs(a)).toBeGreaterThanOrEqual(1); expect(Math.abs(a)).toBeLessThanOrEqual(3.4); } });
test('one that is closed says so, to the eye and to a screen reader', () => { const xs = board(5); expect(words(xs)).toContain('Closed for now'); expect(prints(xs).map((x) => x.props.accessibilityLabel)).toContain('Example 3, Closed for now'); });
test('where a friend pins as well, whose it is, is in words and not only in the colour', () => {
  const jess = { name: 'Jess', color: '#FFB92E' }, xs = board(4, { by: (p: any) => (p.id === 'p1' ? jess : ME) });
  expect(pinsIn(xs, jess.color)).toBe(1); expect(words(xs).filter((x) => x === 'from Jess')).toHaveLength(1); expect(prints(xs).map((x) => x.props.accessibilityLabel)).toContain('Example 1, pinned by Jess');
});
test('ideas on a bare board have no pin holding them up, and are said not to be pinned', () => {
  const xs = board(4, { loose: true }); expect(words(xs).filter((x) => x === 'Pin it up')).toHaveLength(4); for (const x of prints(xs)) expect(x.props.accessibilityLabel).toMatch(/not pinned yet$/);
});

test('your own photo of a pin is only ever asked for on your own pages', () => {
  const fs = require('fs'), path = require('path'), root = path.join(__dirname, '../..'), found: string[] = [];
  const look = (d: string) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) { if (f.name !== '__tests__') look(p); } else if (/\.tsx?$/.test(f.name) && /pinCovers'|usePinPhoto|pins:covers/.test(fs.readFileSync(p, 'utf8'))) found.push(path.relative(root, p)); } };
  look(root);
  // the three in data/ only say whose it is, when more than one person uses the phone. dataExport is your own backup, on your phone. keepOnline is your own copy online, which nobody but you can read, off until Kara has said yes again (docs/BACKUP_SWITCH_ON.md). The shared boards, postcards and everything that is sent aren't here, and must not be. PinWall's `Print` is given places, never your pins, for a card
  expect(found.sort()).toEqual(['components/PinPicture.tsx', 'components/PinSheet.tsx', 'components/PinUp.tsx', 'components/PinWall.tsx', 'data/joinKept.ts', 'data/pinOwner.ts', 'data/whose.ts', 'services/dataExport.ts', 'services/dataImport.ts', 'services/keepOnline.ts', 'services/onlyHere.ts', 'services/pinCovers.ts', 'services/pins.ts']);
});

test('the map opens on the nearest few pins, and on all of them when none is near', () => {
  const at = (id: string, lon: number, lat: number) => ({ id, place: { lonlat: [lon, lat] } }) as any, here: [number, number] = [138.6, -34.93];
  const pins = [at('bali', 115.2, -8.6), at('far', 138.6, -35.5), at('close', 138.61, -34.94)];
  expect(around(pins, here)).toEqual([here, [138.61, -34.94], [138.6, -35.5]]);
  expect(around([pins[0]], here)).toBeNull();
  expect(closest(pins, here).map((x) => x.pin.id)).toEqual(['close', 'far', 'bali']);
});

test('a photo stays in its column when shapes are learned and more go up', () => {
  const refs: any[] = [];
  const draw = (n: number) => { // the board's own two memories last from one drawing to the next, as on a phone
    let i = 0; const was = hooks.useRef; hooks.useRef = (v: any) => (i < 2 ? (refs[i++] ??= { current: v }) : { current: v });
    try { const cols = board(n).filter((x) => x.type === 'View' && x.props.style?.gap === 22); return cols.map((c) => [c.props.children].flat().map((x: any) => x.props.pin.id as string)); } finally { hooks.useRef = was; }
  };
  try {
    const first = draw(16); expect(first).toHaveLength(2);
    for (let i = 0; i < 16; i++) mockShapes[`p${i}`] = i > 4 && i % 2 ? 0.6 : 1.9;
    const then = draw(32), last = draw(48);
    first.forEach((c, k) => expect(then[k].slice(0, c.length)).toEqual(c)); then.forEach((c, k) => expect(last[k].slice(0, c.length)).toEqual(c));
    expect(last.flat()).toHaveLength(48);
    refs.length = 0; expect(draw(16)).not.toEqual(first); // dealt afresh, those shapes do land differently: the memory is what holds them
  } finally { for (const k of Object.keys(mockShapes)) delete mockShapes[k]; }
});

describe('the front of My Pins: every board, small', () => {
  const state = (boards: Record<string, number[]>, n: number) => ({ boards: Object.keys(boards).map((id) => ({ id, name: `Board ${id}`, createdAt: 1, updatedAt: 1 })), days: [], pins: Array.from({ length: n }, (_, i) => pin(i)),
    entries: Object.entries(boards).flatMap(([boardId, l]) => l.map((i) => ({ boardId, pinId: `p${i}`, addedAt: i, dayId: null, ord: 0 }))) }) as any;
  const small = (s: any, onOpen = (_: string) => {}) => { const was = inside.H; inside.H = hooks; try { return drawn(React.createElement(SmallBoards, { list: smallBoards(s), width: 354, onOpen, scroll: makeWallScroll() })); } finally { inside.H = was; } };
  test('nothing is lost: a pin on two boards is on both, and what is on none has the last one, only when there is any', () => {
    const s = state({ a: [0, 1, 2], b: [2, 3], c: [] }, 7), all = smallBoards(s);
    expect(all.map((b) => [b.id, b.pins.map((p) => p.id)])).toEqual([['a', ['p2', 'p1', 'p0']], ['b', ['p3', 'p2']], ['c', []], [LOOSE, ['p4', 'p5', 'p6']]]);
    expect(new Set(all.flatMap((b) => b.pins.map((p) => p.id))).size).toBe(7);
    expect(smallBoards(state({ a: [0, 1] }, 2)).map((b) => b.id)).toEqual(['a']);
    // still listed on a board that has since been deleted: it is on none
    const gone = state({ a: [0], x: [1] }, 2); gone.boards.pop(); expect(smallBoards(gone).map((b) => b.pins.length)).toEqual([1, 1]);
  });
  test('each has its name, how many, and up to four of its own, with your pin in each; an empty one says so', () => {
    const opened: string[] = [], xs = small(state({ a: [0, 1, 2, 3, 4, 5], b: [6], c: [] }, 8), (id) => opened.push(id));
    expect(words(xs)).toEqual(['Board a', '6 pins', 'Board b', '1 pin', 'Board c', 'Empty for now', 'Not on a board yet', '1 pin']);
    expect(has(xs, 'PinPicture').map((x) => x.props.pin.id)).toEqual(['p5', 'p4', 'p3', 'p2', 'p6', 'p7']); expect(pinsIn(xs, ME.color)).toBe(6);
    expect(prints(xs).map((x) => x.props.accessibilityLabel)).toEqual(['Board a, 6 pins. Open the board', 'Board b, 1 pin. Open the board', 'Board c, empty for now. Open the board', 'Not on a board yet, 1 pin. Open the board']);
    prints(xs).forEach((x) => x.props.onPress()); expect(opened).toEqual(['a', 'b', 'c', LOOSE]);
  });
  test('the board’s own cover is always one of them, and photos come before pieces of map', () => {
    const s = state({ a: [0, 1, 2, 3, 4, 5] }, 6); s.boards[0].coverPinId = 'p1'; expect(has(small(s), 'PinPicture').map((x) => x.props.pin.id)).toEqual(['p1', 'p5', 'p4', 'p3']);
    expect(has(small(state({ a: [0, 1] }, 2)), 'PinPicture').map((x) => x.props.pin.id)).toEqual(['p1', 'p0']);
  });
  test('forty boards: only the few at the top have pictures until it is known where the rest are', () => {
    const xs = small(state(Object.fromEntries(Array.from({ length: 40 }, (_, k) => [`b${k}`, [1, 2, 3, 4, 5]])), 6)); expect(prints(xs)).toHaveLength(41); expect(has(xs, 'PinPicture')).toHaveLength(32);
  });
});

const page = (f: string) => require('fs').readFileSync(require('path').join(__dirname, f), 'utf8') as string;
test('an opened pin keeps its two buttons under the part that scrolls', () => {
  const s = page('../PinSheet.tsx'), end = s.lastIndexOf('</ScrollView>');
  expect(end).toBeGreaterThan(0);
  for (const b of [": 'Take me there'}", 'Change boards`']) { expect(s.split(b)).toHaveLength(2); expect(s.indexOf(b)).toBeGreaterThan(end); }
});

test('the point of the plain pin is the bottom of its box, where a map holds it', () => {
  const s = page('../discover/parts.tsx'), [, top, high] = s.match(/viewBox="0 (-?[\d.]+) 24 (\d+)"><Path d="M12 1.6C/)!, [, from, down] = s.match(/4\.8 4\.6 ([\d.]+)c0 5\.3 7\.4 ([\d.]+) 7\.4 \2/)!, [, edge] = s.match(/strokeWidth=\{([\d.]+)\} strokeLinejoin="round" \/><Circle cx=\{12\}/)!;
  expect(Number(from) + Number(down) + Number(edge) / 2 - Number(top)).toBeCloseTo(Number(high), 5);
});
