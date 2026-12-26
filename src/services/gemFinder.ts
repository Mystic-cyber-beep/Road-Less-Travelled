import { LonLat, haversine } from '../core/geo';
import { DEFAULT_PREFS, cautionsFor, legEstimate } from '../core/outings';
import { Place, THEMED_KINDS, mergeSamePlaces, whyGo } from '../core/places';
import { Verdict } from '../core/verification';
import { Fit, gemFit } from '../core/gemFit';
import { kvGet, kvSet } from '../data/db';
import { asPlace, catalogueIn } from './catalogue';
import { curatedFor, arrivalFor, curatedNear, plannerNote } from './curation';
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

/** How far each time allows (one-way drive, minutes): about a third of the time each way. */
export const GEM_TIMES = [{ min: 60, label: '1 hour' }, { min: 120, label: '2 hours' }, { min: 240, label: 'Half day' }];

const DISMISSED = 'gems:nearby:dismissed';
export const dismissedGems = () => kvGet<string[]>(DISMISSED, []);
export async function dismissGems(ids: string[]) { await kvSet(DISMISSED, [...new Set([...(await dismissedGems()), ...ids])].slice(-300)); }
export async function resetDismissed() { await kvSet(DISMISSED, []); }

export async function gemsNear(here: LonLat, minutes: number, exclude: { ids: Set<string>; visited: LonLat[] }, vehicle: '2wd' | '4wd' = '2wd'): Promise<{ gems: Gem[]; checked: number; unverifiedNearby: number; tooLong: number; fourWd: number }> {
  await loadReports().catch(() => []);
  const maxDrive = Math.max(15, Math.round(minutes / 3));
  const reachKm = Math.min(120, maxDrive * 1.1);
  const pool = mergeSamePlaces([
    ...curatedNear(here, reachKm),
    ...catalogueIn(boxAround(here, reachKm)).map(asPlace),
    ...scenicPlaces().filter((d) => haversine(here, d.lonlat) <= reachKm * 1000),
  ].filter((p) => p.name && !THEMED_KINDS.includes(p.kind)), haversine);
  const out: Gem[] = [];
  let unverifiedNearby = 0, tooLong = 0, fourWd = 0;
  for (const p of pool) {
    const v = verdictFor(p);
    if (v === 'unverified') { unverifiedNearby++; continue; }
    if (v === 'rejected') continue;
    if (exclude.ids.has(p.id) || exclude.visited.some((ll) => haversine(ll, p.lonlat) < 250)) continue;
    const leg = legEstimate(here, p.lonlat);
    if (leg.min > maxDrive || haversine(here, p.lonlat) < 500) continue;
    const cur = curatedFor(p);
    const note = cur ? plannerNote(cur) : null;
    const fit = gemFit({ driveMin: leg.min, routed: false, walkMin: cur?.curation.walk?.min, access: cur?.curation.access, vehicle }, minutes);
    if (!fit.fits) { if (fit.reason === '4wd-only') fourWd++; else tooLong++; continue; }
    const own = arrivalFor(p);
    const arr = own && (vehicle === '4wd' || own.vehicle === '2wd') ? own : null;
    const wd = p.wikidata;
    out.push({
      place: p, verdict: v, km: leg.km, driveMin: leg.min,
      why: cur?.curation.why ?? p.info.description ?? whyGo(p),
      ...(note?.access ? { access: note.access } : {}), ...(note?.walk ? { walk: note.walk } : {}),
      cautions: cautionsFor(p, DEFAULT_PREFS).slice(0, 2),
      fit, ...(arr ? { arrival: { lonlat: arr.lonlat, label: arr.label, source: arr.source } } : {}),
      ...(cur ? { source: { label: `Reviewed for the app (${cur.curation.evidence.map((e) => e.source).slice(0, 2).join('; ')})`, ...(cur.curation.evidence.find((e) => e.ref?.startsWith('http'))?.ref ? { url: cur.curation.evidence.find((e) => e.ref?.startsWith('http'))!.ref } : {}) } }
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
  return { gems: varied, checked: pool.length, unverifiedNearby, tooLong, fourWd };
}
