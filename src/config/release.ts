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

export const SHOW = {
  /** Feed, Inspiration, Hidden Gem and photo submissions, shared boards, shareable routes: sample or on-phone only */
  community: !STORE,
  /** Share my journey, Meet up, Convoy, Pick me up: previews with made-up people until the server is approved,
   *  or real sharing in a build made for the private live test (config/liveTest.ts) */
  live: !STORE || LIVE_TEST != null,
  /** review queues, moderator tools, brand sheet, own-server settings, photo counters */
  testTools: !STORE,
  /** My Trips and the Trip Story player: test builds only until Kara approves it */
  trips: !STORE,
  /** features listed as "planned" */
  planned: !STORE,
} as const;

/**
 * Directions inside the app (src/services/routing.ts, src/app/nav): a prototype, never tried on a road.
 * Only in a test build made with EXPO_PUBLIC_NAVIGATION=1, so not in the family's ordinary builds and
 * never in one for the stores. Waze, Google Maps and Apple Maps are what everyone else gets.
 */
export const NAVIGATION = !STORE && process.env.EXPO_PUBLIC_NAVIGATION === '1';
