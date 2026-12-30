jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock('../../services/liveUi', () => ({ useLiveStrip: () => false }));
import { TAB_BAR, tabBarTop, tabSizes } from '../../components/tabBar';

describe('the floating bar', () => {
  const r = TAB_BAR.radius;
  /** how far in the bar's round end has come at this height */
  const edge = (y: number) => { const d = Math.max(0, r - Math.min(y, TAB_BAR.height - y)); return r - Math.sqrt(r * r - d * d); };
  test.each([320, 344, 360, 375, 393, 412, 430, 600])('at %i wide the first and last chosen shapes are wholly inside its round ends', (width) => {
    const { pad, cell, chosen } = tabSizes(width), left = pad + (cell - chosen.width) / 2, c = chosen.height / 2;
    for (let a = 90; a <= 270; a += 5) { // all round the shape's outer end, which is a half-circle too
      const x = left + c + c * Math.cos((a * Math.PI) / 180), y = chosen.top + c - c * Math.sin((a * Math.PI) / 180);
      expect(x - edge(y)).toBeGreaterThan(2);
    }
    expect(cell).toBeGreaterThanOrEqual(47);
    expect(pad * 2 + cell * 6).toBeCloseTo(width - TAB_BAR.side * 2);
  });
  test('it floats clear of the phone’s own buttons', () => expect(tabBarTop(48)).toBe(48 + TAB_BAR.gap + TAB_BAR.height));
});
