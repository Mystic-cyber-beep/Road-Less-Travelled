import { store } from './store';

const also = new Set<() => void>();
/** Something kept while the app is open that can name a place or a person: how to put it away. A screen takes it back when it closes. */
export function onForget(f: () => void): () => void { also.add(f); return () => { also.delete(f); }; }

/**
 * Somebody signs out, another account signs in, or everything is deleted: whoever has the phone next isn't told where the one before
 * was going, what they looked for or who they know. Everything held in memory goes, in one place; what is saved on the phone has its own
 * rules (data/whose.ts, `LEAVES`), and what has to be read again for the next person says so in accountChange.ts. A trip being recorded goes on, with its line. `me` stays: the trips on this phone are still that
 * person's after signing out. twoAccounts.test.ts looks through the whole store afterwards, so a new field has to be thought of here.
 */
export function forgetWhere(): void {
  store.set((s) => ({
    destination: null, focus: null, mapRange: { kind: 'all' }, processing: null, toast: null, news: s.news && [], members: [],
    viewMode: s.viewMode.kind === 'member' || s.viewMode.kind === 'family' ? { kind: 'me' } : s.viewMode,
    cloud: { ...s.cloud, error: null, familyId: null, familyName: null, inviteCode: null, isFamilyOwner: false },
    ...(s.recording ? {} : { live: { distance: 0, fixes: 0, lastFixAt: null, speed: null, fastAt: null, track: [] } }),
  }));
  for (const f of [...also]) try { f(); } catch { /* one that can't mustn't keep the others */ }
}
