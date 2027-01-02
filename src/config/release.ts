import { LIVE_TEST } from './liveTest';

/**
 * Which kind of build this is, fixed when it is built.
 *
 * EXPO_PUBLIC_STORE=1  → the version for Google Play and TestFlight / the App Store. Anything that is
 *                        unfinished, needs a server that isn't switched on, or uses made-up people is
 *                        left out: not greyed out, not "coming soon", not reachable by link.
 * otherwise            → the founder's test build, with every preview and test tool.
 */
export const STORE = process.env.EXPO_PUBLIC_STORE === '1';

/**
 * The approved small test of live sharing on the family's own server (docs/LIVE_TWO_PHONE_TEST.md): puts the sharing
 * screens in a store build too, for the people named on the server. It switches nothing on: the server does that.
 */
export const LIVE_PILOT = process.env.EXPO_PUBLIC_LIVE_PILOT === '1';

/** What the trial's version of the app says with everything it asks of the server, which answers no other version (trial.sql). Newer rules on the phone: a new mark, in both places. */
export const LIVE_MARK = 'trial-2';
/**
 * May this build really share? Only the trial's, the private live test's and the practice phones'. Every other build stays with
 * the made-up people on the phone, whatever a server says: it doesn't ask about home, so it must not send.
 */
export const LIVE_REAL = LIVE_PILOT || LIVE_TEST != null || (!STORE && process.env.EXPO_PUBLIC_SAMPLE_DATA === '1');

/**
 * Android, automatic recording, between trips: the store version runs NOTHING. The phone's own zone round the last stopping
 * place, or Google Play services saying "in a vehicle" or "walking", wakes the app, and only then does a location service start
 * (core/asleep.ts). Google Play stops allowing a location service that waits for somebody to leave a place on 27 January 2027
 * (docs/store/PRIVACY_AND_LOCATION.md). It notices later. The founder's version keeps its quiet watch, exactly as it was.
 */
export const WATCH_ASLEEP = STORE;

/** Named here, a part is left out of a test build too: EXPO_PUBLIC_LEAVE_OUT="posterMaps films" (android.yml, `leave_out`). */
const LEFT_OUT = (process.env.EXPO_PUBLIC_LEAVE_OUT ?? '').split(/[\s,]+/);

/**
 * The other way round, for the family's private iPhone version only (ios.yml, `family_look`): these parts go in although
 * everything else is as the stores get it. Only what is real on the person's own phone can be named: never the Feed, live
 * sharing, test tools or anything with made-up people. Empty in every version that goes on sale.
 */
const MAY_GO_IN = ['trips', 'today', 'posterMaps', 'postcards'];
const PUT_IN = (process.env.EXPO_PUBLIC_PUT_IN ?? '').split(/[\s,]+/).filter((part: string) => MAY_GO_IN.includes(part));
const testBuild = (part: string) => (STORE ? PUT_IN.includes(part) : !LEFT_OUT.includes(part));
/** In every build, the stores' too, unless it is left out by name. */
const everywhere = (part: string) => !LEFT_OUT.includes(part);

export const SHOW = {
  /** Feed, Inspiration, Hidden Gem and photo submissions, shared boards, shareable routes: sample or on-phone only */
  community: !STORE,
  /** Share my journey, Meet up, Convoy, Pick me up: previews with made-up people until the server is approved,
   *  or real sharing in a build made for the private live test (config/liveTest.ts) */
  live: !STORE || LIVE_TEST != null || LIVE_PILOT,
  /** review queues, moderator tools, brand sheet, own-server settings, photo counters */
  testTools: !STORE,
  /** My Trips and the Trip Story player: test builds only until Kara approves it */
  trips: testBuild('trips'),
  /** saving a story as a video file (modules/rlt-film), a heavy job for the phone */
  films: testBuild('films'),
  /** Today: a day, week, month or year as one picture (components/TodayPage.tsx): your own trips, read on this phone, so the stores have it too. Playing a day is `trips` */
  today: everywhere('today'),
  /** Come and get me: with made-up people, until the owner approves it (it needs a server change too) */
  come: testBuild('come') && !LIVE_PILOT && LIVE_TEST == null,
  /** the work travel report (src/app/work-report): test builds only until it is proven on real drives and Kara approves it */
  workReport: testBuild('workReport'),
  /** the phone's calendar beside the work report (src/app/work-report/calendar.tsx): test builds only. plugins/withWorkCalendar.js leaves the permission, and on iPhone the library, out of a store build */
  workCalendar: testBuild('workCalendar'),
  /** the poster maps and the chase view (core/posterMap.ts, core/chase.ts), with the Home that glows: Kara's look, in the stores' version too (31 Dec 2026) */
  posterMaps: everywhere('posterMaps'),
  /** a finished trip's postcard, with its new roads (src/app/postcard.tsx): made on the phone and sent by its owner. Posting it is `community`, so not in the stores */
  postcards: everywhere('postcards'),
  /** passing on a drive, opening one and following it (src/app/cool-drives.tsx): test builds until it is proven on a phone and a road */
  drives: testBuild('drives'),
  /** features listed as "planned" */
  planned: !STORE,
} as const;

/**
 * Walks, notes, trip photos, pins and trips saved online by themselves (services/keepOnline.ts, docs/BACKUP_SWITCH_ON.md). Kara said
 * yes to it on 2 January 2027, and is asked once more before the server is ready for it. Off in every build but one made with
 * EXPO_PUBLIC_KEEP_ONLINE=1: nothing is asked of the server and no page says another word. On, with a server that isn't ready: as if off.
 */
export const KEEP_ONLINE = process.env.EXPO_PUBLIC_KEEP_ONLINE === '1';

/**
 * Directions inside the app (src/services/routing.ts, src/app/nav): a prototype, never tried on a road.
 * Only in a test build made with EXPO_PUBLIC_NAVIGATION=1, so not in the family's ordinary builds and
 * never in one for the stores. Waze, Google Maps and Apple Maps are what everyone else gets.
 */
export const NAVIGATION = !STORE && process.env.EXPO_PUBLIC_NAVIGATION === '1';

/**
 * Our map on the car's own screen (plugins/withCar.js, docs/CAR_SCREEN.md): the same directions, so never without them, and never in
 * a version for the stores. Only in a build made with EXPO_PUBLIC_CAR=1, which so far is the practice iPhone's ("[car]" in
 * live-test.yml): Apple has to say yes before a real iPhone may have it.
 */
export const CAR = NAVIGATION && process.env.EXPO_PUBLIC_CAR === '1';

/**
 * "Ask out loud" (src/services/ask.ts, docs in plugins/withAsk.js): one press, a question, and an answer said aloud. It takes them there with
 * our own directions, so never without those, and never in a version for the stores. Only in a build made with EXPO_PUBLIC_ASK=1: in every
 * other the phone is never even told the app could use a microphone (plugins/withAsk.js, modules/rlt-ask).
 */
export const ASK = NAVIGATION && process.env.EXPO_PUBLIC_ASK === '1';

/**
 * The practice phones' way to their throwaway server (src/app/test-server.tsx) in the iPhone version of the trial, which is made as a
 * store version is. It needs EXPO_PUBLIC_SAMPLE_DATA as well, which no version anybody gets has (src/__tests__/liveTrialRun.test.ts).
 */
export const PRACTICE_TRIAL = STORE && LIVE_PILOT && process.env.EXPO_PUBLIC_SAMPLE_DATA === '1';

/**
 * "Let's go" (src/app/lets-go.tsx): pick a place and a day, make a postcard and send it through the phone's
 * own share sheet. Kara approved the look on 30 Dec; it stays off until the phone checks are done. Only in a
 * test build made with EXPO_PUBLIC_LETS_GO=1, never in one for the stores.
 */
export const LETS_GO = !STORE && process.env.EXPO_PUBLIC_LETS_GO === '1';

/**
 * A business's own work hours form (src/app/work-report/forms.tsx): set up once, shared as a small file, filled in from
 * the worker's own report. A preview that no business has tried. Only in a test build made with
 * EXPO_PUBLIC_WORK_FORMS=1, never in one for the stores.
 */
export const WORK_FORMS = !STORE && process.env.EXPO_PUBLIC_WORK_FORMS === '1';


/**
 * Going over photos people ALREADY have, on the phone and in their backup, to take out where they were taken
 * (src/services/photoMend.ts, docs/PHOTO_MEND.md). It changes stored memories and live data, so it is off, everywhere,
 * until Kara says yes. Off: no stored photo and no backed-up copy is altered or removed. 'undo' puts the originals back.
 * New photos, and anything leaving the phone, don't depend on this: those checks are always on.
 */
const mend = process.env.EXPO_PUBLIC_PHOTO_MEND;
export const PHOTO_MEND: 'off' | 'on' | 'undo' = mend === 'on' || mend === 'undo' ? mend : 'off';
