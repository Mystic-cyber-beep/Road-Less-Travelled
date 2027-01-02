import NetInfo from '@react-native-community/netinfo';
import { useEffect, useState } from 'react';

/** No reception, for a few seconds now: a phone changing from one tower or wifi to the next says so for a moment too. Only listened for while `on`. */
export function useNoReception(on = true, ms = 4000): boolean {
  const [none, setNone] = useState(false);
  useEffect(() => {
    if (!on) { setNone(false); return; }
    let wait: ReturnType<typeof setTimeout> | null = null;
    const stop = NetInfo.addEventListener((s) => {
      if (s.isConnected !== false) { if (wait) clearTimeout(wait); wait = null; setNone(false); } else wait ??= setTimeout(() => setNone(true), ms);
    });
    return () => { stop(); if (wait) clearTimeout(wait); };
  }, [on, ms]);
  return none;
}
