/**
 * Whose each thing stored on the phone is, when more than one account is used on it (accountThings.ts moves them).
 * Every setting and every table has to be here: `whose.test.ts` fails for one that isn't, so nobody's things show to the
 * next person because it was forgotten.
 *
 *   account  belongs to whoever is signed in: put aside when somebody else signs in, back when they do
 *   named    says itself whose it is (a `user_id`, or the account's or the trip's id), so it can stay where it is
 *   drawn    made from the account's things and made again: thrown away
 *   phone    the phone's own: how it looks, units, permissions, automatic recording, public maps and places kept for reception
 */
export type Whose = 'account' | 'named' | 'drawn' | 'phone';

/** Settings (`kv`). A name ending in `:` or `_` is the beginning of many. */
export const SETTINGS: Record<string, Whose> = {
  // where somebody lives and has been
  'own:places': 'account', mapView: 'account', 'closer:been': 'account', smallSteps: 'account', 'outings:ends': 'account', 'nav:going': 'account', 'home:area': 'account', 'hide:number': 'account', unlit: 'account', 'discover:dealt': 'account', 'discover:last': 'account', tripLight: 'account', 'postcard:asked': 'account',
  // who they are
  'food:needs': 'account', me: 'account', 'map:look': 'account', 'me:picture': 'named', 'achievements:': 'named', 'contrib:name': 'account', 'gems:age': 'account',
  // My Pins, outings, adventures, work
  'pins:covers': 'account', 'pins:links': 'account', 'pins:pending': 'account', 'pins:closed': 'account', 'pins:lastBoard': 'account', 'pins:wishImported': 'account', 'pins:wishBoard': 'account', 'pins:shapes': 'named',
  'outings:saved': 'account', 'outings:prefs': 'account', 'adventures:saved': 'account', 'adventures:drafts': 'account', 'adventures:leg:': 'account', 'drives:kept': 'account', 'drives:photo:': 'account', 'placeref:': 'named',
  'work:report': 'account', 'purpose:prefs': 'account', 'work:addresses': 'account', 'work:forms': 'account', 'work:calendar': 'account',
  // what they looked at, liked, sent in, and are told
  'community:feed:scope': 'account', 'feed:places:recent': 'account', 'feed:places:v1:': 'account', 'feed:liked': 'account', 'feed:at': 'account', 'feed:seen:v1': 'account', 'social:test:v1': 'account', 'gems:nearby:dismissed': 'account', 'places:reports:v1': 'account',
  'contrib:test': 'account', 'gems:test': 'account', 'community:test:v1': 'account', 'community:test:as': 'account', 'community:test:seeded': 'account', 'pins:shared:test:v1': 'account', 'pins:shared:as': 'account', 'spotlight:test:v1': 'account',
  'ownerless:asked': 'account', notices: 'account', headback: 'account', 'live:kept': 'account', 'live:preview': 'account', 'live:adult': 'account', 'live:quiet': 'account',
  // a drive of theirs that wasn't recorded, and when
  'auto:missed': 'account',
  // steps on each day, as the phone counted them
  'steps:days': 'account',
  // the backup
  lastSync: 'account', 'roads:left': 'account', 'restored:': 'named', 'photos:tried:': 'named', 'photos:held': 'account', 'photos:online:v1': 'account', 'photos:left:v1': 'account', 'server:met:': 'named', 'profile:agreed:': 'named', 'profile:chosen:': 'named', 'wishMended:': 'named', 'journalSent:': 'named', 'backup:journal': 'phone', 'online:restored:': 'named', 'online:gone:': 'named', 'online:full:': 'named', 'online:strays:': 'named', 'online:trimmed:': 'named', 'online:unwanted:': 'named', 'online:trips:': 'named', 'online:roads:': 'named', 'trips:unsure:': 'named', 'online:returned:': 'named', 'online:said:': 'named', 'away:': 'named', 'online:there': 'phone', 'online:mobile': 'phone', 'roads:rests': 'phone', 'wanderer:entitlement': 'named', 'billing:practice': 'named',
  // the widgets' maps, and the quick sketch of their roads
  'roads:light': 'drawn',
  'trip:ways': 'drawn', // the roads between a trip's places
  widgetMaps: 'drawn', widgetMapAt: 'drawn', signedOut: 'drawn',

  // one trip's own
  recording: 'named', 'startGap:': 'named', 'startSteps:': 'named',
  // how the app looks and behaves on this phone
  theme: 'phone', 'theme:nightMap': 'phone', palette: 'phone', 'look:offer': 'phone', mapPref: 'phone', 'map:poster': 'phone', 'map:lit': 'phone', 'map:light': 'phone', settings: 'phone', showUnexplored: 'phone',
  'explore:wander': 'phone', 'explore:cardSmall': 'phone', 'explore:places': 'phone', 'nav:app': 'phone', 'nav:mute': 'phone', 'nav:voice': 'phone', 'nav:character': 'phone', 'nav:characterSaid': 'phone', 'nav:where': 'phone', 'map:tiles': 'phone', 'nav:told': 'phone', 'ask:ok': 'phone', leftRight: 'phone', onboarded: 'phone',
  // automatic recording and what the phone allows
  autoTrack: 'phone', autoMisses: 'phone', 'auto:anchor': 'phone', 'auto:log': 'phone', 'auto:zoneLost': 'phone', 'auto:watchSince': 'phone', 'auto:blockedSaid': 'phone', 'auto:motionSeen': 'phone', 'auto:ridesFrom': 'phone', 'auto:walksSaid': 'phone', 'auto:pausedSaid': 'phone', 'auto:pausedLooks': 'phone',
  'asked:notifications': 'phone', 'notices:missed': 'phone', 'walk:steps': 'phone', 'steps:now': 'phone', 'steps:quiet': 'phone', widgetStatus: 'phone',
  // the server, an invitation opened before anybody signed in, the live test's own sign-in
  cloudConfig: 'phone', pendingInvite: 'phone', 'live:tester': 'phone',
  // public maps, places and pictures, kept for when there's no reception
  'places:v1:': 'phone', 'planner:v1:': 'phone', 'photo:v2:': 'phone', 'wpqid:': 'phone', 'geo:areas': 'phone', 'near:blocks': 'phone', 'near:b:': 'phone', 'stamp:v1:': 'phone',
  'areaTotal:': 'phone', 'offline:places:': 'phone', 'posters:used': 'phone', 'photos:loads': 'phone', 'photos:home': 'phone', 'spotlight:current:v1:': 'phone',
  // repairs, faults and test builds
  'repair:journeyTimes': 'phone', 'repair:journeyTimes:v1': 'phone', 'repair:pausedTimes:v1': 'phone', 'diag:launches:v1': 'phone', 'diag:incidents:v1': 'phone', 'diag:starts:v1': 'phone', 'preflight:probe': 'phone',
  'deleting:done': 'phone', 'deleting:photos': 'phone', 'deleting:unsure': 'phone',
  'sample:seeded': 'phone', 'sample:boards': 'phone', 'sample:posts': 'phone', 'try:': 'phone', 'wanderer:preview': 'phone',
};

/**
 * The phone's own that stays when one of several people deletes everything of theirs (accountThings.ts, wipeOne): how it looks and
 * behaves, and what repairs are done. The rest of the phone's goes, because places kept for reception, or where automatic recording
 * waits, can tell where they live. Automatic recording is switched off (dataExport.ts, deleteEverything): nobody is followed who just left.
 */
export const STAYS: string[] = ['theme', 'theme:nightMap', 'palette', 'look:offer', 'mapPref', 'map:poster', 'map:lit', 'map:light', 'settings', 'showUnexplored', 'explore:wander', 'explore:cardSmall', 'explore:places', 'nav:app', 'nav:mute', 'nav:voice', 'nav:character', 'nav:where', 'map:tiles', 'nav:told', 'ask:ok', 'leftRight',
  'cloudConfig', 'asked:notifications', 'repair:journeyTimes', 'repair:journeyTimes:v1', 'repair:pausedTimes:v1', 'offline:places:',
  'steps:now']; // a number that says nothing: without it an iPhone would give the next person the last week's steps of the one who left

/** Of a person's, what names their places and people: put away as soon as they sign out, not only when somebody else signs in. The rest stays to be seen (services/cloud.ts, signOut). */
export const LEAVES = { one: ['own:places', 'live:quiet', 'nav:going', 'outings:ends', 'feed:places:recent', 'community:feed:scope'], many: ['feed:places:v1:'], tables: ['members'] };

/** In statements that name somebody and yet aren't a late save of theirs (db.ts): a road a family member shares, and roads already on the phone going from one name to another. */
export const SHARED = '/* shared by a member */', MOVED = '/* already here */';

/** All that may be written down between "Delete everything" and the next person beginning (db.ts, `newStart`): how the app looks, and an invitation just opened. */
export const NEWCOMERS: string[] = [...STAYS, 'pendingInvite'];

export const TABLES: Record<string, Whose> = {
  journeys: 'named', points: 'named', journey_pieces: 'named', explored: 'named', discoveries: 'named', place_visits: 'named', place_stops: 'named', challenges: 'named', pending_deletes: 'named', kept_online: 'named',
  members: 'account',
  pin_boards: 'account', pins: 'account', board_pins: 'account', board_days: 'account', trip_stories: 'account', trip_events: 'account', trip_media: 'account', trip_stays: 'account', trip_people: 'account', trip_ideas: 'account',
  kv: 'phone', // each by its own name, above
  road_tiles: 'phone', offline_regions: 'phone', nav_squares: 'phone',
};
const MANY = /[:_]$/;
/** Whose a setting is; undefined for one nobody has said. */
export const whoseSetting = (k: string): Whose | undefined => SETTINGS[k] ?? Object.entries(SETTINGS).find(([p]) => MANY.test(p) && k.startsWith(p))?.[1];
export const settingsOf = (w: Whose) => { const all = Object.keys(SETTINGS).filter((k) => SETTINGS[k] === w); return { one: all.filter((k) => !MANY.test(k)), many: all.filter((k) => MANY.test(k)) }; };
export const tablesOf = (w: Whose) => Object.keys(TABLES).filter((t) => TABLES[t] === w);
