import { FIGURE_CAP, figureRows, figureWidth } from '../figures';

const row = (...v: string[]) => v.map((value, i) => ({ value, label: ['walks', 'walked', 'steps counted'][i % 3] }));
const ROWS = [row('2', '4.4 km', '3,840'), row('215 km', '22', '3 h 41 min'), row('12', '1,234.5 km', '12,345,678'), row('1,234.5 km', '1,234.5 km', '123 h 59 min'), row('1,234 h 59 min', '1,234.5 mi', '—'), row('23', '0.0 km')];
const PHONES = [320, 360, 390, 411, 430], SCALES = [1, 1.15, 1.3, 1.6, 2];

test('no figure is ever wider than its place, whatever the phone and its text size, and none is left out', () => {
  for (const phone of PHONES) for (const scale of SCALES) for (const items of ROWS) {
    const width = phone - 64, rows = figureRows(items, width, 12, scale);
    expect(rows.flat().map((x) => x.i)).toEqual(items.map((_, i) => i));
    for (const r of rows) for (const x of r) {
      expect(figureWidth(items[x.i].value) * x.size * Math.min(scale, FIGURE_CAP)).toBeLessThanOrEqual((width - 12 * (r.length - 1)) / r.length);
      expect(x.size).toBeGreaterThanOrEqual(20);
    }
  }
});
test('everyday figures stay three to a line; long ones take a line of their own', () => {
  for (const phone of [360, 390, 411]) expect(figureRows(ROWS[0], phone - 64, 12, 1)).toHaveLength(1);
  expect(figureRows(ROWS[0], 320 - 64, 12, 1)).toHaveLength(1);
  expect(figureRows(ROWS[2], 320 - 64, 12, 2).length).toBeGreaterThan(1);
});
test('no page draws its own row of figures that could be cut', () => {
  const fs = require('fs'), path = require('path'), at = path.join(__dirname, '../..');
  for (const f of ['app/stats.tsx', 'app/insights.tsx', 'app/memories.tsx', 'app/journey/[id].tsx']) expect(fs.readFileSync(path.join(at, f), 'utf8')).not.toMatch(/<BigStat\b|variant="serifNum"/);
});
test('the widths are those of the font in the app', () => {
  // read straight from the font: cmap (format 4) and hmtx
  const b: Buffer = require('fs').readFileSync(require('path').join(__dirname, '../../../assets/fonts/Overpass_900Black.ttf'));
  const tables: Record<string, number> = {}; for (let i = 0; i < b.readUInt16BE(4); i++) tables[b.toString('latin1', 12 + i * 16, 16 + i * 16)] = b.readUInt32BE(20 + i * 16);
  const em = b.readUInt16BE(tables.head + 18), n = b.readUInt16BE(tables.hhea + 34), c = tables.cmap;
  let s = 0; for (let i = 0; i < b.readUInt16BE(c + 2); i++) { const o = c + b.readUInt32BE(c + 8 + i * 8); if (b.readUInt16BE(o) === 4) s = o; }
  const segs = b.readUInt16BE(s + 6) / 2, glyph = (ch: number) => {
    for (let i = 0; i < segs; i++) if (b.readUInt16BE(s + 14 + i * 2) >= ch) {
      const start = b.readUInt16BE(s + 16 + segs * 2 + i * 2), delta = b.readUInt16BE(s + 16 + segs * 4 + i * 2), ro = s + 16 + segs * 6 + i * 2, r = b.readUInt16BE(ro);
      return start > ch ? 0 : r ? (b.readUInt16BE(ro + r + (ch - start) * 2) + delta) & 0xffff : (ch + delta) & 0xffff;
    }
    return 0;
  };
  for (const ch of '0123456789., kmhinClosed%—–') expect([ch, figureWidth(ch) >= b.readUInt16BE(tables.hmtx + Math.min(glyph(ch.charCodeAt(0)), n - 1) * 4) / em - 0.001]).toEqual([ch, true]);
});
