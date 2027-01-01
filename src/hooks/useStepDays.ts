import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import type { StepDays } from '../core/stepDays';
import { onStepDays, stepDays, syncStepDays } from '../services/stepDays';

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
