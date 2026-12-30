import { PURPOSE_COLOR_CHOICES } from '../purpose';
import { PALETTES, ROAD_COLORS } from '../../theme';
import { FIRST_NAME, FIRST_PLACE, FIRST_ROAD, LOOKS, TILES, lookFor, contrast, grounds, posterStyle, UNPICKED, roadColor, roadEdge, roadExpression } from '../posterMap';
import { DEFAULT_ME } from '../../state/store';
import { asChoice, posterFor } from '../../services/posterMap';

const styleOf = (id: any) => JSON.parse(posterStyle(id)) as { sources: any; glyphs: string; layers: any[] };

describe('the poster maps', () => {
  it('are three, and match the app: bold colours have their own, the rest get Gulf by day and After dark at night', () => {
    expect(LOOKS.map((l) => l.id)).toEqual(['gulf', 'red', 'dark']);
    for (const dark of [false, true]) expect(['earth', 'gulf', 'afterdark'].map((c) => lookFor(null, 'auto', c, dark))).toEqual(['red', 'gulf', 'dark']);
    for (const c of PALETTES.map((p) => p.id).filter((x) => !['earth', 'gulf', 'afterdark'].includes(x))) expect([lookFor(null, 'auto', c, false), lookFor(null, 'auto', c, true)]).toEqual(['gulf', 'dark']);
  });

  it('never overrule a choice: a look, the everyday map, or a Day or Night map picked before there were posters', () => {
    for (const c of ['forest', 'earth', 'afterdark']) for (const dark of [false, true]) {
      expect(lookFor('gulf', 'night', c, dark)).toBe('gulf');
      expect(lookFor('plain', 'auto', c, dark)).toBeNull();
      expect([lookFor(null, 'day', c, dark), lookFor(null, 'night', c, dark)]).toEqual([null, null]);
      expect(lookFor('auto', 'day', c, dark)).toBe(lookFor(null, 'auto', c, dark)); // picked since: that wins
    }
    expect([asChoice(null), asChoice('nonsense'), asChoice('gulf'), asChoice('plain'), asChoice('auto')]).toEqual([null, null, 'gulf', 'plain', 'auto']);
  });

  for (const l of LOOKS) describe(l.name, () => {
    it('has names that can be read on every ground, at 4.5 to 1 or better', () => {
      for (const g of [...grounds(l), l.halo]) expect({ g, ok: contrast(l.text, g) >= 4.5 }).toEqual({ g, ok: true });
      expect(contrast(l.waterText, l.sea)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(l.skyText, l.sky[0])).toBeGreaterThanOrEqual(4.5);
      const s = styleOf(l.id);
      for (const x of s.layers.filter((y) => y.type === 'symbol')) expect(contrast(x.paint['text-color'], x.paint['text-halo-color'])).toBeGreaterThanOrEqual(4.5);
    });

    it('shows driven roads clearly: the colour itself or the edge around it stands out from the ground', () => {
      for (const c of [...ROAD_COLORS, ...PURPOSE_COLOR_CHOICES]) for (const g of grounds(l)) {
        const seen = roadColor(l, c);
        expect({ c, g, ok: Math.max(contrast(seen, g), contrast(l.edge, g)) >= 3 }).toEqual({ c, g, ok: true });
        expect(Math.max(contrast(seen, l.edge), contrast(seen, g))).toBeGreaterThanOrEqual(1.5);
      }
    });

    it('shows every way of travelling in the replay, and tells them apart from the ground', () => {
      for (const c of Object.values(l.travel)) for (const g of grounds(l)) expect({ c, g, ok: contrast(c, g) >= 3 }).toEqual({ c, g, ok: true });
      expect(new Set(Object.values(l.travel)).size).toBe(5);
    });

    it('uses only the free map the app already uses, and is light to draw', () => {
      const s = styleOf(l.id), text = posterStyle(l.id);
      expect(Object.values(s.sources)).toEqual([{ type: 'vector', url: TILES }]); // its credit comes with the tiles
      expect([...text.matchAll(/https?:\/\/([^/"]+)/g)].every((m) => m[1] === 'tiles.openfreemap.org')).toBe(true);
      expect(new Set(s.layers.flatMap((x) => x.layout?.['text-font'] ?? []))).toEqual(new Set(['Noto Sans Regular', 'Noto Sans Bold', 'Noto Sans Italic']));
      expect(s.layers.length).toBeLessThan(45);
      expect(new Set(s.layers.map((x) => x.id)).size).toBe(s.layers.length);
      expect(posterStyle(l.id)).toBe(text);
    });

    it('keeps names above the roads, with a place for the app to draw under them', () => {
      const ids = styleOf(l.id).layers.map((x) => x.id), types = styleOf(l.id).layers.map((x) => x.type);
      expect(ids.indexOf(FIRST_NAME)).toBe(types.indexOf('symbol'));
      expect(types.slice(types.indexOf('symbol')).every((t) => t === 'symbol')).toBe(true);
      expect(ids.indexOf(FIRST_ROAD)).toBeLessThan(ids.indexOf(FIRST_NAME));
      expect(ids.indexOf(FIRST_PLACE)).toBeGreaterThan(ids.indexOf('poster-road-number'));
    });
  });

  it('draws the colour somebody picked, and the look’s own while nobody has', () => {
    const picked = ROAD_COLORS.filter((c) => c !== UNPICKED);
    expect(DEFAULT_ME.color).toBe(UNPICKED);
    for (const l of LOOKS) {
      expect(roadColor(l, UNPICKED)).toBe(l.travel.driving);
      expect(roadExpression(l, ROAD_COLORS).slice(0, 4)).toEqual(['match', ['get', 'color'], UNPICKED, l.travel.driving]);
      if (l.id !== 'dark') for (const c of picked) expect(roadColor(l, c)).toBe(c);
    }
    expect(roadEdge(LOOKS[0])).toEqual(['match', ['get', 'color'], UNPICKED, '#FFFFFF', LOOKS[0].edge]); // Gulf: red with a white edge
  });
  it('a town steps aside for whoever stands on it', () => {
    for (const x of styleOf('gulf').layers.filter((y: any) => y['source-layer'] === 'place')) expect(x.layout['text-variable-anchor'][0]).toBe('center');
    expect(posterFor('dark')).toBe(posterFor('dark'));
  });
});
