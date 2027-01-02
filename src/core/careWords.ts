/**
 * What has to be heard together. Anything said about the water (a swim, a beach, rock pools, cliffs) carries what we know to be dangerous
 * there, in the same answer, and anything about a walk carries its closure or its danger: the offer to go comes straight after, and
 * somebody may say yes to it. The words are always ones that were written down; what we have no warning for, we don't pretend to know.
 */
const WATER = /\b(swim\w*|beach(es)?|rock ?pools?|wad(e|es|ing)|surf(ing|ers?)?(?! (life|club))|snorkel\w*|paddl(e|es|ing)(?! steamers?)|kayak\w*|div(e|es|ing|ers?)|body ?board\w*|cliffs?|cliff-?tops?|(the|white|golden|of) sand|sandcastles|reefs?|sea caves?)\b/i;
const LAND = /\b(walk(s|ing|ed|ers?)?|hik(e|es|ing)|trails?|tracks?|paths?|boardwalks?|loops?|climb\w*|cliffs?|cliff-?tops?|stairs|steps|lookouts?)\b/i;
/** Brings people to the water itself: what a cliff or a view of the sea doesn't do. */
const INVITES = /\b(swim\w*|beach(es)?|rock ?pools?|wad(e|es|ing)|surf(ing|ers?)?(?! (life|club))|snorkel\w*|paddl(e|es|ing)(?! steamers?)|paddleboard\w*|kayak\w*|canoe\w*|div(e|es|ing|ers?)|body ?board\w*|(the|white|golden|of) sand|sandcastles|reefs?|sea caves?)\b/i;
const SEA = /\b(rips?|hidden gutters|not patrolled|(no|nobody) patrols?|(gets? )?deep suddenly|(strong|tidal) currents?|tidal current|sudden (big )?waves|waves are strong|heavy surf|do not swim|nobody (may|should) swim)\b/i;
const NO_SWIM = /\b(not swimming|rather than swimming|not a (swimming )?beach|swimming (isn.t|no longer)|own risk|jumping off|only at low tide|check (the )?tides|watch the tide|because of the tides)\b/i;
const ROUGH = /\b(slippery|crumbl(y|ing)|keep (away from the (foot|edge|cliffs?)|back(?! from the animals))|cliffs are (soft|wearing)|wearing away|rocks can fall|rockfall|risky|dangerous|no fence|steep drops?|with drops|stay (on the (track|path|boardwalk)|behind)|floods|can flood|badly worn|damaged parts|(for|brown) snakes|washed-out|hot day|experienced (bush)?walkers|trails? (is|are) closed|walks? (close|is closed|are closed))\b/i;
const FIRE = /\b(fire danger|fire ban)\b/i;
export const speaksOfWater = (s: string) => WATER.test(s), speaksOfWalking = (s: string) => LAND.test(s), invitesIn = (s: string) => INVITES.test(s);
export const split = (s: string | null | undefined): string[] => (s ?? '').replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+(?=[A-Z0-9$“‘])/).filter(Boolean).map((x) => (/[.!?]$/.test(x) ? x : `${x}.`));
/** Every warning written down in these words. */
export const warningsIn = (s: string | null | undefined): string[] => split(s).filter((x) => SEA.test(x) || NO_SWIM.test(x) || ROUGH.test(x) || FIRE.test(x));

export interface Cares { /** closed or partly closed today */ closed?: string | null; /** something to take care about today */ today?: string[]; /** every warning written down for the place, wherever it is kept */ written: string[]; /** what the state says of its whole coast, for a place on the sea (services/seaNote.ts) */ sea?: string | null }
/** What `said` may not be said without, and hasn't got. A warning can speak of cliffs or tracks itself, so what it adds is looked at again. */
export function missing(said: string, c: Cares): string[] {
  const add: string[] = [];
  for (;;) { const more = once([said, ...add].join(' '), c); if (!more.length) return add; add.push(...more); }
}
function once(said: string, c: Cares): string[] {
  const sea = c.sea && INVITES.test(said) ? c.sea : null, water = WATER.test(said), land = LAND.test(said); if (!water && !land) return sea && !said.includes(sea) ? [sea] : [];
  const one = (r: RegExp, not?: RegExp) => { const l = c.written.filter((x) => r.test(x) && !not?.test(x)); return l.find((x) => said.includes(x)) ?? l[0]; };
  const dry = land ? [c.closed, c.today?.[0], one(/\b(closed|close)\b/i, FIRE), one(ROUGH, NO_SWIM)] : [];
  // nearly every park shuts on the worst fire days: said with a walk when there is nothing nearer to say about walking there
  if (land && !dry.some(Boolean)) dry.push(one(FIRE));
  return [...new Set([c.closed && water ? c.closed : null, ...dry, ...(water ? [one(SEA) ?? one(NO_SWIM)] : []), sea])].filter((x): x is string => !!x && !said.includes(x));
}
