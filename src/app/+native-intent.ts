import { router } from 'expo-router';
import { whenTyped } from '../core/sheetClose';
import { tabPath } from '../core/tabPath';
import { driveHref } from '../services/driveLinks';

/**
 * A tap on a widget, a notification or a link while the app is already open. Links to the map or
 * another tab go back to the one that's there: opened the usual way, each tap would stack another
 * whole copy of the map on top of the last.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string {
  // a drive somebody sent: read and checked here, so that none of a stranger's link goes through the router
  try { const drive = driveHref(path); if (drive) return drive; } catch { return '/cool-drive?why=broken'; }
  const tab = initial ? null : tabPath(path);
  if (!tab) return path;
  try { whenTyped(() => router.dismissTo(tab as any)); return ''; } catch { return path; } // empty: nothing more to open
}
