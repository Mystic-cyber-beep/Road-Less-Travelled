/**
 * What could change whether somebody should go, out of everything written about a place: gravel or four-wheel-drive roads,
 * tides, no reception, edges, fees, last entry and the like. It is seen in a plan's list without a tap; the full words are
 * on the stop's own page. The words are only ever the source's own, or a plain name for what they say: nothing is guessed.
 */
export interface StopWarning { icon: 'car-outline' | 'water-outline' | 'cellular-outline' | 'warning-outline' | 'cash-outline' | 'time-outline'; text: string }
type Rule = { icon: StopWarning['icon']; find: RegExp; not?: RegExp; name: string | ((clause: string) => string) };

const up = (x: string) => x[0].toUpperCase() + x.slice(1), low = (x: string) => (/^[A-Z][a-z]/.test(x) ? x[0].toLowerCase() + x.slice(1) : x);
const MONEY = /(NZ|US|A)?[$£€]\s?\d+(?:[.,]\d+)*|\b\d+ (DH|MAD|EGP)\b/, LAST = /\blast (entry|tickets?|start)\b[^.;,]*?\d[\d:.]*\s?(am|pm)\b/i;

/** The ones that matter most come first: the first has the icon. */
const RULES: Rule[] = [
  { icon: 'warning-outline', find: /\b(back from|away from|stay on|high|crumbly|undercut|not fenced|unfenced|no rail\w*|keep children)\b.*\b(cliffs?|edges?|edge)\b|\bcliffs?\b.*\b(crumbly|undercut|not fenced|unfenced|keep|stay|children)\b|\b(steep|sheer) drops?\b|\bwith drops\b/i, name: 'Keep back from the edge' },
  { icon: 'warning-outline', find: /\brock ?falls?\b/i, name: 'Rocks can fall' },
  { icon: 'warning-outline', find: /\b(children close|on to children|carry small children)\b/i, name: 'Keep children close' },
  { icon: 'water-outline', find: /\b(rips?|not a swimming beach|not to swim|big surf|heavy surf|big waves|strong currents?|waves are strong|sudden waves|deep suddenly|dangerous coast)\b/i, name: 'Dangerous water' },
  { icon: 'water-outline', find: /\b(unpatrolled|not patrolled|no patrols?)\b/i, name: 'Nobody patrols the beach' },
  { icon: 'water-outline', find: /\b(tides?|tidal)\b/i, name: 'Check the tide' },
  { icon: 'water-outline', find: /\b(floods?|flooding|waves can break)\b/i, not: /\bflood level|marker\b/i, name: (c) => (/waves/i.test(c) ? 'Waves can break over the road' : 'Can flood') },
  { icon: 'water-outline', find: /\b(do not|don’t) go (during|in|just after|after)\b.*\brain\b/i, name: 'Not after heavy rain' },
  { icon: 'car-outline', find: /\b(four[- ]wheel[- ]drives?|4wd|4x4)\b/i, not: /\b(no need|not needed|don’t need|do not need|drives use the sand)\b/i, name: (c) => (/otherwise/i.test(c) ? 'Four-wheel drive when it’s wet' : /\bonly\b/i.test(c) && !/\b(many|some)\b/i.test(c) ? 'Four-wheel drive only' : 'Four-wheel drive for some of it') },
  { icon: 'car-outline', find: /\b(high[- ]clearance|unsuitable for ordinary cars|not suit(able for)? (2wd|large campervans|large buses|caravans?|ordinary cars))\b/i, name: 'Not for every car' },
  { icon: 'car-outline', find: /\b(turns?|get|gets) boggy|boggy (in|after) rain\b/i, name: 'Boggy after rain' },
  { icon: 'car-outline', find: /\b(unsealed|gravel|dirt|unpaved)\b/i, not: /\b(no|not|isn’t) (unsealed|gravel)\b|\b(gravel|unpaved|unsealed|dirt) (car parks?|parking|paths?|walking)\b/i, name: (c) => (/treat it|doesn’t say|confirm|may be/i.test(c) ? 'The road may be unsealed' : /side roads|\b(last|short|some|parts?)\b|bitumen/i.test(c) ? 'Some unsealed road' : 'Unsealed road') },
  { icon: 'car-outline', find: /\bsurface not checked|\bdoesn’t (say|give) (what )?the (road )?surface/i, name: 'Road surface not checked' },
  { icon: 'car-outline', find: /\b(chains|avalanche)\b|\b(closed|closes|shuts?|shut) in winter\b/i, name: (c) => (/parts/i.test(c) ? 'Parts are closed in winter' : 'Can close in winter') },
  { icon: 'car-outline', find: /\b(no fuel|fuel up)\b/i, name: 'Fill up first' },
  { icon: 'car-outline', find: /\bnarrow\b/i, not: /\b(paths?|beach|tracks?|side|steps)\b/i, name: 'Narrow road' },
  { icon: 'cellular-outline', find: /\b(no|little|poor|patchy|limited)( mobile| phone)? (reception|signal|coverage)\b/i, name: (c) => (/\bno( mobile| phone)? (rec|sig|cov)/i.test(c) ? 'No phone reception' : 'Little phone reception') },
  { icon: 'warning-outline', find: /\b(steep(ly)?|slippery|experienced walkers|bushwalking experience|uneven)\b/i, not: /\bhow steep\b/i, name: (c) => [/experience/i.test(c) && 'For experienced walkers', /steep/i.test(c) && 'Steep', /slippery/i.test(c) && 'Slippery', /uneven/i.test(c) && 'Uneven ground'].filter(Boolean).map((x, i) => (i ? low(x as string) : x)).join(', ') },
  { icon: 'time-outline', find: /\blast (entry|tickets?|start)\b/i, name: (c) => up(c.match(LAST)?.[0] ?? 'Has a last entry time') },
  { icon: 'time-outline', find: /\bgates? (close|shut|are locked|is locked|are shut)|\bcar park(, | is |\b.*, )locked\b/i, name: (c) => (/car park/i.test(c) ? 'The car park is locked at night' : 'The gate is locked at night') },
  { icon: 'time-outline', find: /\b(set times|by appointment|must book|bookings? (essential|required|needed)|book (ahead|first|or|a time)|online first)\b/i, name: (c) => (/appointment/i.test(c) ? 'By appointment at some times' : 'Set times: check or book first') },
  { icon: 'cash-outline', find: new RegExp(`\\b(fees?|toll|entry costs?|admission|park charges|parking is (paid|timed)|street parking is paid|parking has been paid|paid (parking|entry|car park)|ticketed|with a ticket|ticket for|ticket covers)\\b|${MONEY.source}`, 'i'),
    not: /\bseparate toll road\b|\brelease fee\b|\b(no|without a)\b[^,:]*\b(fees?|toll|admission|ticket)\b/i,
    name: (c) => { const cost = c.match(MONEY)?.[0]; return /\btoll\b/i.test(c) ? 'Toll road' : /park charges|park(ing)?\b.*\bpaid|paid (parking|car park)|parking fee/i.test(c) ? 'Paid parking' : cost ? `Costs ${cost}` : /may apply|may be/i.test(c) ? 'There may be a fee' : 'Entry fee'; } },
];

const sentences = (s: string) => s.split(/(?<=[.!?])\s+|;\s+/).map((x) => x.trim()).filter(Boolean);
const bare = (s: string) => s.replace(/[.\s]+$/, '');
const SHORT = 46;

/** One line for the list, or null when nothing written here could change a mind: the three that matter most, and how many more there are. */
export function stopWarning(texts: (string | null | undefined)[]): StopWarning | null {
  const lines = [...new Set(texts.filter((x): x is string => !!x).flatMap(sentences))], hits: { rule: Rule; clause: string; name: string }[] = [];
  for (const rule of RULES) {
    const clause = lines.find((c) => rule.find.test(c) && !rule.not?.test(c));
    if (!clause) continue;
    const name = typeof rule.name === 'string' ? rule.name : rule.name(clause);
    if (name === 'Nobody patrols the beach' && hits.some((h) => h.name === 'Dangerous water')) continue; // the worse of the two says it
    if (!hits.some((h) => h.name === name || (/unsealed|surface/.test(h.name) && /unsealed|surface/.test(name)))) hits.push({ rule, clause, name });
  }
  if (!hits.length) return null;
  const said = bare(hits[0].clause);
  if (hits.length === 1 && said.length <= SHORT) return { icon: hits[0].rule.icon, text: up(said) };
  return { icon: hits[0].rule.icon, text: hits.slice(0, 3).map((h, i) => (i ? low(h.name) : h.name)).join(', ') + (hits.length > 3 ? `, and ${hits.length - 3} more` : '') };
}
