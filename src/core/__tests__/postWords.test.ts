/** What somebody writes with a post: theirs just as they wrote it, never needed, never ours said as theirs, and never cut in the middle of an emoji. */
import * as fs from 'fs';
import * as path from 'path';
import * as C from '../communityPosts';
import { findPin, newPin, samePinPlace } from '../pins';
import { captionFor, clusters, hasPosition, isSecret, keptLine, saysWhere, secretPlace, shortWords, tidyWords, wordsOf } from '../postWords';

const beach: C.PostPlace = { id: 'curated:second-valley', name: 'Second Valley', kind: 'beach', lonlat: [138.22, -35.51], verified: true };
const town: C.PostPlace = { id: 'osm:node1', name: 'Yankalilla', kind: 'area', lonlat: [138.35, -35.46], verified: false };
const draft = (words: string, place = beach, card?: any): C.PostDraft => ({ place, card, caption: captionFor(words, { place, card }), photo: 'file:///a.jpg', consentPublic: true, consentRoute: false });
const post = (words: string, place = beach, card?: any) => C.submitPost(C.setProfile(C.EMPTY_COMMUNITY, 'explorer-a', 'Maya'), 'explorer-a', draft(words, place, card)).post;
/** a phone 390 wide, with ordinary and with large text */
const LINE = 358 / 16.5, BIG = LINE / 1.5;

test('no words: it can still be posted, and nothing is shown as theirs', () => {
  for (const w of ['', '   ', '\n\n']) { const p = post(w); expect(p.caption).toBe('Out at Second Valley.'); expect(wordsOf(p)).toBe(''); }
  const card = { figure: '16 km', tail: 'I’d never driven before', line: '', way: [], fresh: [], at: beach.lonlat };
  expect(post('', beach, card).caption).toBe('16 km I’d never driven before.'); expect(wordsOf(post('', beach, card))).toBe('');
  expect(shortWords('', LINE)).toEqual({ text: '', more: false });
});
test('a word or two is theirs, with nothing of ours after it', () => {
  for (const w of ['Wow', 'Heaven!', '🌊🌊🌊🌊🌊', '👨‍👩‍👧‍👦 ❤️']) { const p = post(w); expect([...p.caption].length).toBeGreaterThanOrEqual(10); expect(wordsOf(p)).toBe(w); }
  expect(wordsOf(post('iPhone photo, no filter'))).toBe('iPhone photo, no filter'); // not made to start with a capital
  expect(wordsOf({ caption: 'Test post: one tiny jetty.', place: beach })).toBe('One tiny jetty.');
});
test('line breaks are kept, a wall of empty lines isn’t, and hidden marks that turn writing round are gone', () => {
  expect(wordsOf(post('Go at low tide.\n\n\n\n\nBring shoes.  \r\nPark up top.'))).toBe('Go at low tide.\n\nBring shoes.\nPark up top.');
  expect(tidyWords('safe\u202egnp.exe')).toBe('safegnp.exe');
  expect(shortWords('One\nTwo\nThree\nFour', LINE)).toEqual({ text: 'One\nTwo\nThree\nFour', more: false });
  expect(shortWords('One\nTwo\nThree\nFour\nFive', LINE)).toEqual({ text: 'One\nTwo\nThree…', more: true });
});
test('long words: the start, broken between words, sooner when the text is large; the whole thing is still there', () => {
  const long = 'We only stopped because the kids needed a break, and then nobody wanted to leave. '.repeat(6).trim(), p = post(long);
  expect(wordsOf(p)).toBe(long);
  const a = shortWords(long, LINE), b = shortWords(long, BIG);
  for (const x of [a, b]) { expect(x.more).toBe(true); const head = x.text.slice(0, -1); expect(long.startsWith(head)).toBe(true); expect(long.slice(head.length)).toMatch(/^[\s.,]/); }
  expect(b.text.length).toBeLessThan(a.text.length); expect(a.text.length).toBeGreaterThan(80);
  expect(() => post('x'.repeat(501))).toThrow(/500/);
});
test('emoji are never cut in half, and writing with no spaces still ends', () => {
  const one = '👨‍👩‍👧‍👦', wave = '👋🏽', flag = '🇦🇺', all = [one, wave, flag, 'é', '1️⃣'];
  expect(clusters(all.join(''))).toEqual(all);
  const s = shortWords(all.join('').repeat(60), LINE); expect(s.more).toBe(true); expect(clusters(s.text.slice(0, -1)).every((c) => all.includes(c))).toBe(true);
  const kanji = shortWords('海がとてもきれいでした。'.repeat(20), LINE); expect(kanji.more).toBe(true); expect(kanji.text.length).toBeLessThan(70);
});
test('links, emails and phone numbers can’t be posted, and what is shown can’t be pressed', () => {
  for (const w of ['See https://example.com/x', 'Look at www.example.com', 'mail me a@example.com', 'ring 0400 000 000']) expect(() => post(w)).toThrow(/links/);
  const src = fs.readFileSync(path.join(__dirname, '../../components/PostWords.tsx'), 'utf8'); expect(src).not.toMatch(/Linking|openURL|dataDetector/);
  const long = `https://example.com/${'a'.repeat(300)}`; expect(shortWords(long, LINE)).toMatchObject({ more: true }); // an older one still fits
});

describe('a secret spot', () => {
  const secret = secretPlace(town);
  test('the post is about the town, says so, and passes every rule there already was', () => {
    expect(secret).toMatchObject({ name: 'Yankalilla', kind: 'area', lonlat: town.lonlat }); expect([isSecret(secret), isSecret(town)]).toEqual([true, false]);
    expect(secretPlace(secret)).toBe(secret); expect(secret.id.length).toBeLessThanOrEqual(80);
    const p = post('', secret); expect(p.caption).toBe('Out near Yankalilla.'); expect(wordsOf(p)).toBe(''); expect(C.draftProblems(draft('', secret))).toEqual([]);
  });
  test('the line under it says so and never how far, on the post, in My Pins and on our social pages', () => {
    expect(keptLine('Fleurieu Peninsula, South Australia', 'Yankalilla')).toBe('Fleurieu Peninsula · exact spot kept secret');
    expect(keptLine('Yankalilla, South Australia', 'Yankalilla')).toBe('South Australia · exact spot kept secret'); expect(keptLine('', 'Yankalilla')).toBe('Exact spot kept secret');
    const read = (f: string) => fs.readFileSync(path.join(__dirname, '../..', f), 'utf8');
    expect(read('components/look/RoadFeed.tsx')).toContain('if (s.pin && isSecret(s.pin.place)) return keptLine('); expect(read('components/look/parts.tsx')).toContain("far = near ? '' : goWords(");
    expect(read('components/FeedCard.tsx')).toMatch(/farOf = [^\n]*isSecret\(s\.pin\.place\) \? ''/); for (const f of ['PinSheet', 'PinWall']) expect(read(`components/${f}.tsx`)).toMatch(/far = secret \? KEPT/);
    expect(read('app/social-admin.tsx')).toContain('map={isSecret(p.place) ? null'); // no pin on the town in the picture we'd put up
  });
  test('pinned, it is its own pin: not the town, and not another secret spot by the same town', () => {
    const src = (postId: string) => ({ kind: 'post' as const, postId, place: secret as any }), a = newPin(src('p1'), 'a', 1), real = newPin({ kind: 'post', postId: 'p9', place: town as any }, 'c', 1);
    expect(findPin([a, real], src('p1'))).toBe(a); expect(findPin([a, real], src('p2'))).toBeNull(); expect(samePinPlace(a.place, real.place)).toBe(false);
    expect(findPin([a], { kind: 'post', postId: 'p9', place: town as any })).toBeNull();
  });
  test('sharing the spot and keeping it are two equal choices, and sharing is how it starts', () => {
    const src = fs.readFileSync(path.join(__dirname, '../../components/PostcardMaker.tsx'), 'utf8');
    expect(src).toContain('[secret, setSecret] = useState(false)'); expect(src).toContain("'Share the exact spot', false)"); expect(src).toContain("'Keep the spot to myself', true)");
  });
  test('their words are looked at for the name of the spot and for map numbers', () => {
    expect(saysWhere('We love second  valley, go!', ['Second Valley', null], 'Yankalilla')).toBe('Second Valley');
    expect(saysWhere('Past Yankalilla and down', ['Yankalilla'], 'Yankalilla')).toBeNull(); expect(saysWhere('A tiny cove', ['Second Valley'], 'Yankalilla')).toBeNull();
    for (const w of ['-35.51, 138.22', 'at -35.5101 138.2203']) expect(hasPosition(w)).toBe(true);
    for (const w of ['3.5 km, 12.5 minutes', 'Day 1, 2, 3', '$12.50, 3 coffees']) expect(hasPosition(w)).toBe(false);
  });
  test('the page gives the post nothing of the spot: no road, no figures, no map, and only a town to choose', () => {
    const src = fs.readFileSync(path.join(__dirname, '../../components/PostcardMaker.tsx'), 'utf8');
    expect(src).toContain('road && !secret && card ? cardRoad(card)'); expect(src.match(/road && !secret && card\?\.kept/g)).toHaveLength(2);
    expect(src).toContain('wordsFor(secret ? null : card'); expect(src).toContain('whole = secret ? null : mapFor'); expect(src).toContain('setPlace(secret ? secretPlace(p) : p)');
    expect(src).toMatch(/if \(on\) \{[^}]*\}[^}]*setPlace\(null\)/);
    const find = fs.readFileSync(path.join(__dirname, '../../components/PublicPlaceFinder.tsx'), 'utf8'); expect(find).toContain('(!towns || isTown(r))'); expect(find).toContain('!towns && !!p.ours');
  });
});
test('every reason to report is on the page, what somebody wrote first of all', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../components/FeedParts.tsx'), 'utf8'), list = [.../REASONS[^=]*= \[([^\]]*)\]/.exec(src)![1].matchAll(/'(\w+)'/g)].map((m) => m[1]);
  expect(list[0]).toBe('inappropriate'); expect(C.REPORT_REASONS.inappropriate).toMatch(/words/); expect([...list].sort()).toEqual(Object.keys(C.REPORT_REASONS).sort());
});
