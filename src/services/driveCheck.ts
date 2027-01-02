import { AppState } from 'react-native';
import { LonLat, bearing, bearingDiff, haversine } from '../core/geo';
import { nextJunction, phoneWaySlowly } from '../core/phoneRoute';
import { gently } from '../core/slices';
import { breather } from './pauses';
import { sumTook } from './trace';
import { keptRoads } from './phoneRoutes';
import { roadAnswers } from './roadData';
import { guidance, subscribeGuidance } from './guidance';
import { RoutePlan } from '../core/navigation';

/**
 * Walkthrough builds only (EXPO_PUBLIC_SAMPLE_DATA; tools/live-test/flows/22-directions.yaml). Tells the made-up
 * phone's driver, a program on the same computer, which way this app says to go, so it can drive that way and,
 * once, a wrong one; and what the app showed and said on the way. Never in any other build, and only ever to
 * the computer it is plugged into.
 */
const TO = 'http://localhost:8788/nav-told';
const nowMs = () => Date.now();
/** Each message has a name of its own: one sent again, because the answer was slow, counts once (tools/live-test/pretendCar.ts). */
const opened = nowMs().toString(36); let told = 0;
let queue: object[] = [], busy = false, watching: (() => void) | null = null;
function tell(what: string, more: object = {}) { queue.push({ id: `${opened}-${++told}`, what, t: nowMs(), front: AppState.currentState === 'active', ...more }); if (queue.length > 2000) queue.shift(); send(); }
async function send() {
  if (busy || !queue.length) return;
  busy = true;
  const some = queue.slice(0, 50), stop = new AbortController(), id = setTimeout(() => stop.abort(), 4000);
  try { await fetch(TO, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(some), signal: stop.signal }); queue = queue.slice(some.length); } catch { /* it goes with the next */ }
  finally { clearTimeout(id); busy = false; }
  if (queue.length > 0) setTimeout(send, 500);
}

/** How long a route took: getting the road map, then working it out. */
export const timed = (x: { download: number; work: number; again: boolean; km: number }) => tell('timed', x);

/** No route in time: what the person was told and offered, and how the road servers had answered. */
export const noRoute = (x: { why: string; got: number; of: number; waited: number; offered: string[] }) => tell('no-route', { ...x, answers: roadAnswers.slice() });

/** What the phone's voice did with one line: how it ended, where it came out, and how long it took. Written in server.txt. */
export const spoke = (x: { text: string; at: string; chosen: string | null; ms: number; said: object; state: object | null }) => tell('voice', x);

/** Pictures a second the app itself is drawing, and the longest it went without answering, while directions run. */
let frames = 0, since = 0, longest = 0, lastFrame = 0, counting = false;
function count() { if (!counting) return; const n = nowMs(); if (lastFrame) longest = Math.max(longest, n - lastFrame); lastFrame = n; frames++; requestAnimationFrame(count); }
const pace = () => { const n = nowMs(), s = (n - since) / 1000, r = { fps: s > 0 ? Math.round(frames / s) : 0, longest }; since = n; frames = 0; longest = 0; return r; };

/** Along the way: places to go wrong. A side road, and where it goes for the next few hundred metres. Looked for in small pieces: this is the test's own work, and it held the app up for most of a second seven times over (run 119). */
export async function wrongWays(p: RoutePlan, most = 8): Promise<{ at: number; line: LonLat[] }[]> {
  const g = keptRoads();
  if (!g) return [];
  const out: { at: number; line: LonLat[] }[] = [], { line } = p.route, end = p.along[p.along.length - 1];
  const spot = (m: number) => { const i = Math.max(1, p.along.findIndex((x) => x >= m)); return { at: line[i - 1], head: bearing(line[i - 1], line[i]), along: p.along[i - 1] }; };
  const rest = breather(), away = (q: LonLat) => { let m = Infinity; for (const x of line) m = Math.min(m, haversine(x, q)); return m; };
  const close = async (w: LonLat[]) => { let n = 0; for (const q of w) { if (away(q) < 25) n++; await rest(); } return n; };
  for (let m = 400; m < end - 1500 && out.length < most; m += 500) {
    const s = spot(m), j = nextJunction(g, s.at, s.head, { after: 20 });
    await rest();
    if (!j || j.away > 400) continue;
    const i = line.findIndex((x) => haversine(x, j.at) < 3);
    if (i < 1 || i + 1 >= line.length) continue;
    const on = bearing(line[i], line[i + 1]);
    for (const c of j.choices.filter((x) => bearingDiff(x.heading, on) > 50)) {
      const r = (c.heading * Math.PI) / 180, far: LonLat = [j.at[0] + (Math.sin(r) * 450) / (111_320 * Math.cos((j.at[1] * Math.PI) / 180)), j.at[1] + (Math.cos(r) * 450) / 111_320];
      const way = await gently(phoneWaySlowly(g, j.at, far, { heading: c.heading }), rest);
      if (!way || way.distance < 300 || way.distance > 1200 || away(way.line[way.line.length - 1]) < 150 || await close(way.line) > 3) continue;
      out.push({ at: p.along[i], line: way.line }); break;
    }
  }
  return out;
}

/** What the guide's map is drawing: leaning back behind the car, and the street lights that have come on. */
let leaning = false, lamps = 0;
export const guideShown = (lean: boolean, n: number) => { leaning = lean; lamps = n; };

export function followAlong() {
  watching?.();
  counting = true; since = nowMs(); lastFrame = 0; frames = 0; longest = 0; requestAnimationFrame(count);
  let plan: RoutePlan | null = null, lines = 0, shown = '', at = 0;
  watching = subscribeGuidance(() => {
    const g = guidance();
    if (!g) { counting = false; tell('ended'); watching?.(); watching = null; return; }
    if (g.plan !== plan) {
      const first = !plan, now = (plan = g.plan);
      tell('route', { first, line: now.route.line.map((x) => [+x[0].toFixed(6), +x[1].toFixed(6)]), metres: Math.round(now.route.distance), steps: now.route.steps.length });
      if (first) wrongWays(now).then((ways) => tell('wrong-ways', { ways }), (e) => tell('wrong-ways', { ways: [], why: String(e) }));
    }
    if (g.lines !== lines) { lines = g.lines; tell('said', { line: g.line }); }
    const s = `${g.view.phase} ${g.again} ${g.moving}`;
    if (s !== shown || nowMs() - at > 2000) { shown = s; at = nowMs(); tell('is', { phase: g.view.phase, again: g.again, moving: g.moving, along: Math.round(g.nav.along), left: Math.round(g.view.left), gps: g.view.gps, lean: leaning, lamps, sum: sumTook(), ...pace() }); }
  });
}
