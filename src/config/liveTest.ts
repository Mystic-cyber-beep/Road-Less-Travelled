import { BUILT_IN_SERVER } from './server';

/**
 * The private live-sharing test. A build made with BOTH of these gets a second, separate server for
 * Share my journey, Meet Up and Convoy, and for nothing else (services/liveServer.ts):
 *   EXPO_PUBLIC_LIVE_TEST_URL=https://<test project>.supabase.co
 *   EXPO_PUBLIC_LIVE_TEST_KEY=<that project's PUBLIC key>
 * Journeys, accounts and backups stay on the family's own server in config/server.ts.
 * Without them (every normal and store build) this is null and nothing changes. app.config.js stops a
 * build that is given a wrong address or key; the same rule here is the second lock.
 */
export interface LiveTestServer { url: string; key: string }

export function liveTestServer(url: string | undefined, key: string | undefined, family: string | null): LiveTestServer | null {
  const ref = /^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/.exec(url ?? '')?.[1];
  if (!ref || !key || (family && family.includes(ref))) return null;
  if (!/^sb_publishable_[\w-]+$/.test(key)) {
    try {
      const c = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (c.role !== 'anon' || c.ref !== ref) return null; // the public key of that very project, never a secret one
    } catch { return null; }
  }
  return { url: `https://${ref}.supabase.co`, key };
}

export const LIVE_TEST = liveTestServer(process.env.EXPO_PUBLIC_LIVE_TEST_URL, process.env.EXPO_PUBLIC_LIVE_TEST_KEY, BUILT_IN_SERVER?.url ?? null);
