/**
 * Which of the phone's voices are worth offering for the spoken directions. Pure. The phone's own list is long and full of codes: here are
 * a few, in English (the words are), the best ones first, and only those that speak without reception.
 */
export interface PhoneVoice { identifier: string; name: string; language: string; quality?: string; /** the web says when a voice is made by a server */ localService?: boolean }
export interface VoiceChoice { id: string; /** "Karen", or "Australian 1" where the phone has only a code */ title: string; /** "Australian", when the title doesn't say it */ sub?: string }

const ACCENTS: [region: string, accent: string][] = [['AU', 'Australian'], ['GB', 'British'], ['US', 'American'], ['IE', 'Irish'], ['NZ', 'New Zealand'], ['ZA', 'South African'], ['IN', 'Indian'], ['CA', 'Canadian'], ['NG', 'Nigerian'], ['KE', 'Kenyan'], ['SG', 'Singaporean'], ['PH', 'Filipino'], ['HK', 'Hong Kong']];
const LONG: Record<string, string> = { AUS: 'AU', GBR: 'GB', USA: 'US', IRL: 'IE', NZL: 'NZ', ZAF: 'ZA', IND: 'IN', CAN: 'CA', NGA: 'NG', KEN: 'KE', SGP: 'SG', PHL: 'PH', HKG: 'HK', UK: 'GB' };
/** An iPhone's old joke voices (Bubbles, Bad News), its robot ones, and Siri's, which other apps can't count on. */
const LEFT_OUT = /^com\.apple\.(speech\.synthesis\.voice|eloquence)\.|siri/i;
/** Android: made on a server, or only another name for the one it would use anyway. */
const NO_USE = /[-_](network|language)$/i;
const MOST = 10;

interface One { id: string; name: string | null; rank: number; region: string; best: number; who: string | null; title: string }
function read(v: PhoneVoice): One | null {
  if (typeof v?.identifier !== 'string' || typeof v.language !== 'string' || !v.identifier) return null;
  const [lang, ...rest] = v.language.split(/[-_]/), part = rest.find((x) => /^[a-z]{2,3}$/i.test(x))?.toUpperCase() ?? '', region = LONG[part] ?? part;
  if (!/^(en|eng)$/i.test(lang) || LEFT_OUT.test(v.identifier) || NO_USE.test(v.identifier) || v.localService === false) return null;
  const said = (v.name ?? '').replace(/\s*\((enhanced|premium)\)\s*$/i, '').trim(), code = !said || v.name === v.identifier || /^[a-z]{2,3}[-_]/i.test(said), at = ACCENTS.findIndex((a) => a[0] === region);
  return {
    id: v.identifier, name: code ? null : said, region, rank: at < 0 ? ACCENTS.length : at, title: '',
    best: /premium/i.test(`${v.identifier} ${v.name}`) ? 3 : v.quality === 'Enhanced' ? 2 : /super-compact/i.test(v.identifier) ? 0 : 1,
    who: /\bfemale\b/i.test(said) ? 'woman' : /\bmale\b/i.test(said) ? 'man' : null,
  };
}
const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** A handful: three of the first accent, two each of the next two, one of each other. `mine`, the one chosen, is always among them. */
export function pickVoices(list: readonly PhoneVoice[], mine?: string | null): VoiceChoice[] {
  const all = new Map<string, One>();
  for (const v of list) { const o = read(v); if (!o) continue; const key = o.name ? `${o.region}:${o.name}` : o.id, had = all.get(key); if (!had || o.best > had.best || (o.best === had.best && o.id === mine)) all.set(key, o); }
  const ones = [...all.values()].sort((a, b) => a.rank - b.rank || order(a.region, b.region) || order(a.id, b.id)), accent = (o: One) => ACCENTS[o.rank]?.[1] ?? 'English';
  // numbered before any are left out, so "Australian 2" is the same voice whatever is chosen
  const count = new Map<string, number>(), coded = ones.filter((o) => !o.name);
  for (const o of coded) { const a = accent(o), n = (count.get(a) ?? 0) + 1; count.set(a, n); o.title = coded.filter((x) => accent(x) === a).length > 1 ? `${a} ${n}` : a; }
  ones.sort((a, b) => a.rank - b.rank || b.best - a.best || order(a.name ?? '', b.name ?? '') || order(a.id, b.id));
  const taken = new Map<string, number>(), few: One[] = [];
  for (const o of ones) {
    const a = accent(o), n = taken.get(a) ?? 0; taken.set(a, n + 1);
    if (n < ([3, 2, 2][[...taken.keys()].indexOf(a)] ?? 1) && few.length < MOST) few.push(o);
  }
  const own = ones.find((o) => o.id === mine);
  if (own && !few.includes(own)) { if (few.length === MOST) few.pop(); few.push(own); few.sort((a, b) => ones.indexOf(a) - ones.indexOf(b)); }
  return few.map((o) => { const sub = [o.name ? accent(o) : null, o.who].filter(Boolean).join(', '); return { id: o.id, title: o.name ?? o.title, ...(sub ? { sub } : {}) }; });
}
