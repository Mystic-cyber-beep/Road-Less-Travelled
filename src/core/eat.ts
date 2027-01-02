import { dayState } from './hours';

/**
 * Where somebody can eat, by what the map says of each place. Worked out on the phone. What the map says is a fact about the
 * map, never a promise: nothing here is called safe, and a place that says nothing is never counted as one that can.
 */
export type Diet = 'vegan' | 'vegetarian' | 'gluten_free' | 'dairy_free' | 'nuts';
export const DIETS: Record<Diet, { label: string }> = {
  vegan: { label: 'Vegan' }, vegetarian: { label: 'Vegetarian' }, gluten_free: { label: 'Gluten-free' }, dairy_free: { label: 'Dairy-free' }, nuts: { label: 'No nuts' },
};
/**
 * A nut allergy can kill, and the map can't be trusted with it. No tag is read for it, no place ever counts as one that can, and
 * no place is ever said to be fine for it: it is always "ask them".
 */
export const NUTS = 'The map doesn’t know about nuts. Always ask them.';
/** The needs the map can say anything about. */
export const mapNeeds = (l: readonly Diet[]): Diet[] => l.filter((d) => d !== 'nuts');
export const DIET_IDS = Object.keys(DIETS) as Diet[];
/** What was kept or brought back, as a list of needs we know, each once. */
export const dietList = (x: unknown): Diet[] => (Array.isArray(x) ? DIET_IDS.filter((d) => x.includes(d)) : []);
/** "vegan and gluten-free" */
export function dietWords(l: Diet[]): string {
  const w = DIET_IDS.filter((d) => l.includes(d)).map((d) => DIETS[d].label.toLowerCase());
  return w.length > 1 ? `${w.slice(0, -1).join(', ')} and ${w[w.length - 1]}` : w[0] ?? '';
}

/** Lactose-free is kept as its own word: it can still be milk, so it is never taken for dairy-free. */
export type DietTags = Partial<Record<Exclude<Diet, 'nuts'> | 'lactose_free', string>>;
export const DIET_TAGS = ['vegan', 'vegetarian', 'gluten_free', 'dairy_free', 'lactose_free'] as const;
/** Only the words the map agrees on; anything else there is as good as nothing said. */
export function dietTags(tags: Record<string, string>): DietTags | undefined {
  const out: DietTags = {};
  for (const d of DIET_TAGS) { const v = (tags[`diet:${d}`] ?? '').trim().toLowerCase(); if (/^(yes|only|limited|no)$/.test(v)) out[d] = v; }
  return Object.keys(out).length ? out : undefined;
}
const has = (v: string | undefined) => v === 'yes' || v === 'only' || v === 'limited';
/** The word that counts for one need. Vegan food has no meat and no dairy, so it stands for both where nothing is said of them. */
function word(tags: DietTags | undefined, d: Diet): string | undefined {
  if (d === 'nuts') return undefined;
  const v = tags?.[d];
  return d === 'vegetarian' ? (has(v) || !has(tags?.vegan) ? v : tags!.vegan) : d === 'dairy_free' ? v ?? (has(tags?.vegan) ? tags!.vegan : undefined) : v;
}
/** One need: the map says it can, says it can't, or doesn't say. Nowhere with no vegetarian food has vegan. Nuts: never said. */
export function can(tags: DietTags | undefined, d: Diet): 'yes' | 'no' | 'unsaid' {
  const v = word(tags, d);
  if (has(v)) return 'yes';
  return v === 'no' || (d === 'vegan' && tags?.vegetarian === 'no') ? 'no' : 'unsaid';
}
/** All of somebody's needs at once: every one has to be said. One "no" is a no. */
export function canAll(tags: DietTags | undefined, needs: readonly Diet[]): 'yes' | 'no' | 'unsaid' {
  const all = needs.map((d) => can(tags, d));
  return all.includes('no') ? 'no' : all.every((x) => x === 'yes') ? 'yes' : 'unsaid';
}

/** What a place to eat is known to be. */
export interface Eats { is: string; diet?: DietTags; hours?: string; phone?: string; web?: string; /** the map has no name for it */ unnamed?: true }
const IS: Record<string, string> = { cafe: 'Café', restaurant: 'Restaurant', fast_food: 'Takeaway', pub: 'Pub', bar: 'Bar', ice_cream: 'Ice cream', bakery: 'Bakery' };
export function eatsOf(tags: Record<string, string>): Eats {
  const diet = dietTags(tags), phone = (tags.phone ?? tags['contact:phone'] ?? tags['contact:mobile'] ?? '').split(/[;,]/)[0].trim(), web = (tags.website ?? tags['contact:website'] ?? '').split(';')[0].trim();
  return {
    is: IS[tags.amenity] ?? IS[tags.shop] ?? 'Place to eat', ...(diet ? { diet } : {}), ...(tags.opening_hours ? { hours: tags.opening_hours.slice(0, 200) } : {}),
    ...(phone.replace(/\D/g, '').length >= 3 ? { phone: phone.slice(0, 40) } : {}), ...(/^https?:\/\/\S+$/i.test(web) && web.length < 300 ? { web } : {}),
  };
}

/** Open at this very moment, by hours we can read with confidence. Anything else is unknown, and nothing is said. */
export function openNow(hours: string | undefined, at: Date): { state: 'open' | 'closed' | 'unknown'; until?: string } {
  const today = dayState(hours, at), before = dayState(hours, new Date(at.getFullYear(), at.getMonth(), at.getDate() - 1, 12));
  if (today.state === 'unknown' || before.state === 'unknown') return { state: 'unknown' };
  if (hours!.trim() === '24/7') return { state: 'open' };
  const now = at.getHours() * 60 + at.getMinutes(), spans = (times?: string) => (times ?? '').split(',').filter((x) => /\d/.test(x)).map((x) => {
    const [a, b] = x.replace('+', '').split('-').map((t) => { const [h, m] = t.trim().split(':').map(Number); return h * 60 + m; });
    return { a, b: b <= a ? b + 1440 : b, more: x.includes('+') };
  });
  const clock = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  let perhaps = false;
  // last night's may still be going
  for (const [l, t] of [[spans(today.times), now], [spans(before.times), now + 1440]] as const) for (const s of l) {
    if (t >= s.a && t < s.b) return { state: 'open', until: clock(s.b) };
    if (s.more && t >= s.b && t < s.b + 360) perhaps = true; // "until late"
  }
  return { state: perhaps ? 'unknown' : 'closed' };
}
const TELL_HOURS = 300_000;
/** The line under a place: what it is, where, and whether it is open now when that is known. Far away the clock may be another one, so nothing is said. */
export function eatLine(e: Eats, address: string, away: number | null, at: Date): string {
  const now = away != null && away < TELL_HOURS ? openNow(e.hours, at) : { state: 'unknown' as const };
  return [e.is, address, now.state === 'open' ? `Open now${'until' in now && now.until ? ` until ${now.until}` : ''} by the map` : now.state === 'closed' ? 'Closed now by the map' : ''].filter(Boolean).join(' · ');
}
/** What the map says for somebody's needs, one place at a time. `brief`: only what the heading over the list doesn't say already. */
export function dietLine(tags: DietTags | undefined, all: readonly Diet[], brief?: boolean): string {
  const needs = mapNeeds(all), said = needs.filter((d) => can(tags, d) === 'yes'), not = needs.filter((d) => can(tags, d) === 'unsaid');
  const few = said.some((d) => word(tags, d) === 'limited'), lactose = not.includes('dairy_free') && has(tags?.lactose_free);
  const line = !needs.length || (brief && (not.length ? !said.length && !lactose : !few)) ? ''
    : !not.length ? `Says it has ${dietWords(said)} food${few ? ', not much of it' : ''}`
    : `${said.length ? `Says ${dietWords(said)}. ` : ''}Doesn’t say ${dietWords(not)}${lactose ? '. Says lactose-free, which can still be milk' : ''}`;
  return [line, all.includes('nuts') ? 'Ask them about nuts' : ''].filter(Boolean).join('. ');
}
export const KITCHEN = 'Gluten-free options may share a kitchen.';
/** The list for somebody with food needs is in parts, each under its own words: never one mixed in with another. */
export type EatPart = 'can' | 'nuts' | 'ask' | 'named';
export function partHead(p: EatPart, needs: readonly Diet[]): string {
  const food = dietWords(mapNeeds(needs));
  if (p === 'nuts') return `Say ${food}. Ask about nuts`;
  return p === 'can' ? `Say they have ${food} food` : p === 'named' ? 'Called that' : food ? 'Don’t say. Ring first' : 'Ask them about nuts';
}
