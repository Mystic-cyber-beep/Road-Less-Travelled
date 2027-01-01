import { SHOW } from '../config/release';
import { codeIn, openDrive } from '../core/sharedDrive';

/** Where a link, or a message with one in it, opens: the drive itself, or the page that says why not. Null: it isn't a drive's. */
export function driveHref(text: string): string | null {
  if (!SHOW.drives || !/rlt\/drive(?:[/?#]|$)/.test(text.slice(0, 50_000))) return null;
  const code = codeIn(text), r = code ? openDrive(code) : null;
  if (!r?.ok) return `/cool-drive?why=${r?.why ?? 'broken'}`;
  const held = (require('./sharedDrives') as typeof import('./sharedDrives')).takeIn(code!);
  return 'id' in held ? `/cool-drive?id=${held.id}` : '/cool-drive?why=broken';
}
