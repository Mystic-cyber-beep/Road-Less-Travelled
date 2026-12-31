import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import type { LonLat } from '../core/geo';
import { mapState } from '../state/mapState';
import { lastKnownPlace } from './exploreActions';

/** Where you are, or where the phone last knew it was: how far each place is starts from there. */
export function useHereOrLast(): LonLat | null {
  const [at, setAt] = useState<LonLat | null>(mapState.userPos);
  useFocusEffect(useCallback(() => { let on = true; if (mapState.userPos) setAt(mapState.userPos); else lastKnownPlace().then((p) => { if (on && p) setAt(p); }).catch(() => {}); return () => { on = false; }; }, []));
  return at;
}
