import { useEffect } from 'react';
import { haversine } from '../core/geo';
import { store } from '../state/store';
import { onDriveProgress } from '../services/roadPrefetch';
import { onLiveFixes, refreshLive } from '../services/tracking';

/** Keeps the live recording panel and track line up to date while the app is open. */
export function useLiveTracking() {
  useEffect(() => {
    refreshLive().catch(() => {});
    const off = onLiveFixes((fixes) => {
      const s = store.get();
      if (!s.recording || s.recording.state !== 'recording') return;
      let { distance, track, fixes: n } = s.live;
      track = track.slice();
      let speed = s.live.speed;
      for (const f of fixes) {
        n++;
        speed = f.coords.speed ?? speed;
        if (f.coords.accuracy != null && f.coords.accuracy > 50) continue;
        const p: [number, number] = [f.coords.longitude, f.coords.latitude];
        const last = track[track.length - 1];
        if (last) {
          const d = haversine(last, p);
          if (d < 5) continue;
          distance += d;
        }
        track.push(p);
      }
      store.set({ live: { distance, track, fixes: n, lastFixAt: fixes[fixes.length - 1].timestamp, speed } });
      if (track.length) onDriveProgress(track[track.length - 1]);
    });
    return () => {
      off();
    };
  }, []);
}
