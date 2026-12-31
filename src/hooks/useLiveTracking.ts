import { useEffect } from 'react';
import { AppState } from 'react-native';
import { haversine } from '../core/geo';
import { newWatch, stepWatch } from '../core/moving';
import { store } from '../state/store';
import { onDriveProgress } from '../services/roadPrefetch';
import { finishIfStopped, onLiveFixes, refreshLive } from '../services/tracking';
import { heardAt } from '../services/tripLight';

/** Keeps the live recording panel and track line up to date while the app is open. */
export function useLiveTracking() {
  useEffect(() => {
    refreshLive().catch(() => {});
    let before: { p: [number, number]; t: number } | null = null;
    let watch = newWatch();
    const off = onLiveFixes((fixes) => {
      const s = store.get();
      if (!s.recording || s.recording.state !== 'recording') return;
      let { distance, track, fixes: n } = s.live;
      track = track.slice();
      let speed = s.live.speed;
      // a new trip starts afresh; a refresh from the saved points may know of a later fast one
      watch = n ? { ...watch, fastAt: s.live.fastAt } : newWatch();
      for (const f of fixes) {
        n++;
        // some phones leave the speed out (iPhone says -1): then it's worked out from the last two places,
        // because the moving driver's simpler screens depend on it
        const said = f.coords.speed, here: [number, number] = [f.coords.longitude, f.coords.latitude], dt = before ? (f.timestamp - before.t) / 1000 : 0;
        let now: number | null = null; // this fix's own speed; an older one says nothing about now
        if (said != null && said >= 0) now = said;
        else if (before && dt >= 0.5 && dt < 20 && (f.coords.accuracy ?? 99) <= 30) now = haversine(before.p, here) / dt;
        if (now != null) speed = now;
        heardAt({ t: f.timestamp, lat: here[1], lon: here[0], speed: said != null && said >= 0 ? said : null, acc: f.coords.accuracy });
        watch = stepWatch(watch, { t: f.timestamp, lat: here[1], lon: here[0], speed: now, acc: f.coords.accuracy });
        if (!before || dt >= 0.5 || dt < 0) before = { p: here, t: f.timestamp };
        if (f.coords.accuracy != null && f.coords.accuracy > 50) continue;
        const p: [number, number] = [f.coords.longitude, f.coords.latitude];
        const last = track[track.length - 1];
        if (last) {
          const d = haversine(last, p);
          if (d < (s.recording.activity === 'walk' ? Math.max(8, (f.coords.accuracy ?? 10) * 0.7) : 5)) continue;
          distance += d;
        }
        track.push(p);
      }
      store.set({ live: { distance, track, fixes: n, lastFixAt: fixes[fixes.length - 1].timestamp, speed, fastAt: watch.fastAt } });
      if (track.length) onDriveProgress(track[track.length - 1]);
    });
    // Between fixes: put the running distance back in line with how the saved trip is measured,
    // and notice a trip that ended while no fixes were arriving. Long trips do it less often.
    let next = Date.now() + 60_000;
    const id = setInterval(() => {
      if (!store.get().recording || AppState.currentState !== 'active') return;
      finishIfStopped().catch(() => {});
      if (Date.now() < next) return;
      const t0 = Date.now();
      refreshLive().catch(() => {}).finally(() => { next = Date.now() + Math.max(60_000, 200 * (Date.now() - t0)); });
    }, 20_000);
    return () => {
      clearInterval(id);
      off();
    };
  }, []);
}
