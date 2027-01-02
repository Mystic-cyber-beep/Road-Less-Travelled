/**
 * The night map: OpenFreeMap's own Liberty style (the day map), layer for layer, in night colours.
 *
 *   node tools/night-map/build.js      writes src/data/nightMap.json, src/data/dayMap.json and src/data/spareMap.json
 *
 * The day map is the same style in its own colours. Both leave out bus stops and small shops (QUIET), so the streets
 * and the places the app itself knows about are what you see. And no map in the app has road numbers on it (NUMBERS: the A7 and B27
 * signs): the roads somebody has driven are what it shows. The spare map, for when the day map can't be opened, is OpenFreeMap's plainer
 * Positron style, kept the same way and with the same left out.
 *
 * liberty.json is an unchanged copy of
 * https://github.com/hyperknot/openfreemap-styles/blob/main/styles/liberty/style.json (30 Dec 2026), and positron.json of
 * https://tiles.openfreemap.org/styles/positron (2 Jan 2027).
 * The style's code is BSD 3-Clause and its design CC BY 4.0 (OpenMapTiles, OSM Liberty); the map's credit
 * line comes with the tiles, as on the day map.
 *
 * Built ahead of time, so the phone never fetches or rebuilds it. The tiles, lettering and icons are the
 * day map's own addresses, which is what an offline area saves: an area downloaded before this existed
 * works at night too.
 */
const fs = require('fs'), path = require('path');

const HOST = 'tiles.openfreemap.org';
const QUIET = ['poi_transit', 'poi_r20', 'poi_r7'];
const NUMBERS = ['highway-shield-non-us', 'highway-shield-us-interstate', 'road_shield_us'];
const kept = (l) => !QUIET.includes(l.id) && !NUMBERS.includes(l.id);
const hosted = (style) => JSON.parse(JSON.stringify(style).replaceAll('__TILEJSON_DOMAIN__', HOST));
const day = (liberty) => hosted({ ...liberty, layers: liberty.layers.filter(kept) });
/** Slate rather than black. Main roads are pale sand, not orange or green, so your own roads, green for
 * unexplored and Wander's amber all stay the only strong colours. */
const NIGHT = {
  land: '#2F3B46', town: '#35424E', wood: '#2A4A3C', grass: '#304E40', park: '#2E5242', parkLine: '#4F7E67', pitch: '#38584A',
  sand: '#4B4A3E', ice: '#4A5964', special: '#3A4350', water: '#1C4C74', river: '#3B7CAB', aeroway: '#46525E',
  casing: '#1C252D', motorway: '#EBD9AE', trunk: '#D3C7A3', secondary: '#AFB1A4', minor: '#97A5B2', service: '#74818D', path: '#93A08F', rail: '#7F8894',
  building: '#46535F', buildingLine: '#5F6D7A', building3d: '#414D58', border: '#9AA5B0', borderSoft: '#74808B',
  place: '#FFFFFF', placeSoft: '#D9E0E6', street: '#E8EDF1', poi: '#C6D3C4', transit: '#A9CDEB', waterText: '#A9D4F5', halo: '#1A232B',
};

const road = (id) => (/motorway/.test(id) ? NIGHT.motorway : /trunk_primary|_link/.test(id) ? NIGHT.trunk : /secondary/.test(id) ? NIGHT.secondary
  : /service_track/.test(id) ? NIGHT.service : /path/.test(id) ? NIGHT.path : NIGHT.minor);
const FILL = {
  park: NIGHT.park, landuse_residential: NIGHT.town, landcover_wood: NIGHT.wood, landcover_grass: NIGHT.grass, landcover_ice: NIGHT.ice,
  landcover_wetland: '#2C5054', landuse_pitch: NIGHT.pitch, landuse_track: NIGHT.pitch, landuse_cemetery: '#35503F', landuse_hospital: '#4A3E4A', landuse_school: NIGHT.special,
  water: NIGHT.water, landcover_sand: NIGHT.sand, aeroway_fill: NIGHT.aeroway, road_area_pattern: '#3D4853', building: NIGHT.building,
};
const label = (id) => (/water/.test(id) ? NIGHT.waterText : id === 'poi_transit' ? NIGHT.transit : /^poi|airport/.test(id) ? NIGHT.poi
  : /highway-name/.test(id) ? NIGHT.street : /other|state/.test(id) ? NIGHT.placeSoft : NIGHT.place);

function paintOf(l) {
  const p = { ...l.paint };
  if (l.type === 'background') return { 'background-color': NIGHT.land };
  if (l.type === 'fill') {
    if (!FILL[l.id]) throw new Error(`No night colour for ${l.id}`);
    delete p['fill-pattern']; // the day map's pale hatching
    p['fill-color'] = FILL[l.id];
    p['fill-opacity'] = l.id === 'landuse_residential' ? 0.7 : 1;
    delete p['fill-outline-color'];
    if (l.id === 'park') p['fill-outline-color'] = NIGHT.parkLine;
    if (l.id === 'building') p['fill-outline-color'] = NIGHT.buildingLine;
    return p;
  }
  if (l.type === 'fill-extrusion') return { ...p, 'fill-extrusion-color': NIGHT.building3d, 'fill-extrusion-opacity': 0.8 };
  if (l.type === 'line') {
    const id = l.id;
    p['line-color'] = /_casing/.test(id) ? NIGHT.casing : /rail/.test(id) ? NIGHT.rail : /^(road|bridge|tunnel)_/.test(id) ? road(id)
      : /^waterway/.test(id) ? NIGHT.river : id === 'park_outline' ? NIGHT.parkLine : /^aeroway/.test(id) ? '#66727F' : id === 'boundary_3' ? NIGHT.borderSoft : /^boundary/.test(id) ? NIGHT.border : null;
    if (!p['line-color']) throw new Error(`No night colour for ${id}`);
    if (/^tunnel_/.test(id) && !/_casing|rail/.test(id)) p['line-opacity'] = 0.55; // under the ground, so quieter
    return p;
  }
  // arrows keep their own pictures
  if (/one_way/.test(l.id)) return l.paint;
  return { ...p, 'text-color': label(l.id), 'text-halo-color': NIGHT.halo, 'text-halo-width': 1.6, 'text-halo-blur': 0.3 };
}

function night(day) {
  const { ne2_shaded: _pale, ...sources } = day.sources; // the shaded world picture is a pale photo: no night version
  const style = {
    version: day.version, name: 'Road Less Travelled night, from OpenFreeMap Liberty (BSD 3-Clause, design CC BY 4.0)', sources, sprite: day.sprite, glyphs: day.glyphs,
    layers: day.layers.filter((l) => l.source !== 'ne2_shaded' && kept(l)).map((l) => {
      const paint = paintOf(l), layout = { ...l.layout };
      // the little black town dot: black on night land says nothing, and the name is enough
      if (/^label_(village|town|city)/.test(l.id)) for (const k of Object.keys(layout)) if (/^icon-/.test(k)) delete layout[k];
      const { paint: _p, layout: _l, ...rest } = l;
      return { ...rest, ...(Object.keys(layout).length ? { layout } : {}), ...(paint ? { paint } : {}) };
    }),
  };
  return hosted(style);
}

module.exports = { night, day, NIGHT, HOST, QUIET, NUMBERS };
if (require.main === module) {
  const read = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, `${name}.json`), 'utf8')), liberty = read('liberty');
  for (const [name, style] of [['nightMap', night(liberty)], ['dayMap', day(liberty)], ['spareMap', day(read('positron'))]]) {
    const out = path.join(__dirname, `../../src/data/${name}.json`);
    fs.writeFileSync(out, JSON.stringify(style) + '\n');
    console.log(out, fs.statSync(out).size);
  }
}
