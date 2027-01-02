import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

// asked once for the whole app, so every button can know it without asking the phone again
let now = false, asked = false;
const told = new Set<(v: boolean) => void>();
const say = (v: boolean) => { now = !!v; told.forEach((f) => f(now)); };
function ask() {
  if (asked) return;
  asked = true;
  AccessibilityInfo.isReduceMotionEnabled().then(say).catch(() => {});
  AccessibilityInfo.addEventListener('reduceMotionChanged', say);
}

/** The phone's "reduce motion" setting. */
export function useReduceMotion(): boolean {
  const [on, setOn] = useState(now);
  useEffect(() => { ask(); setOn(now); told.add(setOn); return () => { told.delete(setOn); }; }, []);
  return on;
}
