import { TripRow, worthACard } from './tripCard';

/** A finished trip that could be a postcard, and when it was last asked about. */
export interface Offer { trip: string; end: number }
export const OFFER_FOR = 6 * 3600_000;
/**
 * "Make a postcard of it?", once for a trip, soon after it is saved. Never while anything is being recorded or the phone is moving
 * like a car, never for a trip somebody has already been asked about (or an earlier one), and never for a work trip.
 */
export function offerFor(o: { trips: (TripRow & { id: string; photos: number })[]; asked: number; now: number; recording: boolean; driving: boolean }): Offer | null {
  if (o.recording || o.driving) return null;
  const [j] = [...o.trips].filter((t) => t.ended_at).sort((a, b) => b.ended_at! - a.ended_at!); // only the last one: nobody wants a queue of these
  if (!j || j.status !== 'complete' || j.ended_at! <= o.asked || o.now - j.ended_at! > OFFER_FOR || j.ended_at! > o.now + 60_000) return null;
  return worthACard(j, j.photos) ? { trip: j.id, end: j.ended_at! } : null;
}
