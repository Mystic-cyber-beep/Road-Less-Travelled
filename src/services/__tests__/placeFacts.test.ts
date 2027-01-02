/** The facts the spoken guide reads out: every one has its page and the day it was read, and none is too long to listen to. */
import { asPlace, catalogue, catalogueEntryFor } from '../catalogue';
import { closures } from '../closures';
import { curatedDestinations, curatedFor } from '../curation';
import { howWell } from '../../core/guideTalk';
import { knownOfTown, townSaid, towns } from '../placeTalk';

const FIRST_ROUND = '2027-01-02';
const inSA = (p: { lonlat: [number, number] }) => p.lonlat[0] >= 129 && p.lonlat[0] <= 141.01 && p.lonlat[1] >= -38.1 && p.lonlat[1] <= -26;
/** what the guide would say: a curated place's own words first, then the page's */
const facts = () => catalogue().places.filter((p) => inSA(p) && (p.evidence.pick?.at ?? '') >= FIRST_ROUND).map((p) => {
  const c = curatedFor(asPlace(p))?.curation;
  return { p, pick: p.evidence.pick!, why: c?.why ?? p.info.description ?? '', access: c?.access ?? p.info.access ?? '' };
});
const sentences = (s: string) => s.split(/(?<=[.!?])\s+(?=[A-Z0-9$])/);

test('a place with facts always has its source and the day it was read', () => {
  const all = facts();
  expect(all.length).toBeGreaterThanOrEqual(95);
  for (const { p, pick, why, access } of all) {
    const at = `${p.id} ${p.name}`;
    expect([at, pick.page]).toEqual([at, expect.stringMatching(/^https:\/\/(www\.parks\.sa\.gov\.au|southaustralia\.com|www\.botanicgardens\.sa\.gov\.au)\//)]);
    expect([at, pick.at]).toEqual([at, expect.stringMatching(/^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/)]);
    expect([at, pick.existsBy.some((x) => x.includes(`page read ${pick.at}`))]).toEqual([at, true]);
    expect([at, !!why && !!access]).toEqual([at, true]);
  }
});

test('nothing over-long is spoken', () => {
  const long: string[] = [];
  for (const { p, why, access } of facts()) {
    if (why.length > 130) long.push(`${p.name}: ${why}`);
    if (access.length > 760) long.push(`${p.name}: ${access.length} letters altogether`);
    for (const s of sentences(access)) if (s.length > 150) long.push(`${p.name}: ${s}`);
  }
  expect(long).toEqual([]);
});

test('a price always says when it was the price, and nobody’s opinion is made up', () => {
  for (const { p, why, access } of facts()) {
    for (const s of sentences(access)) if (s.includes('$')) expect(`${p.name}: ${s}`).toMatch(/\b(January|February|March|April|May|June|July|August|September|October|November|December) 20\d\d\b/);
    expect(`${p.name}: ${why} ${access}`).not.toMatch(/\b(amazing|stunning|must[- ]see|highly rated|popular with|people love|best (beach|walk|park|lookout|view)s?)\b/i);
  }
});

test('Cleland is there twice: the park, and the wildlife park inside it', () => {
  const park = catalogueEntryFor({ id: 'pick:cleland-national-park' })!, zoo = catalogueEntryFor({ id: 'pick:cleland-wildlife-park' })!;
  expect(park.name).toBe('Cleland National Park'); expect(zoo.name).toBe('Cleland Wildlife Park');
  expect(park.id).not.toBe(zoo.id);
  expect([park.info.fee, zoo.info.fee]).toEqual(['no', 'yes']);
  for (const p of [park, zoo]) { expect(p.lonlat[0]).toBeCloseTo(138.69, 1); expect(p.lonlat[1]).toBeCloseTo(-34.97, 1); }
  expect(closures().some((c) => c.state === 'times' && c.ids?.includes('pick:cleland-national-park'))).toBe(true); // part of it shuts at night on some dates
});

const TOWNS = ['Hahndorf', 'Stirling', 'Port Adelaide', 'Tanunda', 'McLaren Vale', 'Willunga', 'Goolwa', 'Victor Harbor', 'Port Elliot', 'Clare', 'Gawler', 'Mount Barker', 'Robe'];
test('the towns answer well, each with its pages and the day, in sentences that can stand alone', () => {
  expect(towns().map((t) => t.name).sort()).toEqual([...TOWNS].sort());
  for (const t of towns()) {
    expect([t.name, howWell(knownOfTown(t))]).toEqual([t.name, 'well']);
    for (const u of [t.page, ...t.also, ...(t.earlier ?? []).map((e) => e.page)]) expect(u).toMatch(/^https:\/\/(southaustralia\.com|www\.parks\.sa\.gov\.au|www\.ahc\.sa\.gov\.au)\//);
    for (const d of [t.at, ...(t.earlier ?? []).map((e) => e.at)]) expect(d).toMatch(/^20\d\d-\d\d-\d\d$/);
    expect(t.why.length).toBeLessThanOrEqual(130);
    for (const x of sentences(t.access)) {
      expect(x.length).toBeLessThanOrEqual(130);
      expect(x).not.toMatch(/^(It|They|That|This|These|Those|Both|Also|Then|There,|Here)\b(?! (is|are)\b)/); // said by itself, it has to make sense
      if (x.includes('$')) expect(x).toMatch(/\b[A-Z][a-z]+ 20\d\d\b/);
    }
  }
});
test('a town is never a pick, so it takes no walk’s, beach’s or lookout’s place in any list', () => {
  const names = new Set(TOWNS.map((n) => n.toLowerCase()));
  expect(catalogue().places.filter((p) => names.has((p.name ?? '').toLowerCase()) || p.id.startsWith('town:')).map((p) => p.id)).toEqual([]);
  expect(curatedDestinations().filter((p) => names.has(p.title.toLowerCase())).map((p) => p.id)).toEqual([]);
});
test('only the town itself is the town', () => {
  expect(townSaid('Victor Harbour')).toMatchObject({ close: false, town: { name: 'Victor Harbor' } });
  for (const no of ['Port', 'Goolwa Beach', 'Port Willunga', 'Kenneth Stirling', 'Mount Barker Summit', 'Gawler Ranges', 'Clare Valley', 'Robe Obelisk']) expect([no, townSaid(no)?.close ?? null]).not.toEqual([no, false]);
});
test('Fort Glanville says to check first, because its hours can’t be told in full', () => {
  const f = catalogueEntryFor({ id: 'pick:fort-glanville' })!;
  expect(f.info.description).toMatch(/^Check before you go/); expect(f.evidence.pick!.why).toMatch(/^Check before you go/);
});
