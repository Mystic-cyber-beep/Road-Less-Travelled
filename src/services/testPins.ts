import { pinAsPlace } from '../core/pins';
import { arrivalFor } from './curation';
import { loadPins } from './pins';
import { leadPhoto } from './placeGallery';

/**
 * For the walkthrough only (app/test-server.tsx): how often a place is saved in the storage, on how many boards, where
 * the drive to it ends, and whose photo it has and from where.
 */
export async function onePin(placeId: string) {
  const s = await loadPins(true);
  const all = s.pins.filter((p) => p.place.id === placeId || p.place.aliases?.includes(placeId)), p = all[0];
  if (!p) return `Pins ${JSON.stringify({ n: 0 })}`;
  const place = pinAsPlace(p), photo = leadPhoto(place);
  return `Pins ${JSON.stringify({ n: all.length, place: p.place.id, name: p.place.name, at: p.place.lonlat, entrance: arrivalFor(place)?.lonlat ?? null, credit: p.credit ?? photo?.credit ?? null, source: photo?.link ?? null,
    boards: s.entries.filter((e) => e.pinId === p.id && s.boards.some((b) => b.id === e.boardId)).length })}`;
}
