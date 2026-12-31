import { router, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useMoving } from '../hooks/useDriverLocked';
import { TRACING } from '../services/trace';
import { lightDue } from '../services/tripLight';
import { store, useApp } from '../state/store';

/** The walkthroughs start on Home dozens of times with a trip just saved: there it opens by itself only when one asks for it. */
let on = !TRACING;
export const lightsByThemselves = (x: boolean) => { on = x; };
/** A trip that saved itself lights up the next time they open the app, on Home, standing still: once. */
export function LightUp() {
  const home = usePathname() === '/', recording = useApp((s) => !!s.recording), driving = useMoving(), [front, setFront] = useState(0);
  useEffect(() => { const a = AppState.addEventListener('change', (x) => { if (x === 'active') setFront((n) => n + 1); }); return () => a.remove(); }, []);
  useEffect(() => {
    if (!on || !home || recording || driving) return;
    let here = true;
    // soon after they arrive, and once more for a trip still being worked out; after that they are busy with the map, and it waits for next time
    const look = async () => { const id = await lightDue().catch(() => null); if (id && here && AppState.currentState === 'active' && !store.get().recording) { here = false; router.push(`/lit/${id}`); } };
    const soon = [900, 6000].map((ms) => setTimeout(look, ms));
    return () => { here = false; soon.forEach(clearTimeout); };
  }, [home, recording, driving, front]);
  return null;
}
