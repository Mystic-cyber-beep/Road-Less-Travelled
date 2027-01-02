import { LonLat, haversine } from '../core/geo';
import { DEFAULT_PREFS, cautionsFor, legEstimate, scenicMin } from '../core/outings';
import { openOnArrival } from '../core/hours';
import { Place, THEMED_KINDS, mergeSamePlaces, whyGo } from '../core/places';
import { Verdict } from '../core/verification';
import { Fit, gemFit } from '../core/gemFit';
import { kvGet, kvSet } from '../data/db';
import { asPlace, catalogueIn, catalogueSameAs, visitNote, visitStay, visitWalk } from './catalogue';
import { curatedFor, arrivalFor, curatedNear, plannerNote } from './curation';
import { seaLineFor } from './seaNote';
import { scenicPlaces } from './outings';
import { boxAround } from './places';
import { hasKnownPhoto } from './placeGallery';
import { loadReports } from './placeReports';
import { verdictFor } from './recommend';

/**
 * "Find a hidden gem nearby": we have a couple of hours, where do we go from here? Only places the
 * recommendation gate accepts (verified, or type confirmed by two records), photo-led, with what
 * makes each worth it, how to get in, the walk, caveats and where the facts came from. Works from
 * the bundled, reviewed data, so it works offline. Never padded: few or none is said plainly.
 */
export interface Gem {
  place: Place;
  verdict: Verdict;
  km: number;
  driveMin: number;
  why: string;
  access?: string;
  walk?: string;
  cautions: string[];
  /** the whole outing: drive both ways, walk both ways, time there, buffer */
  fit: Fit;
  /** a reviewed car park or entrance to navigate to; without it, the pin is the place itself */
  arrival?: { lonlat: LonLat; label: string; source: string };
  source?: { label: string; url?: string };
  photo: boolean;
}

/** The time for the whole outing, home again included. */
export const GEM_TIMES = [{ min: 60, label: '1 hour' }, { min: 120, label: '2 hours' }, { min: 240, label: 'Half day' }];

const DISMISSED = 'gems:nearby:dismissed';
export const dismissedGems = () => kvGet<string[]>(DISMISSED, []);
export async function dismissGems(ids: string[]) { await kvSet(DISMISSED, [...new Set([...(await dismissedGems()), ...ids])].slice(-300)); }
export async function resetDismissed() { await kvSet(DISMISSED, []); }

export async function gemsNear(here: LonLat, minutes: number, exclude: { ids: Set<string>; visited: LonLat[]; /** where they are standing counts too: a quick look round is an outing when there's only a quarter of an hour */ hereToo?: boolean }, vehicle: '2wd' | '4wd' = '2wd', now = Date.now()): Promise<{ gems: Gem[]; longer: Gem[]; checked: number; unverifiedNearby: number; fourWd: number; /** all of them, however long they take, the quickest first */ all: Gem[]; /** checked places left out because they've been visited or skipped */ been: number }> {
  await loadReports().catch(() => []);
  // wide enough to offer the nearest checked places when nothing fits; what fits is decided below
  const reachKm = Math.min(120, Math.max(60, minutes * 0.4));
  const pool = mergeSamePlaces([
    ...curatedNear(here, reachKm),
    ...catalogueIn(boxAround(here, reachKm)).map(asPlace),
    ...scenicPlaces().filter((d) => haversine(here, d.lonlat) <= reachKm * 1000),
  ].filter((p) => p.name && !THEMED_KINDS.includes(p.kind)), haversine);
  const out: Gem[] = [], longer: Gem[] = [];
  let unverifiedNearby = 0, fourWd = 0, been = 0;
  for (const p of pool) {
    const v = verdictFor(p);
    if (v === 'unverified') { if (haversine(here, p.lonlat) < 25_000) unverifiedNearby++; continue; }
    if (v === 'rejected') continue;
    if (exclude.ids.has(p.id) || exclude.visited.some((ll) => haversine(ll, p.lonlat) < 250)) { been++; continue; }
    // the drive goes to the checked car park when there is one, which can be well away from the middle of a big park
    const own = arrivalFor(p);
    const arr = own && (vehicle === '4wd' || own.vehicle === '2wd') ? own : null;
    const leg = legEstimate(here, arr?.lonlat ?? p.lonlat);
    // where you already are is no outing, but a scenic drive can start on the doorstep
    // (a place whose official page was read is worth naming even round the corner)
    if (!exclude.hereToo && !p.route && haversine(here, p.lonlat) < (catalogueSameAs(p)?.evidence.pick?.page ? 150 : 500)) continue;
    // they would be setting off now
    if (!openOnArrival(p.info.hours, new Date(now + leg.min * 60_000))) continue;
    const cur = curatedFor(p);
    const note = cur ? plannerNote(cur) : null;
    // a scenic drive: to its start, along the road, and home from where it ends
    const road = p.route ? { driveMin: (leg.min + legEstimate(p.route.to, here).min) / 2, routeMin: scenicMin(p.route.km) } : null;
    const fit = gemFit({ driveMin: leg.min, routed: false, kind: p.kind, ...road, walkMin: cur ? cur.curation.walk?.min : visitWalk(p), stayMin: cur ? undefined : visitStay(p), access: cur?.curation.access ?? (own?.vehicle === '4wd' ? '4WD only' : undefined), vehicle }, minutes);
    if (fit.reason === '4wd-only') { fourWd++; continue; }
    const visit = note?.access ?? visitNote(p);
    const wd = p.wikidata;
    (fit.fits ? out : longer).push({
      place: p, verdict: v, km: leg.km, driveMin: leg.min,
      why: cur?.curation.why ?? p.info.description ?? whyGo(p),
      ...(visit ? { access: visit } : {}), ...(note?.walk ? { walk: note.walk } : {}),
      cautions: [seaLineFor(p), ...cautionsFor(p, DEFAULT_PREFS).filter((c) => c !== `Access: ${visit}`).slice(0, 2)].filter((x): x is string => !!x),
      fit, ...(arr ? { arrival: { lonlat: arr.lonlat, label: arr.label, source: arr.source } } : {}),
      ...(cur ? { source: { label: `Reviewed for the app (${cur.curation.evidence.map((e) => e.source).slice(0, 2).join('; ')})`, ...(cur.curation.evidence.find((e) => e.ref?.startsWith('http'))?.ref ? { url: cur.curation.evidence.find((e) => e.ref?.startsWith('http'))!.ref } : {}) } }
        : catalogueSameAs(p)?.evidence.pick?.page ? { source: { label: 'The place’s official page', url: catalogueSameAs(p)!.evidence.pick!.page! } }
        : wd ? { source: { label: `OpenStreetMap and Wikidata ${wd}`, url: `https://www.wikidata.org/wiki/${wd}` } } : {}),
      photo: hasKnownPhoto(p) || !!cur,
    });
  }
  // verified first, then a photo, then variety of kinds and closeness
  out.sort((a, b) => (a.verdict === 'verified' ? 0 : 1) - (b.verdict === 'verified' ? 0 : 1) || Number(b.photo) - Number(a.photo) || a.driveMin - b.driveMin);
  const varied: Gem[] = [];
  for (const g of out) {
    if (varied.length >= 12) break;
    if (varied.filter((x) => x.place.kind === g.place.kind).length >= 2 && out.some((o) => !varied.includes(o) && !varied.some((v) => v.place.kind === o.place.kind))) continue;
    varied.push(g);
  }
  longer.sort((a, b) => a.fit.totalMin - b.fit.totalMin);
  const all = [...out, ...longer].sort((a, b) => a.fit.totalMin - b.fit.totalMin);
  return { gems: varied, longer: longer.slice(0, 3), checked: pool.length, unverifiedNearby, fourWd, been, all };
}
