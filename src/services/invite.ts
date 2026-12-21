import { kvGet, kvSet } from '../data/db';

/**
 * An invitation the person opened but couldn't use yet (no account, or still setting up the
 * app). It is kept on the phone and used as soon as they're signed in.
 */
export const PENDING_INVITE_KEY = 'pendingInvite';

export async function savePendingInvite(code: string) {
  await kvSet(PENDING_INVITE_KEY, code.toUpperCase());
}
export async function getPendingInvite(): Promise<string | null> {
  return kvGet<string | null>(PENDING_INVITE_KEY, null);
}
export async function clearPendingInvite() {
  await kvSet(PENDING_INVITE_KEY, null);
}

/** Read key=value pairs from a link's fragment (`#code=…` or `#access_token=…&type=…`). */
export function fragmentParams(fragment: string | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!fragment) return out;
  for (const part of fragment.replace(/^#/, '').split('&')) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    try {
      out[decodeURIComponent(part.slice(0, i))] = decodeURIComponent(part.slice(i + 1).replace(/\+/g, ' '));
    } catch {
      /* ignore malformed parts */
    }
  }
  return out;
}
