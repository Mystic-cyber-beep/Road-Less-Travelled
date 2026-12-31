import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { watchGoing } from '../services/whereNow';

/**
 * For a page that fills the screen and may have come up by itself: is the phone going faster than a stroll, recorded or not? Then it gives way,
 * until they are known to be standing again. The phone's position is asked for only while the page is open and in front.
 */
export function useGoing(): boolean {
  const front = useIsFocused(), [awake, setAwake] = useState(AppState.currentState === 'active'), [going, setGoing] = useState(false);
  useEffect(() => { const a = AppState.addEventListener('change', (x) => setAwake(x === 'active')); return () => a.remove(); }, []);
  useEffect(() => { if (!front || !awake) return; setGoing(false); return watchGoing(setGoing); }, [front, awake]);
  return going;
}
