#!/usr/bin/env node
/**
 * Before a person (or review session) looks at a harvest's contact sheets, rule out the
 * candidates whose own records already show they are of somewhere else, so a look is spent
 * only on plausible photos. Nothing is accepted here: this only says "out, because …" or "look".
 *
 *   node tools/harvest/screen.mjs <candidates.json> [out.json]
 *
 * Out:
 * - a geotag more than 3 km from the place (10 km for lakes, islands, passes, gorges, drives);
 * - found by name only, with no geotag, and the caption or file name names another country,
 *   state or city than the place's own (Adelaide's St Kilda offered Melbourne's St Kilda);
 * - a licence that isn't one the app may show, a picture under 800 px wide, a map or diagram.
 * Places Wikidata or OpenStreetMap couldn't confirm are flagged too (they need a person).
 */
import fs from 'node:fs';

export const FAR_KM = (kinds = []) => (kinds.some((k) => ['lake', 'island', 'pass', 'gorge', 'scenic', 'drive'].includes(k)) ? 10 : 3);
const LICENCE = /^(CC0|PDM|Public domain|CC BY( |-SA )?\d|CC BY-SA \d)/i;
const NOT_A_PHOTO = /\b(map|karte|carte|mapa|diagram|logo|plan|chart|coat of arms|flag of|sign(board)?|stamp|postcard|drawing|painting|engraving|scan)\b/i;
/** names that give a photo away as somewhere else; a place's own area words are allowed */
const ELSEWHERE = ['Melbourne', 'Sydney', 'Victoria', 'New South Wales', 'Queensland', 'Tasmania', 'Western Australia', 'Perth', 'Brisbane', 'Hobart', 'Darwin', 'Canberra',
  'South Australia', 'Adelaide', 'New Zealand', 'England', 'Scotland', 'Wales', 'Ireland', 'London', 'California', 'Florida', 'Canada', 'United States', 'USA', 'Germany', 'France',
  'Italy', 'Croatia', 'Norway', 'Indonesia', 'Bali', 'Java', 'Lombok', 'Thailand', 'Japan', 'Spain', 'Portugal', 'Greece', 'Switzerland', 'Austria'];
const OWN = {
  AU: ['Australia'], NZ: ['New Zealand', 'Aotearoa'], ID: ['Indonesia', 'Bali'], IT: ['Italy', 'Italia'], HR: ['Croatia', 'Hrvatska'], NO: ['Norway', 'Norge'],
};
const STATE_OF = (region = '') =>
  region.startsWith('vic-') ? ['Victoria', 'Melbourne'] : region.startsWith('nsw-') ? ['New South Wales', 'Sydney'] : region.startsWith('qld-') ? ['Queensland', 'Brisbane']
    : region.startsWith('tas-') ? ['Tasmania', 'Hobart'] : region.startsWith('wa-') ? ['Western Australia', 'Perth'] : region.startsWith('nz-') ? ['New Zealand']
      : region === 'bali' ? ['Bali', 'Indonesia'] : region.startsWith('it-') ? ['Italy'] : region.startsWith('hr-') ? ['Croatia'] : region.startsWith('no-') ? ['Norway']
        : ['South Australia', 'Adelaide'];

export function screen(entry) {
  const p = entry.place, own = new Set([...STATE_OF(p.region), ...(OWN[p.country] ?? []), ...(p.areaName ? [p.areaName] : [])].map((s) => s.toLowerCase()));
  const far = FAR_KM(p.kinds) * 1000;
  const verdicts = (entry.candidates ?? []).map((c) => {
    const text = `${c.file} ${c.caption ?? ''}`;
    if (!LICENCE.test(c.licence ?? '')) return { n: c.n, out: `licence ${c.licence}` };
    if ((c.width ?? 0) < 800) return { n: c.n, out: 'too small' };
    if (NOT_A_PHOTO.test(text)) return { n: c.n, out: 'a map, sign or artwork, not a photo of the place' };
    if (c.distM != null && c.distM > far) return { n: c.n, out: `taken ${(c.distM / 1000).toFixed(c.distM > 99_000 ? 0 : 1)} km away` };
    if (c.distM == null && c.how !== 'item') {
      const other = ELSEWHERE.find((w) => !own.has(w.toLowerCase()) && new RegExp(`\\b${w}\\b`, 'i').test(text) && !p.name.toLowerCase().includes(w.toLowerCase()));
      if (other) return { n: c.n, out: `named for ${other}, not ${p.areaName ?? p.region}` };
    }
    return { n: c.n, look: c.distM != null ? `geotag ${c.distM} m away` : c.how === 'item' ? 'the place’s own Wikidata image' : `found by ${c.how}, no geotag` };
  });
  return { id: p.id, name: p.name, region: p.region, exists: entry.check?.exists !== false, verdicts };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const [inFile, outFile] = process.argv.slice(2);
  if (!inFile) { console.error('usage: screen.mjs <candidates.json> [out.json]'); process.exit(2); }
  const all = Object.values(JSON.parse(fs.readFileSync(inFile, 'utf8'))).map(screen);
  const n = { places: all.length, unconfirmed: all.filter((s) => !s.exists).length, candidates: 0, out: 0, look: 0, placesToLook: 0 };
  for (const s of all) { n.candidates += s.verdicts.length; n.out += s.verdicts.filter((v) => v.out).length; n.look += s.verdicts.filter((v) => v.look).length; if (s.exists && s.verdicts.some((v) => v.look)) n.placesToLook++; }
  if (outFile) fs.writeFileSync(outFile, JSON.stringify(all, null, 1));
  console.log(JSON.stringify(n));
}
