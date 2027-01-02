import { PhoneVoice, pickVoices } from '../voices';
const v = (identifier: string, name: string, language: string, quality = 'Default', more = {}): PhoneVoice => ({ identifier, name, language, quality, ...more });
const ios = (kind: string, lang: string, name: string, q?: string) => v(`com.apple.voice.${kind}.${lang}.${name.split(' ')[0]}`, name, lang, q);
const droid = (id: string, lang = id.slice(0, 5).replace(/-(\w+)$/, (x) => x.toUpperCase())) => v(id, id, lang, 'Enhanced');

test('an iPhone: real names, Australian first, the best of each one only, and none of the joke or robot ones', () => {
  const list = [ios('compact', 'en-US', 'Samantha'), ios('compact', 'fr-FR', 'Thomas'), ios('compact', 'en-GB', 'Daniel'), ios('compact', 'en-AU', 'Karen'), ios('enhanced', 'en-AU', 'Karen (Enhanced)', 'Enhanced'), ios('premium', 'en-AU', 'Lee (Premium)'), ios('compact', 'en-IE', 'Moira'),
    v('com.apple.speech.synthesis.voice.Bubbles', 'Bubbles', 'en-US'), v('com.apple.speech.synthesis.voice.Fred', 'Fred', 'en-US'), v('com.apple.eloquence.en-GB.Grandma', 'Grandma', 'en-GB'), v('com.apple.ttsbundle.Karen-compact', 'Karen', 'en-AU'), v('com.apple.ttsbundle.siri_Gordon_en-AU_compact', 'Gordon', 'en-AU')];
  expect(pickVoices(list).map((x) => [x.title, x.sub])).toEqual([['Lee', 'Australian'], ['Karen', 'Australian'], ['Daniel', 'British'], ['Samantha', 'American'], ['Moira', 'Irish']]);
  expect(pickVoices(list)[1].id).toBe('com.apple.voice.enhanced.en-AU.Karen');
});
test('Android: plain names instead of codes, and only voices that speak without reception', () => {
  const list = ['en-us-x-tpf-local', 'en-au-x-aub-local', 'en-au-x-aub-network', 'en-au-x-aua-local', 'en-AU-language', 'en-gb-x-gba-local', 'en-gb-x-gbb-network', 'de-de-x-deb-local'].map((x) => droid(x));
  expect(pickVoices(list).map((x) => [x.id, x.title, x.sub])).toEqual([['en-au-x-aua-local', 'Australian 1', undefined], ['en-au-x-aub-local', 'Australian 2', undefined], ['en-gb-x-gba-local', 'British', undefined], ['en-us-x-tpf-local', 'American', undefined]]);
});
test('a handful, however many there are, and the one chosen is always among them', () => {
  const list = ['au', 'gb', 'us', 'in', 'ng', 'za', 'ca', 'nz'].flatMap((c) => 'abcdefgh'.split('').map((x) => droid(`en-${c}-x-${x}-local`))), few = pickVoices(list);
  expect(few.length).toBeLessThanOrEqual(10); expect(few.slice(0, 3).every((x) => x.title.startsWith('Australian'))).toBe(true); expect(new Set(few.map((x) => x.title)).size).toBe(few.length);
  const mine = pickVoices(list, 'en-us-x-h-local').find((x) => x.id === 'en-us-x-h-local'); expect(mine?.title).toBe('American 8');
  expect(few.find((x) => x.id === 'en-us-x-a-local')?.title).toBe('American 1'); // a name doesn't change with what is chosen
});
test('woman or man only where the phone says so, and a web voice from a server is left out', () => {
  const list = [v('a', 'Google UK English Female', 'en-GB'), v('b', 'Google UK English Male', 'en_GB'), v('c', 'Cloudy', 'en-AU', 'Default', { localService: false }), v('d', 'Karen', 'eng-AUS')];
  expect(pickVoices(list).map((x) => x.sub)).toEqual(['Australian', 'British, woman', 'British, man']);
});
test('nothing, or nonsense, from the phone is no voices rather than a fault', () => { expect(pickVoices([])).toEqual([]); expect(pickVoices([null, {}, { identifier: 'x' }] as any)).toEqual([]); });
