import { LonLat, bearing, haversine, projectToSegment } from './geo';
import { NEAR, Near, readAsked } from './nearWords';
import { spokenAway } from './navVoice';
import { foldName } from './placeMatch';
import type { RoutePlan } from './navigation';

/**
 * Asking out loud: what was meant by what the phone heard, by rules alone. Nothing is sent anywhere from here, and nothing is
 * ever guessed: what isn't plainly one of these is null, and the app says it didn't catch it. Nobody is taken anywhere on the
 * strength of this either. It only ever leads to "Want the first one?" (services/ask.ts).
 */
export type Ref = { /** "there", "it" */ n?: number; /** by its name */ name?: string; /** the name in the phone's other ways of hearing it */ or?: string[] };
export type Meant =
  | { do: 'near'; what: Near; /** only what is still to come on the way */ ahead?: boolean; asked: string }
  | { do: 'place'; name: string; /** nothing but a name was said, so only the very name will do */ bare?: boolean }
  | { do: 'own'; which: 'home' | 'work' }
  | { do: 'close' } | { do: 'about'; of: Ref } | { do: 'fact'; topic: Topic; of: Ref }
  | { do: 'yes' } | { do: 'pick'; n: number } | { do: 'more' }
  | { do: 'left' } | { do: 'next' } | { do: 'again' } | { do: 'mute' } | { do: 'unmute' } | { do: 'end' } | { do: 'cancel' } | { do: 'help' } | { do: 'emergency' };
export type Topic = 'walk' | 'play' | 'toilets' | 'picnic' | 'dogs' | 'parking' | 'cost' | 'hours' | 'season' | 'water' | 'view' | 'fire' | 'closed';
/** What the last answer left to talk about. */
export interface Talk { /** places said by number */ offered: number; /** one place is being talked about */ about?: boolean; /** something was asked that yes or no answers */ yes?: boolean }

/** What phones write for words they don't know. Only where it is everything that was asked for, never inside a name. */
const MISHEARD: [RegExp, string][] = [
  [/\b(lou|lieu|lu|looh|loop?s)$/, 'loo'], [/\b(survey|servos|servo s|serbo|serva|serve o|serve oh|sir vo|savo|cervo|sir voe)$/, 'servo'],
  [/\b(bottle oh|bottle 0|bottle owe|bottle os|bottleo|bottle o s|bottle hour|bottle low)$/, 'bottle o'], [/\b(danny|dunnie|dummy|done e)$/, 'dunny'], [/\b(mackers|mack is|maca s|macers|mccas)$/, 'maccas'],
  [/\b(play ground s?|play grounds)$/, 'playground'], [/\b(look out|look outs)$/, 'lookout'], [/\b(petrol stations|petrel|pet roll)$/, 'petrol'], [/\b(chemists shop|kemist)$/, 'chemist'], [/\b(rest top|rest stops|restop)$/, 'rest stop'], [/\b(toy let|toilet s|toiled)$/, 'toilet'],
];
/** Other ways of saying what the map search knows (core/nearWords.ts), too loose to be taken for it when typed. */
const SAID: Record<string, string> = { wee: 'toilet', pee: 'toilet', busting: 'toilet', 'go to toilet': 'toilet', starving: 'food', feed: 'food', bite: 'food', 'bite to eat': 'food', grub: 'food', tucker: 'food', 'cup of tea': 'coffee', cuppa: 'coffee', 'fill up': 'petrol', 'charge the car': 'charger', 'charge my car': 'charger', 'charge our car': 'charger', 'charge up': 'charger', 'pull over': 'rest stop', 'stretch my legs': 'rest stop', 'stretch our legs': 'rest stop', 'have a rest': 'rest stop' };
/** Words with nothing in them: "I'm really busting, is there a toilet anywhere around here mate". */
const FILL = new Set('i im ive id we were weve us me my our you kids they he she a an the some any anywhere somewhere something is are there theres s for to of at on in by it that this go going get getting got have has had need needs want wants wanna would like love could can please mate hey hi ok okay so um uh er well now quick quickly really just busting dying desperate hungry thirsty take direct drive navigate find show tell where wheres whats what which near nearby nearest closest next close around here round along way ahead up soon good nice decent best great cheap open stop stopping know do does dont with and know bit little'.split(' '));
/** Somebody talking, not a name on its own. */
const CHAT = /\b(yes|yeah|yep|ok|hello|thanks|i|im|ive|you|youre|he|hes|she|shes|they|theyre|we|were|me|him|her|what|whats|that|thats|know|mean|think|said|because|dont|cant|wont|didnt|is|are|was)\b/;
const LEAD = /^(?:(?:hey|hi|hello|ok|okay|um+|uh|er|so|well|right|please|now|look|mate|sorry|actually|can you|could you|can u|would you|will you|are you able to|i want you to|id like you to|i was wondering|do you know|you|just)\s+)+/;
const TAIL = /(?:\s+(?:please|mate|thanks|thank you|cheers|for me|for us|if you can|right now))+$/;
const TO = /^(?:i (?:want|need|would like|have) to (?:go|get|drive|head)(?: to)?|id like to (?:go|get) to|(?:lets|we want to|we need to|i wanna|we should) (?:go|get|head)(?: to)?|(?:take|get|drive|direct|navigate|bring|guide|lead|send|point) (?:me|us)(?: to)?|(?:navigate|navigation|directions?|drive|go|head|route|navigating)(?: to)|(?:give me |get me |i need )?directions? (?:to|for)|how (?:do|can|would) (?:i|we) get to|whats the way to|(?:where is|wheres|where are)|(?:find|show) (?:me|us)?)\s+/;

const isNum = (w: string): number | null => ({ first: 0, '1st': 0, one: 0, '1': 0, closest: 0, nearest: 0, second: 1, '2nd': 1, two: 1, to: 1, too: 1, '2': 1, middle: 1, third: 2, '3rd': 2, three: 2, free: 2, '3': 2, tree: 2, last: -1 } as Record<string, number>)[w] ?? null;
const pick = (t: string): number | null => {
  const m = /^(?:(?:yes|yeah|yep|ok|okay|no) )?(?:ill have |lets do |lets go to |go to |take me to |take us to |i want |make it |what about |how about |try )?(?:the )?(?:number |option )?(\w+)(?: one| option| place)?$/.exec(t);
  return m ? isNum(m[1]) : null;
};
const ref = (w: string | undefined): Ref | null => {
  const t = (w ?? '').trim().replace(/^the /, '');
  if (!t || /^(there|it|that|that one|that place|this|this place|here|that town|this town)$/.test(t)) return {};
  const n = / one$|^number |^(first|second|third|last)$/.test(t) ? pick(t) : null;
  return n != null ? { n } : t.length > 2 ? { name: t } : null;
};
const TOPIC: [Topic, RegExp][] = [
  ['walk', /\b(walks?|hikes?|trails?|tracks?|paths?)\b/], ['play', /\b(playgrounds?|playspace|play area|kids)\b/], ['toilets', /\b(toilets?|loos?|dunn(y|ies)|bathrooms?)\b/], ['picnic', /\b(barbecues?|bbqs?|picnic|tables?|cafe|kiosk|coffee|food|eat)\b/],
  ['dogs', /\b(dogs?|puppy|pup)\b/], ['parking', /\b(park the car|parking|car ?park|where do (i|we) park)\b/], ['cost', /\b(cost|free|fee|pay|price|how much|tickets?|entry)\b/], ['hours', /\b(open|close|closes|closing|hours|gates?)\b/],
  ['season', /\b(best time|when should|what time of year|season|flowing|running)\b/], ['water', /\b(swim|swimming|surf|snorkel|water)\b/], ['view', /\b(view|lookout)\b/],
];

/** One way the phone heard it. `sure`: plainly a question or an order of ours, whatever else it might have been. */
function one(words: string, talk: Talk): { m: Meant; sure: boolean } | null {
  let t = foldName(words).replace(TAIL, '').replace(LEAD, '').trim();
  const yes = (m: Meant) => ({ m, sure: true });
  if (!t) return null;
  if (/\b(ambulance|heart attack|stroke|cant breathe|cant breath|bleeding|unconscious|emergency|triple (zero|0)|000|been an accident|had an accident|had a crash|been a crash)\b/.test(t) && !/^emergency (department|room)$/.test(t)) return yes({ do: 'emergency' });
  // ——— short answers to what was just said
  if (talk.offered || talk.about || talk.yes) {
    if (/^(yes|yeah|yep|yup|ya|sure|ok|okay|alright|all right|go|go on|go for it|do it|perfect|sounds good|lets go|lets do it|lets do that|(yes |yeah |ok |okay )?(take (me|us)( there)?|go there|that one|that ones good|thatll do))$/.test(t) || /^(yes|yeah|yep) (please|sure|lets go|go|ok|thats the one)$/.test(t)) return yes({ do: 'yes' });
    const n = pick(t); if (n != null && talk.offered) return yes({ do: 'pick', n: n < 0 ? talk.offered - 1 : n });
    if (/^(no|nah|nope|no thanks|no thank you|not (that|those)|none|none of them|neither)$/.test(t)) return yes({ do: 'cancel' });
  }
  else if (pick(t) != null) return null; // "the second one", of nothing
  if (/^(anything else|what else|(any )?others?|any ?more|more|next ones?|something else|somewhere else|what else is there|(got )?anything else there|show me more|keep going|go on)$/.test(t) && (talk.offered || talk.about)) return yes({ do: 'more' });
  // ——— the directions themselves
  if (/^(stop|end|cancel|finish|quit|turn off) (the |my |these )?(directions?|navigation|navigating|trip|route|guidance)$/.test(t)) return yes({ do: 'end' });
  if (/^(stop|cancel|never ?mind|nothing|forget it|forget about it|dont worry|dont worry about it|no|nah|no thanks|leave it|close|all good)$/.test(t)) return yes({ do: 'cancel' });
  if (/^(mute|mute (it|yourself|the voice)|(be )?quiet|shush|shut up|hush|stop talking|(turn |switch )?(the )?(voice|sound) off|turn off the (voice|sound)|silence)$/.test(t)) return yes({ do: 'mute' });
  if (/^(unmute|un mute|(turn |switch )?(the )?(voice|sound) (back )?on|turn on the (voice|sound)|talk to me|start talking|speak up)$/.test(t)) return yes({ do: 'unmute' });
  if (/^((can you )?(say|repeat) (that|it)( again)?|say again|repeat|again|pardon( me)?|come again|what|what was that|what did you say|(i )?didnt (hear|catch) (that|it|you)|one more time)$/.test(t)) return yes({ do: 'again' });
  if (/^(whats|what is|wheres|what was)( the| my)? next( turn| one| step)?( again)?$|^(next turn|whats next|what (do|should) i do( next| now)?|which way( now| do i (go|turn)( next| now)?)?|where (do|should) i (turn|go)( next| now)?|when do i turn|do i turn( left| right)?( here)?|left or right)$/.test(t)) return yes({ do: 'next' });
  if (/^(how (long|far)( is it| have we got| do we have| is there)?( to go| left| until we get there| till we get there| until (im|were) there| till (im|were) there| away are we| now)?|how much (longer|further)|how much (time|further) (is )?(left|to go)|are we there yet|(whats )?(the |my |our )?eta|(what time|when) (will|do) (i|we) (get there|arrive|be there))$/.test(t)) return yes({ do: 'left' });
  if (/^(help|what can (you do|i (say|ask)( you)?)|how does this work)$/.test(t)) return yes({ do: 'help' });
  // ——— a travel guide's questions
  if (/^(whats|what is|what|what are|whats there|is there anything|anything|show me whats|tell me whats|what places are)( there)?( good| cool| nice| fun| interesting| worth seeing)?( to (see|do|visit))?( places?)? ?(close|near ?by|near|around|round|about)( by)?( to)?( me| us| here| this area)?$/.test(t) && /(close|near|around|round|about)/.test(t)
    || /^(what (should|can|could) (i|we) (see|do|visit)( today)?( (around|near|round) (here|me|us)| nearby)?|where (should|can|could) (i|we) go( today)?|anything (worth (seeing|stopping for)|interesting|cool|fun)( (around|near) (here|me|us)| nearby| close)?|(any|somewhere) (good|nice|cool|interesting|fun) (places? )?to (go|visit|see|stop)( (around|near) (here|me|us)| nearby)?|somewhere (nice|cool|interesting|fun) to (go|stop|visit))$/.test(t)) return yes({ do: 'close' });
  if (/^(things|anything|something|stuff) to (do|see)( today| here)?$|^whats (there )?(here|to do( here)?|to see( here)?|in this town|in town|around town)$/.test(t) && !talk.about) return yes({ do: 'close' });
  const GOOD = '(?:good|nice|cool|great|fun|interesting|special|worth seeing|worth doing|worth a look|worth stopping for|worth a stop)', SEE = '(?:do|see|visit|check out|look at)';
  const about = new RegExp(`^(?:some |the )?(?:best |good )?things to ${SEE} (?:at|in|around) (.+)$`).exec(t) ?? new RegExp(`^(?:what|where) (?:can|could|should|would) (?:i|we|you|kids|the kids) (?:${SEE}|go)(?: (?:at|in|around|near|when im in|when were in))?(?: (.+))?$`).exec(t)
    // "what's in Gawler", "what's there to see in Robe", "what's good in Clare", and as phones write it: "what is there at", "whats at"
    ?? new RegExp(`^(?:whats|what is|what s|what are|what|wats)(?: there| theres)?(?: (?:some |the )?${GOOD}(?: (?:things?|stuff|places?|spots?))?)?(?: (?:some |the )?(?:things?|stuff|places?|best things?))?(?: to ${SEE})? (?:at|in|around|on at|on in|happening in) (.+)$`).exec(t)
    ?? new RegExp(`^(?:what is there|whats there|what there is)(?: to ${SEE})?()$`).exec(t) ?? /^(?:whats|what is) (?:good|on)(?: (.+))?$/.exec(t) ?? /^what do (?:you|people|they|we) do(?: (?:at|in|around))?(?: (.+))?$/.exec(t)
    ?? new RegExp(`^(?:(?:is|are) there |theres |is |got |have you got |do you know )?(?:any ?thing|something|some ?where|much|a lot|lots|heaps|stuff|many things|any good things|things|anywhere)(?: else)?(?: (?:that is |thats )?${GOOD})?(?: to (?:${SEE}|go))?(?: there| going on)? (?:at|in|around) (.+)$`).exec(t)
    ?? new RegExp(`^(?:(?:is|are) there )?(?:any ?thing|much|a lot|things|stuff)(?: ${GOOD})?(?: to ${SEE})?(?: there)?()$`).exec(t) ?? /^what (?:has|does|have) (.+?) (?:got|have|offer|have to offer|got to offer)(?: to (?:do|see))?$/.exec(t) ?? /^(?:whats|what is) (.+?) (?:known for|famous for|got|good for)$/.exec(t)
    ?? /^(?:tell me|talk to me|what do you know|what can you tell me|do you know anything|know anything)(?: (?:more|a bit|a bit more|something|anything|all))? about (.+)$/.exec(t) ?? /^(?:whats|what is) (.+?) like$/.exec(t) ?? /^tell me more()$/.exec(t) ?? /^is (.+?) (?:any good|worth it|worth a look|worth a stop|worth a visit|worth visiting|worth seeing|worth going to|good|nice)$/.exec(t);
  if (about) { const r = ref(about[1]); if (r && (r.name || talk.offered || talk.about)) return yes({ do: 'about', of: r }); }
  // "are dogs allowed there", "how long is the walk": only of a place just talked about, or one that is named
  if (/^(are|is|does|do|can|how|when|whats|what|where|any)\b/.test(t)) {
    const at = /^(.+?) (?:at|in) (.{3,})$/.exec(t), q = at ? at[1] : t, hit = TOPIC.find(([, r]) => r.test(q)), rest = hit ? q.replace(hit[1], ' ').replace(/\b(are|is|does|do|can|how|when|whats|what|where|any|long|there|it|the|a|i|we|you|allowed|ok|okay|bring|take|my|our|have|has|got|much|of|to|for|cost|free|pay|open|close|closed|good|should|go|big|far|hard|time|year|visit|best|dog|dogs|park|car|in|at|this|that|place|still|now|today|accessible)\b/g, ' ').trim() : 'x';
    if (hit && !rest) { const named = at && !/^(the )?(area|water|park|morning|moment|day|summer|winter)$/.test(at[2]) ? ref(at[2]) : null; if (named?.name) return yes({ do: 'fact', topic: hit[0], of: named }); if (talk.about || (talk.offered && /\b(there|it|that)\b/.test(t))) return yes({ do: 'fact', topic: hit[0], of: {} }); }
  }
  if (/^((take|get|drive|bring) (me|us) |go |navigate |drive |directions )?home$|^(im|i want to|lets) (going |go )?home$/.test(t)) return yes({ do: 'own', which: 'home' });
  // ——— things and places
  const ahead = /\b(ahead|(on|along) (the|my|our) way|coming up|up the road|further on)\b/.test(t); if (ahead) t = t.replace(/\b(up ahead|ahead|(on|along) (the|my|our) way|coming up|up the road|further on)\b/g, ' ').replace(/\s+/g, ' ').trim();
  const to = TO.exec(t), rest = t.replace(TO, '').replace(/^(the|a|an|some|somewhere called) /, '').trim();
  let w = rest || t;
  for (const [bad, good] of MISHEARD) w = w.replace(bad, good);
  const near = thing(w) ?? thing(t);
  if (near) return yes({ do: 'near', what: near, asked: near.one, ...(ahead ? { ahead } : {}) });
  const a = readAsked(w);
  if (a.own) return yes({ do: 'own', which: a.own });
  // "a chemist in Hahndorf": the map search understands where too
  if (a.near?.sure) return yes({ do: 'near', what: a.near.what, asked: w, ...(ahead ? { ahead } : {}) });
  if (!w || w.length < 3 || w.split(' ').every((x) => FILL.has(x))) return null;
  // the words as they were said, for the map: folding has taken its full stops and capitals, which it doesn't need
  return to ? { m: { do: 'place', name: a.text }, sure: false } : w.split(' ').length <= 6 && !CHAT.test(w) ? { m: { do: 'place', name: a.text, bare: true }, sure: false } : null;
}
const WORDS = NEAR.flatMap((k) => k.words.map((w) => [w, k] as const)).sort((a, b) => b[0].length - a[0].length);
const named = (w: string) => NEAR.find((k) => k.words.includes(w))!;
/** One kind of thing and nothing else of any meaning: "is there a toilet around here". Two kinds, or a name beside it, isn't. */
function thing(t: string): Near | null {
  const pad = ` ${t} `;
  for (const [w, k] of [...Object.entries(SAID).map(([w, k]) => [w, named(k)] as const), ...WORDS].sort((a, b) => b[0].length - a[0].length)) {
    if (!pad.includes(` ${w} `)) continue;
    const left = pad.replace(` ${w} `, ' ').trim();
    if (!left || left.split(/\s+/).every((x) => FILL.has(x))) return k;
  }
  return null;
}

/** All the ways the phone heard it, its own favourite first. Something plainly ours in any of them comes before a name in the first. */
export function understand(heard: readonly string[], talk: Talk = { offered: 0 }): Meant | null {
  const all = heard.slice(0, 5).map((h) => one(h, talk));
  const m = (all.find((x) => x?.sure) ?? all.find((x) => x))?.m ?? null;
  if (m?.do !== 'about' && m?.do !== 'fact') return m;
  const name = m.of.name, or = [...new Set(all.flatMap((x) => (name && x && x.m.do === m.do && x.m.of.name && x.m.of.name !== name ? [x.m.of.name] : [])))];
  return or.length ? { ...m, of: { ...m.of, or } } : m;
}

// ——— where a place is, said the way somebody beside them would
export interface Where { at: LonLat; /** which way the car is going, only when it really is */ heading?: number | null; /** the way being followed, and how far along it they are */ route?: { plan: RoutePlan; along: number } | null }
/** Along the way being followed: how many metres on, when the place is right beside it and still to come. */
export function onTheWay(w: Where, p: LonLat, beside = 250): number | null {
  const r = w.route; if (!r) return null;
  const { line } = r.plan.route, a = r.plan.along; let best: { d: number; on: number } | null = null;
  for (let i = 1; i < line.length; i++) {
    if (a[i] < r.along) continue;
    const x = projectToSegment(p, line[i - 1], line[i]), on = a[i - 1] + (a[i] - a[i - 1]) * x.t;
    if (on >= r.along && x.dist <= beside && (!best || x.dist < best.d)) best = { d: x.dist, on };
  }
  return best ? best.on - r.along : null;
}
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const side = (w: Where, p: LonLat): string => {
  const b = bearing(w.at, p);
  if (w.heading == null) return `to the ${COMPASS[Math.round(b / 45) % 8]}`;
  const d = ((b - w.heading + 540) % 360) - 180, by = Math.abs(d);
  return by <= 45 ? 'ahead of you' : by >= 135 ? 'behind you' : `off to your ${d > 0 ? 'right' : 'left'}`;
};
/** Minutes only along the way being followed, where its own timing says so. Otherwise how far it is in a straight line, and which way. */
export function whereSaid(w: Where, p: LonLat): string {
  const on = onTheWay(w, p);
  if (on != null && w.route) { const all = w.route.plan.along.at(-1)! || 1, min = Math.round((w.route.plan.route.duration * on) / all / 60); return `${min < 1 ? 'less than a minute' : `about ${min} ${min === 1 ? 'minute' : 'minutes'}`} ahead, on your way`; }
  const m = haversine(w.at, p);
  return m < 80 ? 'right here' : `${spokenAway(m)} ${side(w, p)}`;
}
/** Nearest first, where turning back counts for more than going on. */
export function effort(w: Where, p: LonLat): number {
  const on = onTheWay(w, p); if (on != null) return on * 0.8;
  const m = haversine(w.at, p), s = w.heading == null ? '' : side(w, p);
  return s === 'behind you' ? m * 2.2 + 3000 : m * (s && s !== 'ahead of you' ? 1.4 : 1.1);
}
/** "One, two and three" */
export const listed = (l: string[]): string => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0] ?? '');
/** Written short, said in full. */
export const aloud = (s: string): string => s.replace(/(\d)\s?km\/h\b/g, '$1 kilometres an hour').replace(/\b1 km\b/g, '1 kilometre').replace(/(\d)\s?km\b/g, '$1 kilometres').replace(/(\d)\s?m\b(?! \w*\.)/g, '$1 metres').replace(/(\d)\s?min\b/g, '$1 minutes').replace(/\b1 h\b/g, '1 hour').replace(/(\d)\s?h\b/g, '$1 hours').replace(/\b4WD\b/g, 'four-wheel drive').replace(/\s*[–—]\s*/g, ', ').replace(/\bCP\b/g, 'Conservation Park');
/** Australia's number is only said in Australia. */
export const ring000 = ([x, y]: LonLat): string => (x > 112.9 && x < 153.7 && y < -10.95 && y > -43.8 ? 'If it’s an emergency, ring triple zero now.' : 'If it’s an emergency, ring the emergency number now.');
