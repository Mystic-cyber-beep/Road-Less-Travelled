import { router, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useMoving } from '../hooks/useDriverLocked';
import { TRACING } from '../services/trace';
import { lightHere } from '../services/tripLight';
import { store, useApp } from '../state/store';

/** The walkthroughs start on Home dozens of times with a trip just saved: there it opens by itself only when one asks for it. */
let on = !TRACING;
export const lightsByThemselves = (x: boolean) => { on = x; };
/** An outing that saved itself lights up the next time they open the app after it, on Home, standing still where it ended: once for all of it. */
export function LightUp() {
  const home = usePathname() === '/', recording = useApp((s) => !!s.recording), driving = useMoving(), [front, setFront] = useState(0);
  useEffect(() => { const a = AppState.addEventListener('change', (x) => { if (x === 'active') setFront((n) => n + 1); }); return () => a.remove(); }, []);
  useEffect(() => {
    if (!on || !home || recording || driving) return;
    let here = true, ask: ReturnType<typeof lightHere> | null = null;
    // soon after they arrive, and once more for a trip still being worked out; after that they are busy with the map, and it waits for next time
    const look = async () => {
      if (ask) return; // still listening
      const mine = (ask = lightHere()), id = await mine.id.catch(() => null);
      ask = null;
      if (id && here && AppState.currentState === 'active' && !store.get().recording) { here = false; router.push({ pathname: '/lit/[id]', params: { id, outing: '1' } }); }
    };
    const soon = [900, 6000].map((ms) => setTimeout(look, ms));
    return () => { here = false; soon.forEach(clearTimeout); ask?.stop(); };
  }, [home, recording, driving, front]);
  return null;
}
