/** What is said about a place: only sentences somebody wrote down when they read its page, in an order worth hearing. */
import { Known, aboutIt, aboutTopic, howWell } from '../guideTalk';
const picks = require('../../data/worldPicks.json').places as any[];
const of = (id: string): Known => { const p = picks.find((x) => x.id === id); return { name: p.name, why: p.info.description, access: p.info.access, read: '30 December 2026' }; };
const MORIALTA = of('pick:morialta-cp');

test('Morialta, as it will be heard', () => {
  const a = aboutIt(MORIALTA)!;
  expect(a.first).toBe('Morialta Conservation Park. A gorge with waterfalls at the edge of the suburbs, with a big nature playspace at the front gate. Some trails are closed: read the park page first.');
  expect(a.more[0]).toMatch(/^From the Stradbroke Road car park the path to the falls trailhead is 2 kilometres return.*First Falls.*(The Mukanthi Playspace has barbecues, accessible toilets and accessible parking\.)?.*Some trails are closed: read the park page first\.$/);
  expect(a.more.join(' ')).toMatch(/When we read its page on 30 December 2026, it said: Car park gates are open 6:30 am to 7 pm.*Catastrophic fire danger.*Check its page before you go\.$/);
});
test('one thing asked about it, or that we don’t know', () => {
  expect(aboutTopic(MORIALTA, 'dogs')).toBe('Dogs only on a lead in the recreation zone.'); expect(aboutTopic(MORIALTA, 'toilets')).toMatch(/Mukanthi/); expect(aboutTopic(MORIALTA, 'cost')).toBe('It’s free.');
  expect(aboutTopic(MORIALTA, 'hours')).toMatch(/^When we read its page on 30 December 2026.*gates are open.*Check its page/); expect(aboutTopic(MORIALTA, 'closed')).toMatch(/Some trails are closed/);
  expect(aboutTopic({ name: 'Nowhere Falls' }, 'dogs')).toBe('I don’t have anything about dogs at Nowhere Falls. Check its page before you go.');
});
test('something closed is said first; a name with nothing known is never dressed up', () => {
  expect(aboutIt({ ...MORIALTA, closed: 'Partly closed. The falls track is shut.' })!.first).toMatch(/Partly closed\. The falls track is shut\. Some trails are closed: read the park page first\.$/);
  expect(aboutIt({ name: 'X', why: 'national park in Australia' })).toBeNull(); expect(aboutIt({ name: 'X' })).toBeNull();
  expect([howWell(MORIALTA), howWell({ name: 'X', why: 'A long beach.' }), howWell({ name: 'X' })]).toEqual(['well', 'some', 'hardly']);
});
test('short enough to take in at the wheel, with a warning never lost', () => {
  const RAIN = 'Heavy rain has left some tracks slippery. Follow any closed signs.';
  const a = aboutIt({ ...MORIALTA, care: [RAIN] })!; expect(a.first).toMatch(/Heavy rain has left some tracks slippery\. Some trails are closed: read the park page first\.$/); expect(a.more[0]).toBe('Follow any closed signs.');
  expect(aboutIt({ name: 'X', closed: 'Closed today.' })!.first).toBe('X. Closed today.');
  for (const p of picks) {
    const k: Known = { name: p.name, why: p.info.description, access: p.info.access, read: '1 January 2027', care: [RAIN] }, b = aboutIt(k)!, [why, w] = [aboutIt({ ...k, care: [], access: null })?.first ?? `${p.name}.`, b.first];
    expect([p.name, w.includes('Heavy rain has left some tracks slippery.'), w.startsWith(why) || why === `${p.name}.`]).toEqual([p.name, true, true]);
  }
});
test('every word of it comes from what is kept: nothing is added but the day it was read', () => {
  for (const p of picks.slice(0, 500)) {
    const a = aboutIt({ name: p.name, why: p.info.description, access: p.info.access, read: '1 January 2027' }); if (!a) continue;
    const kept = `${p.name}. ${p.info.description} ${p.info.access ?? ''}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
    for (const s of [a.first, ...a.more].join(' ').split(/(?<=[.!?])\s+/)) for (const w of s.replace(/When we read its page on 1 January 2027, it said:|Check its page before you go\.|It’s free\.|No dogs there\./g, '').toLowerCase().replace(/\b(kilometres?|metres|minutes|hours?|four wheel drive|an)\b/g, ' ').match(/[a-z]{4,}/g) ?? []) expect([p.name, w, kept.includes(w)]).toEqual([p.name, w, true]);
  }
});
