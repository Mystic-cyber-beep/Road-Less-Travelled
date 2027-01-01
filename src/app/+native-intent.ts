import { router } from 'expo-router';
import { whenTyped } from '../core/sheetClose';
import { tabPath } from '../core/tabPath';
import { driveHref } from '../services/driveLinks';

/**
 * The words another app shared into this one (plugins/withShareIntent.js), whole. Left to the router they are unpacked before it
 * looks for the # and the &, so a link with either in it is cut there; from a plain path it only unpacks them afterwards.
 */
function sharedText(path: string): string | null {
  const m = /^[a-z][a-z0-9+.-]*:\/\/\/?add-link\/?\?text=([^&#]*)$/i.exec(path);
  try { return m ? decodeURIComponent(m[1].replace(/\+/g, '%20')) : null; } catch { return null; }
}

/**
 * A tap on a widget, a notification or a link while the app is already open. Links to the map or
 * another tab go back to the one that's there: opened the usual way, each tap would stack another
 * whole copy of the map on top of the last.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string {
  // a drive somebody sent: read and checked here, so that none of a stranger's link goes through the router
  const shared = sharedText(path);
  try { const drive = driveHref(shared ?? path); if (drive) return drive; } catch { return '/cool-drive?why=broken'; }
  if (shared != null) return `/add-link?text=${encodeURIComponent(shared)}`;
  const tab = initial ? null : tabPath(path);
  if (!tab) return path;
  try { whenTyped(() => router.dismissTo(tab as any)); return ''; } catch { return path; } // empty: nothing more to open
}
