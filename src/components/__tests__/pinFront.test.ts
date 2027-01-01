/** What the front of My Pins puts up, and where pressing goes. The page is run as it is; the pieces it is made of are only names here (they are drawn in pinUp.test.ts). */
const mockPush = jest.fn(), mockParams: { id?: string } = {};
let mockPins: any;
const mockNames = (...l: string[]) => Object.fromEntries(l.map((x) => [x, x]));
jest.mock('react-native', () => ({ ...jest.requireActual('../../../test/shims/react-native'), ...mockNames('View', 'ScrollView', 'TextInput', 'Pressable'), Alert: {}, useWindowDimensions: () => ({ width: 411, height: 914, fontScale: 1 }) }));
jest.mock('expo-router', () => ({ router: { push: mockPush }, useFocusEffect() {}, useLocalSearchParams: () => mockParams })); jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Icon' }));
jest.mock('../PinUp', () => ({ ...mockNames('BoardLabels', 'BoardNote', 'BoardPage', 'BoardTop', 'PaperButton', 'SeaBoard', 'SmallBoards', 'BlankPrint'), SIDES: 16, useBoardInk: () => ({ top: '#000' }) }));
jest.mock('../PinButton', () => mockNames('Sheet', 'PinThumb')); jest.mock('../PinSheet', () => mockNames('PinSheet')); jest.mock('../PinsMap', () => mockNames('PinsMap')); jest.mock('../PinWall', () => ({ asWall: (x: any) => x })); jest.mock('../tabBar', () => ({ useTabClearance: () => 0 })); jest.mock('../ui', () => mockNames('BigRow', 'Button', 'T', 'Row')); jest.mock('../EmptyCard', () => mockNames('EmptyCard')); jest.mock('../PinBoard', () => ({ boardWhen: () => '' })); jest.mock('../CloseWithPage', () => ({ useWords() {} }));
jest.mock('../../services/exploreActions', () => ({})); jest.mock('../../services/feedMix', () => ({})); jest.mock('../../services/hereOrLast', () => ({ useHereOrLast: () => null })); jest.mock('../../services/leads', () => ({ useIdeas: () => [] })); jest.mock('../../services/linkImports', () => ({ usePendingImports: () => [] })); jest.mock('../../services/tripStories', () => ({})); jest.mock('../../services/placeActions', () => ({}));
jest.mock('../../services/pins', () => ({ usePins: () => mockPins, sortBoards: (s: any) => s.boards })); jest.mock('../../state/store', () => ({})); jest.mock('../../theme', () => ({ useTheme: () => ({}), radius: {} }));
import * as React from 'react';
import { newPin } from '../../core/pins';
import Front from '../../app/pins/index';
import BoardRoute from '../../app/pins/[id]';

const inside = (React as any).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
const hooks = { useState: (v: any) => [typeof v === 'function' ? v() : v, () => {}], useMemo: (f: any) => f(), useCallback: (f: any) => f, useRef: (v: any) => ({ current: v }), useEffect() {} };
type Seen = Record<string, any>;
function run(page: any, n: number, boards: Record<string, number[]>, onMap = false): Seen {
  hooks.useState = (v: any) => [typeof v === 'function' ? v() : onMap && v === false ? true : v, () => {}];
  mockPins = { ready: true, days: [], boards: Object.keys(boards).map((id) => ({ id, name: id })), pins: Array.from({ length: n }, (_, i) => newPin({ kind: 'place', place: { id: `made-up:${i}`, name: `Example ${i}`, kind: 'lookout', lonlat: [1, 1] } as any }, `p${i}`, i)), entries: Object.entries(boards).flatMap(([boardId, l]) => l.map((i) => ({ boardId, pinId: `p${i}`, addedAt: i }))) };
  const out: Seen = {}, was = inside.H; inside.H = hooks;
  const go = (x: any): void => { if (Array.isArray(x)) return x.forEach(go); if (!x || typeof x !== 'object') return; if (typeof x.type === 'function') return go(x.type(x.props)); if (typeof x.type === 'string') out[x.type] = x.props; go(x.props?.children); };
  try { go(React.createElement(page)); } finally { inside.H = was; }
  return out;
}
const ids = (xs: any[]) => xs.map((x) => x.id);
beforeEach(() => { mockPush.mockClear(); delete mockParams.id; });

test('the boards are the front, and the pins are not mixed together under them', () => {
  const s = run(Front, 4, { a: [0, 1], b: [] }); expect(ids(s.SmallBoards.list)).toEqual(['a', 'b', 'loose']); expect(s.SeaBoard).toBeUndefined();
  expect(s.BoardTop.title).toBe('My Pins'); expect(s.BoardTop.onAdd).toBeDefined(); expect(s.BoardLabels.first.icon).toBe('map-outline'); // as they were
  expect(s.BoardLabels.list).toEqual([]); // their names are on the boards, not along the top as well
});
test('no boards at all: the pins are up as they always were, newest first', () => { const s = run(Front, 3, {}); expect(s.SmallBoards).toBeUndefined(); expect(s.SeaBoard.pins).toHaveLength(3); });
test('no pins: an empty board is still there, and the ideas under it; with no board either, only the ideas', () => {
  const s = run(Front, 0, { a: [] }); expect(ids(s.SmallBoards.list)).toEqual(['a']); expect(s.SeaBoard.loose).toBe(true); expect(s.BoardLabels).toBeUndefined();
  const none = run(Front, 0, {}); expect(none.SmallBoards).toBeUndefined(); expect(none.SeaBoard.loose).toBe(true);
});
test('a board opens on top of the boards, so the phone’s back button comes back to them', () => { const s = run(Front, 2, { a: [0] }); s.SmallBoards.onOpen('a'); expect(mockPush).toHaveBeenCalledWith('/pins/a'); });
test('on the map, where the boards are not seen, their names are along the top, and the way back to them', () => {
  const s = run(Front, 2, { a: [0], b: [1] }, true); expect(s.SmallBoards).toBeUndefined(); expect(s.PinsMap).toBeDefined(); expect(ids(s.BoardLabels.list)).toEqual(['a', 'b']); expect(s.BoardLabels.first.label).toBe('Back to your boards');
  s.BoardLabels.onPress('b'); expect(mockPush).toHaveBeenCalledWith('/pins/b');
});
test('what is on no board opens like one, with all of it there and a way back', () => { mockParams.id = 'loose'; const s = run(BoardRoute, 5, { a: [0, 1] }); expect(ids(s.SeaBoard.pins)).toEqual(['p4', 'p3', 'p2']); expect(s.BoardTop).toMatchObject({ back: true, title: 'Not on a board yet' }); });
