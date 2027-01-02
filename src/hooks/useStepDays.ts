import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { StepDays } from '../core/stepDays';
import { StepsNow, onStepDays, quietSteps, stepDays, tellSteps, stepsNow, syncStepDays } from '../services/stepDays';
import { enableSteps, stepsAllowed } from '../services/steps';

/** Steps on each day, for a page that shows them: as written down at once, then as the phone has them now. Read again when the app is opened on this page. */
export function useStepDays(): StepDays {
  const [days, setDays] = useState<StepDays>({});
  useFocusEffect(useCallback(() => {
    let on = true;
    const show = () => { stepDays().then((d) => { if (on) setDays(d); }); };
    const off = onStepDays(show);
    show(); syncStepDays();
    return () => { on = false; off(); };
  }, []));
  return days;
}

/** Whether steps are being counted, and if not, why: asked when the page is opened, when the app comes back to it, and when days have been written down. */
export function useStepsNow(): { now: StepsNow | null; busy: boolean; turnOn: () => Promise<void>; hide: () => void } {
  const [now, setNow] = useState<StepsNow | null>(null), [busy, setBusy] = useState(false), wanted = useRef(false), live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const look = useCallback(async () => {
    const n = await stepsNow().catch(() => null);
    if (n && live.current) setNow(wanted.current && n.how === 'off' ? { ...n, how: 'blocked' } : n); // they asked for it here, and the phone said no
  }, []);
  const turnOn = useCallback(async () => {
    wanted.current = true; setBusy(true);
    try { await tellSteps(); if ((await enableSteps()).ok) wanted.current = false; await look(); } catch { /* the line stays, to press again */ } finally { if (live.current) setBusy(false); }
  }, [look]);
  useFocusEffect(useCallback(() => {
    const fresh = () => { syncStepDays().then(look); };
    const off = onStepDays(look), app = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      // back from the phone's settings, where they were sent to allow it
      if (wanted.current) stepsAllowed().then((yes) => (yes ? turnOn() : fresh())); else fresh();
    });
    fresh();
    return () => { off(); app.remove(); };
  }, [look, turnOn]));
  const hide = () => { if (!now) return; quietSteps(now.how).catch(() => {}); setNow({ ...now, quiet: [...now.quiet, now.how] }); };
  return { now, busy, turnOn, hide };
}
