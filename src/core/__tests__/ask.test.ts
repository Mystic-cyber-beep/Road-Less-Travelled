/** What was meant by what the phone heard. Said the way people say it, misheard the way phones mishear it; and never guessed. */
import { LonLat } from '../geo';
import { Meant, aloud, effort, onTheWay, ring000, understand, whereSaid } from '../ask';
import { Route, planOf } from '../navigation';
import { setUnits } from '../units';
beforeAll(() => setUnits('km')); afterAll(() => setUnits('auto'));

const is = (q: string, talk?: Parameters<typeof understand>[1]) => { const m = understand([q], talk) as any; return !m ? null : m.do === 'near' ? m.what.id : m.do === 'place' ? `→${m.name}${m.bare ? '?' : ''}` : m.do === 'own' ? m.which : m.do; };
const AFTER = { offered: 3 }, OF = { offered: 0, about: true };

test.each([
  ['toilets', ['toilet', 'Direct me to the nearest toilet', 'where’s the loo', 'I’m busting for the loo', 'is there a toilet anywhere around here mate', 'nearest dunny please', 'I need to go to the toilet', 'hey can you find me a toilet', 'public toilets near me', 'the kids need a wee', 'nearest lou', 'where’s the closest danny']],
  ['fuel', ['servo', 'where is the nearest servo', 'petrol', 'I need petrol', 'we need to fill up', 'closest petrol station', 'nearest survey', 'next serve oh', 'find a service station', 'I need fuel']],
  ['food', ['where is somewhere good to eat', 'where can I eat', 'I’m hungry', 'I’m starving', 'somewhere to eat near here', 'food', 'we want something to eat', 'let’s get a bite to eat', 'find us some lunch']],
  ['coffee', ['coffee', 'I need a coffee', 'where can I get a good coffee', 'nearest cafe', 'I’d love a cuppa']],
  ['water', ['drinking water', 'where can I get water', 'water tap near me']], ['playground', ['playground', 'is there a playground near here', 'somewhere for the kids to go, a playground', 'play ground']],
  ['beach', ['beach', 'take me to the nearest beach', 'closest beach please']], ['lookout', ['lookout', 'is there a lookout near here', 'nearest look out']],
  ['rest', ['rest stop', 'next rest area', 'I need somewhere to pull over', 'where can we stretch our legs']], ['hospital', ['hospital', 'where is the nearest hospital', 'take me to hospital', 'emergency department']], ['chemist', ['chemist', 'nearest pharmacy', 'I need a chemist']],
  ['bottleshop', ['bottle-o', 'nearest bottle o', 'where’s the bottle oh', 'bottle shop near me']], ['charge', ['car charger', 'I need to charge the car']],
] as [string, string[]][])('%s', (id, said) => { for (const q of said) expect([q, is(q)]).toEqual([q, id]); });

test('a place, an address, home and work', () => {
  expect(['take me to Glenelg', 'navigate to 12 Smith Street Prospect', 'how do I get to Mount Barker', 'I want to go to Victoria Park', 'directions to the Adelaide Oval', 'where is Bunnings'].map((q) => is(q))).toEqual(['→glenelg', '→12 smith street prospect', '→mount barker', '→victoria park', '→adelaide oval', '→bunnings']);
  expect(is('Hahndorf')).toBe('→hahndorf?'); expect(['take me home', 'home', 'let’s go home', 'take me to work', 'navigate to work'].map((q) => is(q))).toEqual(['home', 'home', 'home', 'work', 'work']);
});
test('the directions: what’s left, what’s next, again, quiet, and ending them', () => {
  for (const q of ['how long to go', 'how far to go', 'how much longer', 'are we there yet', 'what time will we get there', 'ETA', 'how long left']) expect([q, is(q)]).toEqual([q, 'left']);
  for (const q of ['what’s the next turn', 'what’s my next turn', 'which way do I go', 'where do I turn', 'what’s next', 'left or right']) expect([q, is(q)]).toEqual([q, 'next']);
  for (const q of ['say that again', 'repeat that', 'say it again', 'pardon', 'what did you say', 'I didn’t hear that']) expect([q, is(q)]).toEqual([q, 'again']);
  for (const q of ['mute', 'be quiet', 'shush', 'stop talking', 'turn the voice off']) expect([q, is(q)]).toEqual([q, 'mute']);
  expect([is('turn the voice back on'), is('unmute'), is('stop'), is('cancel'), is('never mind'), is('stop the directions'), is('end navigation'), is('cancel the trip')]).toEqual(['unmute', 'unmute', 'cancel', 'cancel', 'cancel', 'end', 'end', 'end']);
});
test('yes, no, and which one: only when there is something to say yes to', () => {
  for (const q of ['yes', 'yeah', 'yep', 'sure', 'ok', 'take me there', 'yeah take me there', 'let’s go', 'yes please', 'that one', 'go']) { expect([q, is(q, AFTER)]).toEqual([q, 'yes']); expect([q, is(q)]).not.toEqual([q, 'yes']); }
  const n = (q: string) => (understand([q], AFTER) as Extract<Meant, { do: 'pick' }>).n;
  expect(['the first one', 'first', 'number two', 'the second one', 'second one please', 'two', 'to', 'the third one', 'three', 'the last one', 'take me to the second one', 'the closest one'].map(n)).toEqual([0, 0, 1, 1, 1, 1, 1, 2, 2, 2, 1, 0]);
  expect(is('no', AFTER)).toBe('cancel'); expect(is('anything else', AFTER)).toBe('more'); expect(is('the second one')).not.toBe('pick');
});
test('a little travel guide: what is close, what there is to do, and "there" is what was just said', () => {
  for (const q of ['what’s close to me', 'what’s near me', 'what’s around here', 'what’s nearby', 'what is there to do around here', 'what should I see near here', 'anything interesting nearby', 'somewhere nice to go', 'what’s there to see nearby']) expect([q, is(q)]).toEqual([q, 'close']);
  const about = (q: string, t: typeof AFTER | typeof OF = AFTER) => (understand([q], t) as Extract<Meant, { do: 'about' }>)?.of;
  expect(about('what can I do there')).toEqual({}); expect(about('tell me about it', OF)).toEqual({}); expect(about('tell me about the second one')).toEqual({ n: 1 }); expect(about('what can I do at Morialta')).toEqual({ name: 'morialta' }); expect(about('what’s Second Valley like')).toEqual({ name: 'second valley' }); expect(about('tell me more', OF)).toEqual({});
  for (const q of ['what’s in Gawler', 'whats at gawler', 'what s in gawler', 'what is there to see in gawler', 'anything good in gawler', 'is there much to do in gawler', 'is there anything to do in Gawler', 'what’s on in Gawler', 'what does Gawler have', 'is Gawler worth a visit', 'where should we go in gawler', 'best things to do in gawler', 'what’s good around gawler']) expect([q, understand([q])]).toEqual([q, { do: 'about', of: { name: 'gawler' } }]);
  for (const [q, d] of [['what’s in this town', 'close'], ['things to do', 'close'], ['what’s around here', 'close'], ['somewhere to eat in Gawler', 'near'], ['is there parking in Gawler', 'fact']]) expect([q, understand([q])?.do]).toEqual([q, d]);
  expect(understand(['whats in gold war', 'whats in goolwa'])).toEqual({ do: 'about', of: { name: 'gold war', or: ['goolwa'] } }); expect(understand(['what’s in the second one'], AFTER)).toEqual({ do: 'about', of: { n: 1 } });
  expect(is('what can I do there')).toBeNull(); // nothing has been said yet for "there" to be
  expect(understand(['are dogs allowed there'], OF)).toEqual({ do: 'fact', topic: 'dogs', of: {} }); expect(understand(['how long is the walk'], OF)).toEqual({ do: 'fact', topic: 'walk', of: {} }); expect(understand(['is there a playground at Morialta'])).toEqual({ do: 'fact', topic: 'play', of: { name: 'morialta' } });
  expect(is('are there toilets', { offered: 0 })).toBe('toilets'); expect(is('is there a toilet near here', OF)).toBe('toilets');
});
test('an emergency comes before anything else it might have been', () => { for (const q of ['call an ambulance', 'I think he’s having a heart attack', 'there’s been an accident', 'it’s an emergency', 'ring triple zero']) expect([q, is(q)]).toEqual([q, 'emergency']); });
test('not understood is said, never guessed', () => {
  for (const q of ['', '   ', 'um', 'the', 'I was just telling him about the thing with the car and the other bloke', 'can you', 'is it', 'you know what I mean', 'yes', 'first']) expect([q, understand([q])?.do ?? null]).toEqual([q, null]);
});
test('the phone’s second idea is used when it is plainly one of ours and the first is only a name', () => {
  expect((understand(['nearest servant', 'nearest servo']) as any).what.id).toBe('fuel'); expect(understand(['Lou Park', 'glue pot'])).toMatchObject({ do: 'place', bare: true });
});

describe('where it is', () => {
  const line = Array.from({ length: 21 }, (_, i): LonLat => [138.6, -34.9 + i * 0.01]); // north, 22 km
  const plan = planOf({ line, distance: 22_260, duration: 1336, steps: [], notices: [], by: '', credit: '', at: 0 } as Route, line[20]), at: LonLat = [138.6, -34.9], going = { at, heading: 0, route: { plan, along: 0 } };
  test('minutes only on the way itself; anywhere else a distance and a side', () => {
    expect(whereSaid(going, [138.601, -34.84])).toBe('about 7 minutes ahead, on your way'); expect(whereSaid(going, [138.65, -34.9])).toMatch(/^4\.5 kilometres off to your right$/); expect(whereSaid(going, [138.6, -34.93])).toMatch(/behind you$/);
    expect(whereSaid({ at }, [138.6, -34.93])).toMatch(/^3\.5 kilometres to the south$/); expect(whereSaid({ at, heading: 90 }, [138.6, -34.93])).toMatch(/off to your right$/);
    expect(onTheWay({ ...going, route: { plan, along: 9000 } }, [138.601, -34.84])).toBeNull(); // gone past it
  });
  test('one just ahead is offered before a nearer one behind', () => { expect(effort(going, [138.6, -34.88])).toBeLessThan(effort(going, [138.6, -34.915])); });
});
test('said in full; triple zero only where it is the number', () => {
  expect(aloud('The loop is 3.6 km return (30 min), 50 m above; 1 km, 2 h')).toBe('The loop is 3.6 kilometres return (30 minutes), 50 metres above; 1 kilometre, 2 hours');
  expect(ring000([138.6, -34.9])).toMatch(/triple zero/); expect(ring000([174.7, -36.8])).not.toMatch(/zero/); expect(ring000([115.2, -8.6])).not.toMatch(/zero/);
});
