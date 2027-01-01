/**
 * The small public web page that family invitations and sign-up emails link to (free GitHub
 * Pages, source in `site/`). Links look like  https://mystic-cyber-beep.github.io/rlt/join#code=AB12CD34
 *
 * The page holds no family data. Everything after `#` stays on the phone: browsers never send it
 * to the web server, and link previews (Messenger, WhatsApp…) can't see it.
 * On Android the app is registered for these links (see `android.intentFilters` in app.json and
 * `site/.well-known/assetlinks.json`), so with the app installed a tap opens it directly.
 */
export const WEB_HOST = 'mystic-cyber-beep.github.io';
export const WEB_BASE = `https://${WEB_HOST}/rlt`;
export const INVITE_URL = `${WEB_BASE}/join`;
export const AUTH_URL = `${WEB_BASE}/auth`;
/** Live-sharing invitations, and the read-only view for someone without the app (site/rlt/live). */
export const LIVE_URL = `${WEB_BASE}/live`;
/** The page is written and tested but not published yet: until it is, the app doesn't offer it. */
export const LIVE_WEB_READY = false;

/** A drive somebody passes on: all of it is after the # (core/sharedDrive.ts). The app opens these itself on Android; the page for everybody else is site/rlt/drive. */
export const DRIVE_URL = `${WEB_BASE}/drive`;
/** That page is written but not published: until it is, the words sent with a link say how to open it without one. */
export const DRIVE_WEB_READY = false;
