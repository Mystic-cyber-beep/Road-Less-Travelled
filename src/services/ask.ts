import { useSyncExternalStore } from 'react';
import { router } from 'expo-router';
import NetInfo from '@react-native-community/netinfo';
import { Meant, Ref, Talk, Where, aloud, effort, onTheWay, ring000, understand, whereSaid } from '../core/ask';
import { mergeSamePlaces } from '../core/canonical';
import { firstLine } from '../core/closer';
import { NUTS, KITCHEN, openNow, type Diet } from '../core/eat';
import { LonLat, haversine } from '../core/geo';
import { speaksOfWater, split } from '../core/careWords';
import { Known, aboutIt, aboutTopic, howWell, withWarnings } from '../core/guideTalk';
import { apart } from '../core/soundsLike';
import { spokenAway } from '../core/navVoice';
import { Place as Ours, THEMED_KINDS, placeLabel } from '../core/places';
import { foldName } from '../core/placeMatch';
import { readAsked } from '../core/nearWords';
import { turnWords } from '../core/navigation';
import { deviceLocale } from '../core/units';
import { kvGet, kvSet } from '../data/db';
import { movingUntil } from '../core/moving';
import { store } from '../state/store';
import { onForget } from '../state/forget';
import { onAccountChange } from '../state/accountChange';
import { allowEars, earState, hearOne, stopEars } from '../../modules/rlt-ask';
import { asPlace, catalogueIn } from './catalogue';
import { arrivalFor, curatedNear } from './curation';
import { closedLine, closureFor } from './closures';
import { wayToOpenPart } from './closedAsk';
import { getHere } from './exploreActions';
import { addStop, endGuidance, guidance, startGuidance, subscribeGuidance, whyNoRoute } from './guidance';
import { ownPlaces } from './ownPlaces';
import { loadPins } from './pins';
import { FoundPlace, Things, blend, findThings, searchAll, searchApp, searchSaved, sortNames, thingsKept } from './placeSearch';
import { boxAround } from './places';
import { knownOf, knownOfTown, pickNamed, soundsOfPlace, townAt, townSaid } from './placeTalk';
import { verdictFor } from './recommend';
import { seaNoteFor } from './seaNote';
import { routeInTime, routeProvider } from './routing';
import { hush, say, setMuted, speaking } from './voice';

/**
 * Asking out loud, for the map and for the directions: one press, a question, an answer that is heard, and "yes" goes there.
 *
 *  - It listens only after a press, and once more after each thing it asks back, with the phone's own sound and a sign each time. Silence ends it.
 *  - What was heard is turned into an answer and forgotten: no sound and no words are kept, and nothing here writes them down. The name of a
 *    place asked for goes to the map search exactly as if it had been typed.
 *  - The directions come first. A question waits for a turn that is being said, and one said in the middle is let finish; then it carries on.
 *  - Nothing starts without a yes, and what it isn't sure of it says so.
 */
export type Step = 'off' | /** our own words before the phone asks about the microphone */ 'first' | 'waiting' | 'listening' | 'thinking' | 'saying';
export interface Asking { step: Step; /** the last thing it said */ line: string | null; /** the phone can only do this by sending the sound to its maker */ online?: boolean; /** the phone said no to the microphone */ refused?: boolean }
let a: Asking = { step: 'off', line: null }, run = 0;
const subs = new Set<() => void>();
const set = (x: Partial<Asking>) => { a = { ...a, ...x }; subs.forEach((f) => f()); };
export const asking = () => a;
export const useAsking = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, asking, asking);

const OK = 'ask:ok', KEEP_MS = 4 * 60_000;
/** What the last answer left to talk about: "the second one", "there". On the phone, in memory, and gone in a few minutes. */
interface Spot { name: string; lonlat: LonLat; place?: Ours }
interface Left { at: number; offered: Spot[]; about: Spot | null; /** the rest of what there was to say, or more places */ more: (() => Promise<Reply>) | null; yes: (() => Promise<Reply | null>) | null }
const nothing = (): Left => ({ at: 0, offered: [], about: null, more: null, yes: null });
let left = nothing(), said: string | null = null, saidAt = -1;
interface Reply { line: string; /** it asked something, so it listens for the answer */ ask?: boolean }

const language = (): string => { const l = deviceLocale() ?? ''; return l.startsWith('en-') ? l : 'en-AU'; };
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const lines = () => guidance()?.lines ?? 0;
/** Nobody is speaking: looked at twice, because one thing ending and the next starting leaves a gap. */
async function quiet(mine: number, most = 15_000): Promise<void> {
  for (let t = 0, still = 0; t < most && mine === run; t += 200) { if (await speaking()) still = 0; else if (++still > 1) return; await wait(200); }
}
/** Said, and said again if a turn had to come first. */
async function out(line: string, mine: number): Promise<void> {
  said = line;
  for (let i = 0; i < 3 && mine === run; i++) {
    if (guidance()) await quiet(mine);
    if (mine !== run) return;
    const n = (saidAt = lines());
    set({ step: 'saying', line });
    await say(line, true);
    // an Android phone's voice takes a second or two to wake the first time: listening then would hear the answer itself
    for (let t = 0; t < 4000 && mine === run && !(await speaking()); t += 150) await wait(150);
    await quiet(mine, 45_000);
    if (lines() === n) return;
  }
}
/** One question. A turn that comes while it listens is let be heard, and then it listens again. */
async function hear(mine: number, online: boolean): Promise<string[] | null> {
  for (let i = 0; i < 4 && mine === run; i++) {
    if (guidance()) { set({ step: 'waiting' }); await quiet(mine); } else hush();
    if (mine !== run) return null;
    const n = lines(); let cut = false;
    const stop = subscribeGuidance(() => { if (!cut && lines() !== n) { cut = true; stopEars(); } });
    set({ step: 'listening' });
    try { const l = await hearOne(language(), online, online ? [] /* places round here would say where they are */ : names()); if (!cut) return l; } finally { stop(); }
  }
  return null;
}
/** Names near here that a phone wouldn't know how to spell, so it can listen for them. They go no further than its recogniser. */
let near: string[] = [];
const names = () => near;

const driving = (): boolean => { const g = guidance(), l = store.get().live; return g ? g.moving && !g.trip.helper : Date.now() < movingUntil(l.fastAt, l.lastFixAt); };

/** The big button. Pressed again, it stops. */
export async function press(): Promise<void> {
  if (a.step !== 'off') return stopAsking();
  const ears = earState(language()), ok = await kvGet<string | null>(OK, null).catch(() => null), online = !ears.onDevice || ok === 'online', mine = ++run;
  if (!ears.any) return finish(mine, 'This phone has nothing that can listen for the app.');
  if (ears.allowed !== 'yes' || !ok || (online && ok !== 'online')) {
    // a form to read is no thing to hand a driver
    if (driving()) return finish(mine, 'The first time, this needs a yes from you on the screen. Try it once you’ve stopped.');
    set({ step: 'first', online, refused: false, line: null }); return;
  }
  return talk(mine, online);
}
/** Yes to our own question: now the phone may ask its own. */
export async function sayYes(): Promise<void> {
  if (a.step !== 'first') return;
  const mine = ++run, online = !!a.online;
  if (!(await allowEars())) { if (mine === run) set({ refused: true }); return; }
  await kvSet(OK, online ? 'online' : 'phone').catch(() => {});
  if (mine === run) return talk(mine, online);
}
export function stopAsking(): void { run++; stopEars(); if (a.step === 'saying') hush(); set({ step: 'off', line: null, refused: false }); }
const forget = () => { stopAsking(); left = nothing(); said = null; near = []; };
onForget(forget); onAccountChange(forget);
async function finish(mine: number, line?: string) { if (line && mine === run) await out(line, mine); if (mine === run) set({ step: 'off', line: null }); }

async function talk(mine: number, online: boolean): Promise<void> {
  if (Date.now() - left.at > KEEP_MS) left = nothing();
  let missed = 0, asked = false;
  try {
    while (mine === run) {
      const heard = await hear(mine, online);
      if (mine !== run || !heard) return;
      // nobody said anything: after a question of its own that is a no, and nothing needs saying
      if (!heard.length) return finish(mine, asked ? undefined : 'I didn’t hear anything.');
      set({ step: 'thinking' });
      const meant = understand(heard, { offered: left.offered.length, about: !!left.about, yes: !!left.yes } satisfies Talk);
      let reply: Reply | null = meant ? await slowly(mine, answer(meant, mine)) : null;
      if (mine !== run) return;
      if (!meant) { if (++missed > 1) return finish(mine, 'Sorry, I still didn’t get that.'); reply = { line: 'Sorry, I didn’t get that. Say it another way?', ask: true }; }
      if (!reply?.line) return finish(mine);
      left.at = Date.now();
      await out(reply.line, mine);
      if (!reply.ask) return finish(mine);
      asked = true;
    }
  } catch (e) {
    if (mine !== run) return;
    // the phone hasn't got the words to do it by itself: the other way is theirs to say yes to, once they've stopped
    if ((e as Error).message === 'language') { await kvSet(OK, null).catch(() => {}); return driving() ? finish(mine, 'This phone can’t do that by itself yet. Try it once you’ve stopped.') : set({ step: 'first', online: true, refused: false, line: null }); }
    return finish(mine, 'I couldn’t listen just now.');
  }
}
/** The map can take a while: a word so they know it heard, and only then. */
async function slowly(mine: number, r: Promise<Reply | null>): Promise<Reply | null> {
  let done = false; r.then(() => { done = true; }, () => { done = true; });
  await Promise.race([r.catch(() => null), wait(2500)]);
  if (!done && mine === run) { await out('Having a look.', mine); if (mine === run) set({ step: 'thinking' }); }
  return r.catch((): Reply => ({ line: 'Something went wrong with that one. Try again in a moment.' }));
}

// ——— the answers
const MORE_THAN = 3;
/** Which way the car is going: only while it is going. */
async function whereNow(): Promise<Where | null> {
  const g = guidance(), f = g?.fix;
  if (g && f) return { at: f.lonlat, heading: (f.speed ?? 0) > 3 ? f.heading : null, route: g.nav.phase === 'following' ? { plan: g.plan, along: g.nav.along } : null };
  const at = await getHere({ ask: false, fresh: true });
  return at && { at, heading: headingOf(store.get().live.track) };
}
/** From a trip being recorded: the last stretch of it, when they are on the move. */
function headingOf(track: [number, number][]): number | null {
  const l = store.get().live, b = track.at(-1); if (!b || Date.now() >= movingUntil(l.fastAt, l.lastFixAt)) return null;
  for (let i = track.length - 2; i >= 0 && i > track.length - 20; i--) if (haversine(track[i], b) > 40) { const { bearing } = require('../core/geo') as typeof import('../core/geo'); return bearing(track[i], b); }
  return null;
}
const online = async () => { try { return (await NetInfo.fetch()).isConnected !== false; } catch { return true; } };
const NOWHERE: Reply = { line: 'I can’t tell where you are just now.' };
const lower = (s: string) => s[0].toLowerCase() + s.slice(1);

async function answer(m: Meant, mine: number): Promise<Reply | null> {
  const g = guidance(), going = g && g.view.phase !== 'arrived' ? g : null, stopped: Reply = { line: 'You’re not following directions at the moment.' };
  switch (m.do) {
    case 'cancel': left = nothing(); return null;
    case 'mute': await setMuted(true); return { line: 'The directions are quiet now. To hear them again, ask me to turn the voice on.' };
    case 'unmute': await setMuted(false); return { line: 'The voice is back on.' };
    case 'help': return { line: 'You can ask for the nearest toilet, petrol or food, a place by its name, what’s close to you, or how long there is to go.', ask: true };
    case 'again': return { line: said && saidAt === lines() ? said : going?.line ?? said ?? 'I haven’t said anything yet.' };
    case 'next': {
      if (!going) return stopped; const v = going.view;
      if (v.phase === 'off') return { line: going.again === 'asking' ? 'You’re off the route. I’m finding a new way.' : 'You’re off the route just now.' };
      return { line: v.next && v.toNext != null ? `In ${spokenAway(v.toNext)}: ${lower(turnWords(v.next))}.` : 'Carry on along the route.' };
    }
    case 'left': {
      if (!going) return stopped;
      const t = new Date(Date.now() + going.view.leftSec * 1000), at = t.toLocaleTimeString(language(), { hour: 'numeric', minute: '2-digit' });
      return { line: `${cap(lasts(going.view.leftSec))} to go to ${going.trip.name}, ${spokenAway(going.view.left)}. That’s about ${at}.` };
    }
    case 'end': if (!going) return stopped; left = { ...nothing(), yes: async () => { endGuidance(); if (router.canGoBack()) router.back(); await wait(600); /* the page hushes the voice as it goes */ return { line: 'The directions have stopped.' }; } }; return offer(`Stop the directions to ${going.trip.name}?`);
    case 'emergency': {
      const w = await whereNow(); await out(w ? ring000(w.at) : 'If it’s an emergency, ring the emergency number now.', mine);
      return mine === run && w ? nearest({ do: 'near', what: readAsked('hospital').near!.what, asked: 'hospital' }, w, true) : null;
    }
    case 'near': { const w = await whereNow(); return w ? nearest(m, w) : NOWHERE; }
    case 'own': { const p = (await ownPlaces())[m.which]; if (!p) return { line: `I don’t know where ${m.which} is yet. Once you’ve stopped, search for it and choose Set ${m.which}.` }; const w = await whereNow(); return put([{ name: m.which === 'home' ? 'home' : 'work', lonlat: p.lonlat }], `${m.which === 'home' ? 'Home' : 'Work'} is ${w ? whereSaid(w, p.lonlat) : 'saved'}.`); }
    case 'place': return byName(m);
    case 'close': return close();
    case 'about': case 'fact': return about(m.of, m.do === 'fact' ? m : null);
    case 'yes': { const f = left.yes; if (!f) return left.about && left.more ? left.more() : null; left.yes = null; return f(); }
    case 'pick': { const p = left.offered[m.n]; return p ? go(p) : { line: `There ${left.offered.length === 1 ? 'was only one' : `were only ${left.offered.length}`}. Which one?`, ask: true }; }
    case 'more': return left.more ? left.more() : { line: 'That’s all I know for now.' };
  }
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const lasts = (sec: number) => { const m = Math.max(1, Math.round(sec / 60)), h = Math.floor(m / 60), r = m % 60; return `about ${[h ? `${h} ${h === 1 ? 'hour' : 'hours'}` : null, r || !h ? `${r} ${r === 1 ? 'minute' : 'minutes'}` : null].filter(Boolean).join(' ')}`; };
const offer = (line: string): Reply => ({ line, ask: true });
/** Said, and left to be chosen from. */
function put(list: Spot[], line: string, more: Left['more'] = null): Reply {
  left = { at: Date.now(), offered: list, about: list.length === 1 ? list[0] : null, more, yes: () => go(list[0]) };
  return offer(`${line}${careAt(list)} ${list.length > 1 ? 'Want the first one?' : 'Shall I take you there?'}`);
}

/** A beach found by the map, or by its name, is offered with what we know is dangerous there. The same words for several are said once. */
function careAt(list: Spot[]): string {
  const said: { at: string; warn: string; /** of the whole coast, not of this beach */ coast: boolean }[] = [];
  for (const p of list) {
    const beach = p.place?.kind === 'beach' || !!p.place?.also?.includes('beach'); if (!beach && !speaksOfWater(p.name)) continue;
    // "Horseshoe Bay" is a beach too, though its name doesn't say so
    const name = speaksOfWater(p.name) ? p.name : `${p.name} beach`;
    const k: Known = knownOf((p.place ?? { id: '', name: p.name, lonlat: p.lonlat, kind: 'beach' }) as Ours);
    for (const warn of split(withWarnings(k, name).slice(name.length))) if (!said.some((x) => x.warn === warn)) said.push({ at: p.name, warn, coast: warn === k.sea });
  }
  return said.map((x) => ` ${list.length > 1 && !x.coast ? `At ${x.at}: ` : ''}${x.warn}`).join('');
}
/** Up to three, each with how far and which way. */
async function nearest(m: Extract<Meant, { do: 'near' }>, w: Where, urgent = false): Promise<Reply> {
  const asked = readAsked(m.asked), a0 = { ...asked, near: asked.near?.what === m.what ? { ...asked.near, sure: true } : { what: m.what, sure: true, only: true } }, signal = stopSignal();
  let t: Things | null = null, cut = !(await online());
  if (cut) t = await thingsKept(a0, w.at, w.at).catch(() => null);
  else try { t = await findThings(a0, { near: w.at, me: w.at, signal }); } catch { cut = true; t = await thingsKept(a0, w.at, w.at).catch(() => null); }
  cut ||= !!t?.offline && !t.busy;
  const first = `${cut ? 'There’s no reception just now. ' : t?.busy ? 'The map is busy just now. ' : ''}`, note = m.what.id === 'hospital' && !urgent ? ` ${ring000(w.at)}` : '';
  let all = (t?.list ?? []).filter((p) => p.part !== 'named');
  if (m.ahead && w.route) { const on = all.filter((p) => onTheWay(w, p.lonlat) != null); if (!on.length && all.length) return { line: `${first}I can’t see any ${m.what.many} close to the way ahead.` }; all = on; }
  if (!all.length) return { line: `${first}${cut || t?.busy ? `I don’t have any ${m.what.many} saved for here.` : `The map has no ${m.what.many} near here.`}${note}` };
  const by = (l: FoundPlace[]) => [...l].sort((x, y) => effort(w, x.lonlat) - effort(w, y.lonlat)), needs: Diet[] = t?.needs ?? [];
  // closed by its own hours: no good to anybody now, and only said when there is nothing else
  const open = all.filter((p) => !isClosedNow(p)), shut = !open.length, use = shut ? all : open;
  const can = by(use.filter((p) => !p.part || p.part === 'can')), may = by(use.filter((p) => p.part && p.part !== 'can'));
  const care = `${needs.includes('nuts') ? ` ${NUTS}` : ''}${needs.includes('gluten_free') ? ` ${KITCHEN}` : ''}`;
  const tell = (list: FoundPlace[], from: number, unsure: boolean): Reply => {
    const now = list.slice(from, from + MORE_THAN), rest = list.length > from + MORE_THAN ? async () => tell(list, from + MORE_THAN, unsure) : !unsure && may.length && can.length ? async () => tell(may, 0, true) : null;
    const before = from ? '' : unsure ? (can.length ? 'These don’t say what they have for you, so ring first. ' : `None here say they have what you need, so ring first. `) : shut ? 'By the map’s hours they’re closed now. ' : '';
    return put(now.map((p) => ({ name: nameOf(p, m), lonlat: p.lonlat, ...(p.ours ? { place: p as unknown as Ours } : {}) })), `${from ? '' : first}${before}${sayAll(now, m, w)}${from ? '' : `${care}${note}`}`, rest);
  };
  return can.length ? tell(can, 0, false) : tell(may, 0, true);
}
const isClosedNow = (p: FoundPlace): boolean => !!p.eats?.hours && openNow(p.eats.hours, new Date()).state === 'closed';
type NearAsk = Pick<Extract<Meant, { do: 'near' }>, 'what'>;
const plainName = (p: FoundPlace, m: NearAsk) => !p.name || p.eats?.unnamed || [m.what.one, m.what.many, ...m.what.words].some((x) => foldName(x) === foldName(p.name));
const nameOf = (p: FoundPlace, m: NearAsk) => (plainName(p, m) ? `the ${m.what.one.toLowerCase()}` : p.name);
function sayAll(l: FoundPlace[], m: NearAsk, w: Where): string {
  const where = l.map((p) => whereSaid(w, p.lonlat));
  return l.map((p, i) => { const n = plainName(p, m) ? (i ? 'another' : `the nearest ${m.what.id === 'toilets' ? 'toilets' : m.what.one.toLowerCase()}`) : p.name; return `${i === 0 ? cap(n) : i === l.length - 1 ? `And ${n}` : cap(n)}, ${where[i]}.`; }).join(' ');
}

async function byName(m: Extract<Meant, { do: 'place' }>): Promise<Reply> {
  const w = await whereNow(), asked = { ...readAsked(m.name), near: undefined }, signal = stopSignal(); await sortNames();
  const pins = await loadPins().then((s) => s.pins).catch(() => []), app = [...searchSaved(asked.text, pins), ...searchApp(asked.text)];
  let found = blend(asked.text, app.filter((x) => !x.close), null, w?.at); const on = await online(); let cut = !on;
  if (on) cut = await searchAll(asked, { app, near: w?.at, me: w?.at, signal, pressed: true }, (x) => { found = x.names ?? found; }).catch(() => true);
  const exact = found.list.filter((p) => !p.close);
  // "Hahndorf" alone is a place; a few stray words that are nearly the name of one are not
  const list = exact.length ? exact : found.list, guess = list.length || m.bare ? null : soundsOfPlace(m.name);
  if (guess) { left = { at: Date.now(), offered: [], about: null, more: null, yes: async () => put([guess], `${guess.name}${w ? `, ${whereSaid(w, guess.lonlat)}` : ''}.`) }; return offer(`Did you mean ${guess.name}?`); }
  if (!list.length || (m.bare && !exact.length)) return m.bare && !cut ? offer('Sorry, I didn’t get that. Say it another way?') : { line: cut ? `There’s no reception just now, and I don’t have ${m.name} on the phone.` : `I can’t find ${m.name}. Try saying the town too.` };
  // the same name far away is said with where it is
  const now = (exact.length && foldName(list[0].name) === foldName(asked.text) && !list.slice(1).some((p) => foldName(p.name) === foldName(list[0].name)) ? list.slice(0, 1) : list.slice(0, MORE_THAN));
  const line = now.map((p) => `${p.name}${p.detail && (now.length > 1 || !w) ? `, ${p.detail.split(/[·,]/)[0].trim()}` : ''}${w ? `, ${whereSaid(w, p.lonlat)}` : ''}.`).join(' ');
  return put(now.map((p) => ({ name: p.name, lonlat: p.lonlat, ...(p.ours ? { place: p as unknown as Ours } : {}) })), `${exact.length ? '' : 'I’m not sure of the name. '}${found.number ? `The map doesn’t have number ${found.number}, only the street. ` : ''}${line}`);
}

// ——— the travel guide
const NEAR_KM = 35, OUT_KM = 90;
async function close(): Promise<Reply> {
  const w = await whereNow(); if (!w) return NOWHERE;
  const within = (km: number) => mergeSamePlaces<Ours>([...curatedNear(w.at, km), ...catalogueIn(boxAround(w.at, km)).map(asPlace)].filter((p) => p.name && !p.route && !THEMED_KINDS.includes(p.kind) && haversine(w.at, p.lonlat) > 150), haversine)
    .filter((p) => verdictFor(p) === 'verified' && !closureFor(p)?.hold && howWell(knownOf(p)) !== 'hardly').sort((x, y) => effort(w, x.lonlat) - effort(w, y.lonlat));
  let list = within(NEAR_KM); const far = list.length < 2; if (far) list = within(OUT_KM);
  if (!list.length) return { line: 'I don’t have anywhere checked near here yet.' };
  const tell = (from: number): Reply => {
    const now = list.slice(from, from + 2);
    const line = now.map((p) => { const k = knownOf(p); return withWarnings(k, `${placeLabel(p)}, ${whereSaid(w, p.lonlat)}. ${firstLine(k.why ?? aboutIt(k)?.first ?? '')}`); }).join(' ');
    left = { at: Date.now(), offered: now.map((p) => ({ name: placeLabel(p), lonlat: p.lonlat, place: p })), about: null, more: list.length > from + 2 ? async () => tell(from + 2) : null, yes: () => go(left.offered[0]) };
    return offer(`${!from && far ? 'Nothing very close, but: ' : ''}${line} ${now.length > 1 ? 'Want the first one, or ask me what’s there?' : 'Shall I take you there?'}`);
  };
  return tell(0);
}
async function about(of: Ref, fact: Extract<Meant, { do: 'fact' }> | null): Promise<Reply> {
  let spot = of.name ? null : of.n != null ? left.offered[of.n < 0 ? left.offered.length - 1 : of.n] ?? null : left.about ?? left.offered[0] ?? null, unsure = '';
  if (of.name) {
    const w = await whereNow(); await sortNames();
    // the phone's other ways of hearing it are looked at too: one that is a real name beats a near miss in its favourite
    const found = [of.name, ...(of.or ?? [])].map((n) => ({ n, hit: byItsName(n, w?.at ?? null) })), hit = (found.find((f) => f.hit && !f.hit.close) ?? found.find((f) => f.hit))?.hit;
    const guess = hit && !hit.loose ? null : soundsOfPlace(of.name);
    if (guess && (!hit || !guess.place)) { left = { at: Date.now(), offered: [], about: null, more: null, yes: () => tell(guess, fact) }; return offer(`Did you mean ${guess.name}?`); }
    if (!hit) return { line: `I don’t have anything written down about ${of.name}.` };
    if (hit.close) unsure = 'I think you mean this one. '; spot = hit.spot;
  }
  if (!spot) return { line: 'Which place do you mean?', ask: true };
  return tell(spot, fact, unsure);
}
/** A place of ours or a town, by a name that was said. `close`: nearly. `loose`: only the start of a longer name. Part of a word is nothing. */
function byItsName(said: string, me: LonLat | null): { spot: Spot; close: boolean; loose: boolean } | null {
  const n = foldName(said); if (/^(car|town|city|bush|country|middle|area|shops?|road|way|world|boot|back|news|weather)$/.test(n)) return null;
  const hits = searchApp(said).filter((x) => x.place.ours && !THEMED_KINDS.includes(x.place.kind as Ours['kind']) && (x.close || ` ${foldName(x.place.name)} `.includes(` ${n} `) || foldName(x.place.name).replace(/ /g, '').startsWith(n.replace(/ /g, '')) && n.length > 5));
  const best = pickNamed(hits.map((h) => ({ place: h.place as unknown as Ours, close: h.close })), me, n), t = townSaid(said);
  // the town itself before something named after it; of two near misses, the nearer
  const town = t && (!best || !t.close || (best.close && apart(said, t.town.name) <= apart(said, best.place.name ?? ''))) ? t : null;
  if (town) return { spot: { name: town.town.name, lonlat: town.town.lonlat }, close: town.close, loose: false };
  return best && { spot: { name: placeLabel(best.place), lonlat: best.place.lonlat, place: best.place }, close: best.close, loose: !best.close && foldName(best.place.name) !== n };
}
async function tell(here: Spot, fact: Extract<Meant, { do: 'fact' }> | null, unsure = ''): Promise<Reply> {
  const town = here.place ? null : townAt(here.name, here.lonlat), k = here.place ? knownOf(here.place) : town ? knownOfTown(town) : speaksOfWater(here.name) ? { name: here.name, sea: seaNoteFor({ id: '', name: here.name, lonlat: here.lonlat, kind: 'beach' }) } : { name: here.name };
  const toward = guidance()?.trip.name === here.name, yes = toward ? null : () => go(here);
  // going there is asked last, so that is what a plain "yes" answers
  const ending = (more: number) => (toward ? 'Anything else?' : more ? 'Anything else? Or shall I take you there?' : 'Shall I take you there?');
  const keep = (more: string[]) => { left = { at: Date.now(), offered: [here], about: here, yes, more: more.length ? async () => { keep(more.slice(1)); return offer(`${more[0]} ${more.length > 1 ? '' : 'That’s all I know. '}${ending(more.length - 1)}`); } : null }; };
  const all = aboutIt(k), end = ending(all?.more.length ?? 0); keep(all ? all.more : []);
  if (fact) return offer(`${unsure}${aboutTopic(k, fact.topic)} ${end}`);
  return all ? offer(`${unsure}${all.first} ${end}`) : offer(`${withWarnings(k, `${here.name} is on my map, but I don’t know what’s there. Check before you go.`)} ${end}`);
}
// ——— going there
let stopper: AbortController | null = null;
const stopSignal = () => { stopper?.abort(); const c = (stopper = new AbortController()), mine = run, off = () => { if (run !== mine) { c.abort(); subs.delete(off); } }; subs.add(off); return c.signal; };
async function go(p: Spot): Promise<Reply> {
  const mine = run, place = p.place, info = place ? closureFor(place) : null;
  if (place && info && !wayToOpenPart(place, info)) return { line: `${p.name} is closed by its own page. ${closedLine(info)} I won’t start the way there.` };
  const a0 = place ? arrivalFor(place) : null, to = (a0?.lonlat ?? p.lonlat) as LonLat, g = guidance();
  if (g && g.view.phase !== 'arrived') {
    if (haversine(g.trip.to, to) < 60) return { line: `That’s where you’re going.` };
    const w = await whereNow(), on = w && onTheWay(w, to), before = on == null ? 0 : (g.plan.route.stops ?? []).filter((s) => s.along > g.nav.along && s.along < g.nav.along + on).length;
    await out(`Finding the way to ${p.name} first.`, mine); set({ step: 'thinking' });
    return (await addStop({ at: to, name: p.name }, before)) ? { line: `${cap(p.name)} first, then on to ${g.trip.name}.` } : { line: `I couldn’t find a way by ${p.name}. You’re still going to ${g.trip.name}.` };
  }
  const by = routeProvider(), from = await getHere({ ask: false, fresh: true });
  if (!from) return NOWHERE;
  const fresh = !(await kvGet('nav:told', false).catch(() => true));
  await out(`Finding the way to ${p.name}.`, mine); set({ step: 'thinking' });
  try {
    const route = await routeInTime({ from, to }, stopSignal(), by);
    if (mine !== run) return { line: '' };
    startGuidance({ name: p.name, to, ...(a0 ? { arrival: a0.label } : {}), ...(place ? { place } : {}) }, route, { by });
    router.push('/nav/guide');
    if (fresh) kvSet('nav:told', true).catch(() => {});
    return { line: `${cap(lasts(route.duration))} to ${p.name}${a0 ? `, arriving at ${a0.label}` : ''}.${fresh ? ' These directions are new, and don’t know about traffic or closed roads. Follow the signs and the road first.' : ''}` };
  } catch (e) { return { line: whyNoRoute(e, by) }; }
}

/** Called by the screens with the button, so the phone can listen for the names round here. */
export function listenFor(at: LonLat): void {
  near = [...new Set([...curatedNear(at, 60).map((p) => p.name), ...catalogueIn(boxAround(at, 60)).filter((e) => e.evidence?.pick).map((e) => e.name)].filter((n): n is string => !!n))].slice(0, 90);
}
/** Tests: as if the app had just been opened. */
export const __resetAsk = () => { run++; a = { step: 'off', line: null }; left = nothing(); said = null; saidAt = -1; near = []; };
