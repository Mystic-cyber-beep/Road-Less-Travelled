import { idsOf } from '../core/canonical';
import { Place } from '../core/places';

/** A place an official page says is shut until further notice (src/data/closures.json). */
export interface Closure { id: string; name: string; ids: string[]; box?: [number, number, number, number]; open?: string; note: string; page: string; checked: string }

const all = () => (require('../data/closures.json') as { closures: Closure[] }).closures;

/** The closure this place falls under, or null. Closed places stay on the map with the note, but are never suggested. */
export function closureFor(p: Pick<Place, 'id' | 'name' | 'lonlat'> & Partial<Pick<Place, 'aliases'>>): Closure | null {
  const ids = idsOf(p);
  return all().find((c) => c.ids.some((x) => ids.includes(x))) ?? all().find((c) => {
    if (!c.box || !p.lonlat || (c.open && new RegExp(c.open, 'i').test(p.name ?? ''))) return false;
    const [w, s, e, n] = c.box, [x, y] = p.lonlat;
    return x >= w && x <= e && y >= s && y <= n;
  }) ?? null;
}
