import { newMetres } from './newRoad';
import { isMixed, outingsOf } from './oneOuting';
import { TripRow, worthACard } from './tripCard';

/** A finished trip that could be a postcard, and when it was last asked about. */
export interface Offer { trip: string; end: number }
export const OFFER_FOR = 6 * 3600_000;
/** A trip that had to wait for reception is still asked about, but not one from long ago. */
export const OFFER_WITHIN = 7 * 86400_000;
/**
 * "Make a postcard of it?", once for a trip, soon after it is saved. Never while anything is being recorded or the phone is moving
 * like a car, never for a trip somebody has already been asked about (or an earlier one), and never for a work trip.
 */
export function offerFor(o: { trips: (TripRow & { id: string; photos: number; started_at?: number; /** when it was last worked through: well after the trip when there was no reception */ ready?: number | null })[]; asked: number; now: number; recording: boolean; driving: boolean }): Offer | null {
  if (o.recording || o.driving) return null;
  const done = o.trips.filter((t) => t.ended_at).sort((a, b) => b.ended_at! - a.ended_at!), j = done[0]; // only the last one: nobody wants a queue of these
  if (!j || j.status !== 'complete' || j.ended_at! <= o.asked || o.now - Math.max(j.ended_at!, j.ready ?? 0) > OFFER_FOR || o.now - j.ended_at! > OFFER_WITHIN || j.ended_at! > o.now + 60_000) return null;
  // out, a walk, and home again is one thing to them: the card is of the part with the most new road
  const last = j.started_at != null ? outingsOf(done as (typeof j & { started_at: number })[]).pop()! : [j], all = isMixed(last) ? last : [j];
  if (all.some((t) => t.status !== 'complete')) return null;
  const best = all.filter((t) => t.ended_at! > o.asked && worthACard(t, t.photos)).sort((a, b) => newMetres(b) - newMetres(a))[0];
  return best ? { trip: best.id, end: j.ended_at! } : null;
}
