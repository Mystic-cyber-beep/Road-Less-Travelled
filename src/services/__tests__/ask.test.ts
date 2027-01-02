/** Asking out loud, whole: one press, what the phone heard, what is said back, and where it goes. Nobody is heard and nowhere is asked: the phone's parts are made up. */
import { LonLat } from '../../core/geo';
import { NEAR } from '../../core/nearWords';
import { setUnits } from '../../core/units';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('../cloud', () => ({}));
const mockEars = { state: { any: true, onDevice: true, allowed: 'yes' }, queue: [] as (string[] | Error | (() => Promise<string[]>))[], asked: 0, allow: true, stops: 0, online: [] as boolean[], end: null as null | (() => void) };
jest.mock('../../../modules/rlt-ask', () => ({
  earState: () => mockEars.state, allowEars: async () => { mockEars.asked++; return mockEars.allow; }, stopEars: () => { mockEars.stops++; mockEars.end?.(); },
  hearOne: async (_: string, online: boolean) => { mockEars.online.push(online); const x = mockEars.queue.shift() ?? []; if (x instanceof Error) throw x; return typeof x === 'function' ? x() : x; },
}));
const mockVoice = { slow: 0, waking: 0, left: 0 };
const mockSaid: string[] = [], mockMuted = { v: false };
jest.mock('../voice', () => ({ say: async (t: string, asked: boolean) => { mockSaid.push(asked ? t : `turn: ${t}`); mockVoice.waking = mockVoice.slow; mockVoice.left = 1; }, speaking: async () => (mockVoice.waking ? (mockVoice.waking--, false) : mockVoice.left ? (mockVoice.left--, true) : false), hush: () => {}, setMuted: async (v: boolean) => { mockMuted.v = v; } }));
const mockKv: Record<string, unknown> = {};
jest.mock('../../data/db', () => ({ kvGet: async (k: string, d: unknown) => (k in mockKv ? mockKv[k] : d), kvSet: async (k: string, v: unknown) => { mockKv[k] = v; }, getDb: async () => { throw new Error('none'); } }));
const mockNet = { on: true };
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, default: { fetch: async () => ({ isConnected: mockNet.on }) } }));
const mockHere = { at: [138.66, -34.91] as LonLat | null };
jest.mock('../exploreActions', () => ({ getHere: async () => mockHere.at }));
const mockRouter = { push: jest.fn(), back: jest.fn(), canGoBack: () => true };
jest.mock('expo-router', () => ({ router: new Proxy({}, { get: (_, k) => (mockRouter as any)[k] }) }));
const mockG = { g: null as any, subs: new Set<() => void>(), started: [] as any[], stops: [] as any[], stopOk: true };
jest.mock('../guidance', () => ({ guidance: () => mockG.g, subscribeGuidance: (f: () => void) => { mockG.subs.add(f); return () => mockG.subs.delete(f); }, startGuidance: (t: any) => { mockG.started.push(t); }, addStop: async (v: any) => { mockG.stops.push(v); return mockG.stopOk; }, endGuidance: () => { mockG.g = null; }, whyNoRoute: () => 'No way found.' }));
jest.mock('../routing', () => ({ routeProvider: () => ({ name: 'x', onPhone: true }), routeInTime: async () => ({ duration: 600, line: [], distance: 1, steps: [] }) }));
const mockFound = { things: null as any, kept: null as any, asked: [] as any[] };
jest.mock('../placeSearch', () => ({ ...jest.requireActual('../placeSearch'), findThings: async (a: any) => { mockFound.asked.push(a); return mockFound.things; }, thingsKept: async () => mockFound.kept, searchAll: async () => false }));
jest.mock('../pins', () => ({ loadPins: async () => ({ pins: [] }) }));

import { __resetAsk, asking, press, sayYes, stopAsking } from '../ask';
const thing = (id: string, list: [string, LonLat, object?][], o = {}) => ({ what: NEAR.find((n) => n.id === id)!, reach: 5000, offline: false, list: list.map(([name, lonlat, x], i) => ({ id: `${id}${i}`, name, lonlat, kind: 'x', detail: '', close: false, distance: 1, ...x })), ...o });
const at = (dx: number, dy = 0): LonLat => [138.66 + dx, -34.91 + dy];
/** Say these, one after another, and hear what comes back. */
async function ask(...said: (string | string[])[]): Promise<string[]> { mockSaid.length = 0; mockEars.queue = said.map((s) => (Array.isArray(s) ? s : [s])); await press(); return [...mockSaid]; }
const going = (o = {}) => ({ lines: 0, line: 'In 1 kilometre, turn left.', moving: true, trip: { name: 'Victor Harbor', to: [138.62, -35.55] }, fix: { lonlat: at(0), speed: 20, heading: 180 }, nav: { phase: 'following', along: 0 }, plan: { along: [0, 9000], route: { line: [at(0), at(0, -0.08)], duration: 540, stops: [] } }, view: { phase: 'following', leftSec: 3900, left: 82_000, next: { turn: 'left', road: 'Main South Road' }, toNext: 800 }, again: 'no', ...o });
beforeAll(() => setUnits('km')); afterAll(() => setUnits('auto'));
beforeEach(() => {
  __resetAsk(); for (const k of Object.keys(mockKv)) delete mockKv[k]; mockKv['ask:ok'] = 'phone'; mockKv['nav:told'] = true;
  Object.assign(mockEars, { state: { any: true, onDevice: true, allowed: 'yes' }, queue: [], asked: 0, allow: true, stops: 0, online: [], end: null }); Object.assign(mockG, { g: null, started: [], stops: [], stopOk: true }); Object.assign(mockFound, { things: null, kept: null, asked: [] });
  mockNet.on = true; mockHere.at = at(0); mockSaid.length = 0; mockMuted.v = false; mockRouter.push.mockClear(); mockRouter.back.mockClear();
});

describe('the first press', () => {
  test('our own plain words come before the phone’s question, and nothing listens until both are answered yes', async () => {
    delete mockKv['ask:ok']; mockEars.state = { any: true, onDevice: true, allowed: 'not asked' };
    await press(); expect(asking()).toMatchObject({ step: 'first', online: false }); expect([mockEars.asked, mockEars.online.length]).toEqual([0, 0]);
    await sayYes(); expect(mockEars.asked).toBe(1); expect(mockKv['ask:ok']).toBe('phone'); expect(mockEars.online).toEqual([false]);
  });
  test('a phone that has to send the sound away says so, and only listens once that is said yes to', async () => {
    mockEars.state.onDevice = false; // they had said yes to the phone itself, which isn't the same
    await press(); expect(asking()).toMatchObject({ step: 'first', online: true }); expect(mockEars.online).toEqual([]);
    stopAsking(); expect(mockKv['ask:ok']).toBe('phone'); await press(); await sayYes(); expect(mockKv['ask:ok']).toBe('online'); expect(mockEars.online).toEqual([true]);
  });
  test('no to the microphone is taken as no', async () => { delete mockKv['ask:ok']; mockEars.allow = false; await press(); await sayYes(); expect(asking()).toMatchObject({ step: 'first', refused: true }); expect(mockEars.online).toEqual([]); expect(mockKv['ask:ok']).toBeUndefined(); });
  test('a driver is never handed it to read', async () => { delete mockKv['ask:ok']; mockG.g = going(); await press(); expect(mockSaid).toEqual([expect.stringMatching(/once you’ve stopped/)]); expect(asking().step).toBe('off'); });
  test('the phone hasn’t got the words itself: asked again, never sent away quietly', async () => { mockEars.queue = [new Error('language')]; await press(); expect(asking()).toMatchObject({ step: 'first', online: true }); expect(mockEars.online).toEqual([false]); });
});

describe('the nearest', () => {
  const loos = () => thing('toilets', [['Toilets', at(0, 0.02)], ['Hazelwood Park Toilets', at(0, 0.009)], ['Toilets', at(0.03)], ['Toilets', at(0.05)]]);
  test('up to three, each with how far and which way; yes goes there; nothing is started before it', async () => {
    mockFound.things = loos();
    expect(await ask('Direct me to the nearest toilet')).toEqual(['Hazelwood Park Toilets, 1 kilometre to the north. Another, 2 kilometres to the north. And another, 2.5 kilometres to the east. Want the first one?']);
    expect(mockG.started).toEqual([]);
    expect(await ask('yeah')).toEqual(['Finding the way to Hazelwood Park Toilets.', 'About 10 minutes to Hazelwood Park Toilets.']); expect(mockG.started[0].to).toEqual(at(0, 0.009)); expect(mockRouter.push).toHaveBeenCalledWith('/nav/guide');
  });
  test('the second one; more; and no', async () => {
    mockFound.things = loos(); await ask('toilet', 'the second one'); expect(mockG.started[0].to).toEqual(at(0, 0.02));
    expect((await ask('toilet', 'any others', 'no')).at(-1)).toMatch(/^The nearest toilets, 4\.5 kilometres to the east\. Shall I take you there\?$/); expect(mockG.started.length).toBe(1);
  });
  test('on the way, minutes along it; and a yes adds the stop and keeps the end', async () => {
    mockG.g = going(); mockFound.things = thing('fuel', [['Ampol', at(0, 0.01)], ['OTR Aldinga', at(0.001, -0.06)]]);
    expect(await ask('servo', 'yes please')).toEqual(['OTR Aldinga, about 7 minutes ahead, on your way. And Ampol, 1 kilometre behind you. Want the first one?', 'Finding the way to OTR Aldinga first.', 'OTR Aldinga first, then on to Victor Harbor.']);
    expect(mockG.stops).toEqual([{ at: at(0.001, -0.06), name: 'OTR Aldinga' }]); expect(mockG.started).toEqual([]);
    mockG.stopOk = false; expect((await ask('servo', 'yes')).at(-1)).toBe('I couldn’t find a way by OTR Aldinga. You’re still going to Victor Harbor.');
  });
  test('no reception is said at once, with what is on the phone', async () => {
    mockNet.on = false; expect(await ask('toilet')).toEqual(['There’s no reception just now. I don’t have any public toilets saved for here.']); expect(mockFound.asked).toEqual([]);
    mockFound.kept = loos(); expect((await ask('toilet'))[0]).toMatch(/^There’s no reception just now\. Hazelwood Park Toilets, 1 kilometre/);
  });
  test('a hospital says to ring triple zero', async () => { mockFound.things = thing('hospital', [['Royal Adelaide Hospital', at(-0.06)]]); expect((await ask('nearest hospital'))[0]).toMatch(/^Royal Adelaide Hospital.*ring triple zero now\. Shall I take you there\?$/); expect((await ask('there’s been an accident'))[0]).toMatch(/^If it’s an emergency, ring triple zero now\.$/); });
  test('food: what they can eat first, and the ones that don’t say are never passed off as all right', async () => {
    mockFound.things = thing('food', [['Chip Shop', at(0.001), { part: 'ask', eats: { is: 'x' } }], ['Green Cafe', at(0.01), { part: 'can', eats: { is: 'x' } }]], { needs: ['gluten_free', 'nuts'] });
    const [a, b] = await ask('where can I eat', 'any others'); expect(a).toMatch(/^Green Cafe, .*The map doesn’t know about nuts\. Always ask them\. Gluten-free options may share a kitchen\. Shall/); expect(a).not.toMatch(/Chip/); expect(b).toMatch(/^These don’t say what they have for you, so ring first\. Chip Shop/);
  });
  test('closed by its own hours isn’t offered', async () => { const shut = { eats: { is: 'x', hours: 'Mo-Su off' } }; mockFound.things = thing('coffee', [['Shut Cafe', at(0.001), shut], ['Good Cafe', at(0.02)]]); expect((await ask('coffee'))[0]).toMatch(/^Good Cafe/); });
});

describe('the directions', () => {
  test('what is left, the next turn, quiet, and ending them only on a yes', async () => {
    mockG.g = going();
    expect((await ask('how long to go'))[0]).toMatch(/^About 1 hour 5 minutes to go to Victor Harbor, 82 kilometres\. That’s about \d/); expect(await ask('what’s the next turn')).toEqual([expect.stringMatching(/^In 800 metres: turn left onto Main South Road\.$/)]);
    await ask('be quiet'); expect(mockMuted.v).toBe(true); await ask('turn the voice back on'); expect(mockMuted.v).toBe(false);
    await ask('stop the directions', 'no'); expect(mockG.g).not.toBeNull(); await ask('stop the directions', 'yes'); expect(mockG.g).toBeNull(); expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });
  test('a turn that comes while it listens is heard, and it listens again', async () => {
    mockG.g = going(); mockFound.things = thing('toilets', [['Park Toilets', at(0, -0.02)]]);
    const turn = () => { mockG.g = { ...mockG.g, lines: mockG.g.lines + 1 }; mockG.subs.forEach((f) => f()); };
    mockEars.queue = [() => new Promise((r) => { mockEars.end = () => { mockEars.end = null; r(['toi']); }; setTimeout(turn, 50); }), ['toilet']];
    await press(); expect(mockEars.stops).toBe(1); expect(mockSaid[0]).toMatch(/^Park Toilets/);
  });
});

test('not understood: one honest line and one more try, then it stops', async () => { expect(await ask('the thing with the bloke that I was telling you', 'blah blah I think so')).toEqual(['Sorry, I didn’t get that. Say it another way?', 'Sorry, I still didn’t get that.']); expect(mockG.started).toEqual([]); });
test('nothing said: it stops by itself, and after a question of its own it says nothing', async () => { mockEars.queue = [[]]; await press(); expect(mockSaid).toEqual(['I didn’t hear anything.']); expect(asking().step).toBe('off'); });
test('a phone’s voice that is slow to wake is waited for, so the answer is never listened to', async () => {
  mockVoice.slow = 8; let spoken = 0; mockFound.things = thing('toilets', [['Toilets', at(0.01)]]);
  mockEars.queue = [['toilet'], async () => { spoken = mockVoice.waking + mockVoice.left; return []; }];
  const t = Date.now(); await press(); mockVoice.slow = 0; expect([mockEars.online.length, spoken]).toEqual([2, 0]); expect(Date.now() - t).toBeGreaterThan(1000);
});
test('pressed again, it stops listening', async () => { mockEars.queue = [() => new Promise(() => {})]; press(); await new Promise((r) => setTimeout(r, 20)); expect(asking().step).toBe('listening'); await press(); expect(asking().step).toBe('off'); expect(mockEars.stops).toBe(1); });
test('home, kept on the phone; or that it isn’t known yet', async () => { expect((await ask('take me home'))[0]).toMatch(/don’t know where home is/); mockKv['own:places'] = { home: { lonlat: at(0.05), detail: '12 Somewhere Street' } }; const l = await ask('take me home', 'yes'); expect(l[0]).toBe('Home is 4.5 kilometres to the east. Shall I take you there?'); expect(l.join()).not.toMatch(/Somewhere/); expect(mockG.started.length).toBe(1); });
test('nothing that was heard is kept: only the yes to being asked', async () => { mockFound.things = thing('toilets', [['Toilets', at(0.01)]]); await ask('where’s the loo, secret words', 'nah'); await ask('toilet', 'nah'); expect(Object.keys(mockKv).sort()).toEqual(['ask:ok', 'nav:told']); expect(JSON.stringify(asking())).not.toMatch(/loo|nah|secret/); });

describe('the travel guide', () => {
  test('what’s close, what’s there, anything else, take me there', async () => {
    mockHere.at = [138.695, -34.9035];
    const l = await ask('what’s close to me', 'what can I do at Morialta', 'anything else', 'are dogs allowed there', 'take me there');
    expect(l[0]).toMatch(/Want the first one, or ask me what’s there\?$/); expect(l[1]).toMatch(/^Morialta Conservation Park\. A gorge with waterfalls[^.]*\. Heavy rain has left some tracks slippery or worn away\. Some trails are closed: read the park page first\. Anything else\? Or shall I take you there\?$/);
    expect(l[2]).toMatch(/^Take care at creek crossings and follow any closed signs\. Anything else\?/); expect(l[3]).toMatch(/^Dogs only on a lead/); expect(mockG.started[0]).toMatchObject({ name: 'Morialta Conservation Park', to: [138.70196, -34.90302], arrival: 'Stradbroke Road car park, beside the playspace' });
  });
  test('a town, by its name or a slip in it, and the way to its main street', async () => {
    const l = await ask('what can I do in Victor Harbor', 'anything else', 'is there a playground there', 'take me there');
    expect(l[0]).toMatch(/^Victor Harbor\. A seaside town where a horse-drawn tram crosses the sea/); expect(l[2]).toMatch(/^The playground is by the beach/); expect(mockG.started[0]).toMatchObject({ name: 'Victor Harbor', to: [138.62488, -35.55633] });
    for (const q of ['what can I do in Stirling', 'tell me about Hahndorf', 'things to do in Port Adelaide', 'what can I do in Robe', 'tell me about Clare', 'what can I do in Gawler', 'things to do in Mt Barker', 'tell me about Port Elliot']) expect([q, (await ask(q, 'no'))[0]]).toEqual([q, expect.stringMatching(/^(Stirling|Hahndorf|Port Adelaide|Robe|Clare|Gawler|Mount Barker|Port Elliot)\. /)]);
    expect((await ask('tell me about Goolwa Beach', 'no'))[0]).toMatch(/^Goolwa Beach\. /); expect((await ask('tell me about Handorf', 'no'))[0]).toMatch(/Hahndorf\. /);
  });
  test('a name the phone made a mess of: asked about, never answered as if it was sure', async () => {
    for (const [q, name] of [['what’s in tan under', null], ['whats in ten under', 'Tanunda'], ['what’s there to see in will hunger', 'Willunga'], ['whats in clear', 'Clare'], ['whats at port will hunger', 'Port Willunga'], ['what can i do at more alta', 'Morialta Conservation Park']] as const) {
      const l = await (name ? ask(q, 'yes', 'no') : ask(q, 'no')); if (!name) { expect(l[0]).toMatch(/^I think you mean this one\. Tanunda\. /); continue; }
      expect([q, l[0]]).toEqual([q, `Did you mean ${name}?`]); expect(l[1]).toMatch(new RegExp(`^${name}\\. `)); expect(await ask(q, 'no')).toHaveLength(1);
    }
    expect(mockG.started).toEqual([]);
  });
  test('one of the phone’s other ways of hearing it is the real name', async () => { expect((await ask(['whats in gold war', 'what’s in Goolwa'], 'no'))[0]).toMatch(/^Goolwa\. /); });
  test('every way of asking what’s in a town; and nothing made of "what’s in the car"', async () => {
    for (const q of ['What’s in Gawler?', 'whats in gawler', 'what is at gawler', 'what’s there to see in Gawler', 'anything good in gawler', 'is there much to do in Gawler']) expect([q, (await ask(q, 'no'))[0]]).toEqual([q, expect.stringMatching(/^Gawler\. /)]);
    expect((await ask('what’s in the car', 'no'))[0]).toMatch(/^I don’t have anything written down/);
  });
  test('the sea’s own warning comes with the offer: a beach whose name doesn’t say so, and one we know only by name', async () => {
    for (const q of ['take me to Horseshoe Bay', 'take me to Second Valley', 'tell me about Grange Beach', 'tell me about Glenelg Beach']) expect([q, (await ask(q, 'no'))[0]]).toEqual([q, expect.stringMatching(/algal bloom: keep out of foam/)]);
    expect((await ask('tell me about Little Blue Lake', 'no'))[0]).not.toMatch(/algal/);
  });
  test('a beach is offered with what is dangerous there, before the yes', async () => {
    mockFound.things = thing('toilets', []); const l = await ask('take me to Waitpinga Beach', 'no'); expect(l[0]).toMatch(/strong rips.*Shall I take you there\?$|strong rips.*Want the first one\?$/);
  });
  test('the way phones spell it', async () => { for (const q of ['what can I do at Marialta', 'tell me about Moriarta']) expect([q, (await ask(q, 'no'))[0]]).toEqual([q, expect.stringMatching(/^I think you mean this one\. Morialta Conservation Park/)]); });
  test('"there" is the one just said; a place we know nothing of says so', async () => {
    const l = await ask('what’s close to me', 'tell me about the second one', 'no'); expect(l[1].split('.')[0]).toBe(/\. ([^.]+), [^.]+(?:\.\d)? kilometres[^.]*\. [^.]+\. Want/.exec(l[0])?.[1] ?? l[1].split('.')[0]);
    expect((await ask('tell me about Zzyzx Gully'))[0]).toBe('I don’t have anything written down about zzyzx gully.');
  });
});
