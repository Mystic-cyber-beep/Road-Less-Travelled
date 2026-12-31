# Progress tracker

> Update this file at the end of every working session, and keep entries short.
> Shared briefing for Kara and other assistants: `../ROAD_LESS_TRAVELLED_HANDOVER.md` (update it too).
> Vision: `PRODUCT_VISION.md` · Plan and risks: `ROADMAP.md` · Owner steps: `LAUNCH_CHECKLIST.md`.

## Where things stand

- **Released to the family (main):** 1.0.12 (Android APK, GitHub release `android-latest`).
- **Test branch:** `claude/hopeful-carson-w8t3ch` (APK 1.0.109 in CI, not offered: Kara's download pause). Prerelease APK `android-latest-claude-hopeful-carson-w8t3ch`;
  unsigned iPhone IPA `ios-latest-claude-hopeful-carson-w8t3ch`. **Do not merge to main until Kara approves.**
- **Current phase:** Phase 1 (secure foundations and worldwide basics).

## Done (newest first)
- **31 Dec, team/opening, pauses on opening the app** ☑️ in code and tests, not on a practice or real phone.
  - Run 52922468534's 1,440 ms came 19 s after opening and before the trip was recording, not during the drive. The check now tells the two apart, 1 second at most for each. An opening pause still fails.
  - Test builds only: `roads-answer`, `roads-read`, `roads-made` and `roads-stored` give the size of a road answer and how long each step held the app. No places or road names. The cause of that pause isn't known until one of these names it.
  - Map roads that change while they are being made (a trip matched just after opening) are no longer finished and thrown away: the old making stops, and the new one is used. Seen once in 23 openings, so it isn't a saving at every opening.
- **31 Dec, team/google-box, Google's box over the app after Save (next version)** ☑️ in code and tests, not on a phone. With Android's "Location Accuracy" off, watching for the next trip, following directions, sharing or a page opening could bring Google's own box up over the app; turned down, or with the app closed, the phone's place was refused though GPS works. Now only a press on something that needs your place may open it (`mayShowUserSettingsDialog`; `googleBox.test`).
  - Found from run 55's "didn't answer for 6,224 ms": not the opening and not the roads. The box was in front from 04:50:29.1 to 04:50:35.0, a second after Save. The practice log now says `back {"away":ms}`.
  - The keen year's roads (11.7 MB) were not changed: made 21 times in run 55, in slices; five touches during the making waited 5 to 119 ms, six in the 3 s after it 9 to 97 ms, and two makings were followed by pauses of about 0.4 s. A practice phone, not a real one. 📋 Worth making smaller for memory some day, not for this.
- **31 Dec, practice phone, run 52882491619 (8fd4425)** ☑️ the freeze fixes held on the simulated Android phone, not yet on a real one. Five ordinary drives: longest pause 457–579 ms, Finish 193–291 ms, Save 593–836 ms. Seven minutes behind another app, opened, Finish while moving: no pause over 0.3 s from opening to Finish, 198 ms, saved in 1,053 ms. While following, the map came to rest at most once a second and a gather took at most 31 ms.
  - Marked failed for two faults in the checks: the watch counted the phone's naps between positions (2 to 4 s, only while away) as freezes, and a 6-second video had ended before the check looked. Fixed in `services/trace.ts` (`opening` is told apart) and `19-trips.yaml`. "Opened and finished" (Finish at once) has still never run.
- **31 Dec, team/parked, parked and walked away** ☑️ in code and replays, not on a phone. Before: walking about counted as moving, so an automatic drive never ended and drew the walk as driving; or the drive was saved and the walk never began (reproduced on 1.0.157's code: 40 minutes inside, no walk). Now (Kara's design) the drive ends where the car last moved and the walk begins there as its own trip.
  - Rule: a moment, a metre and a position belong to one trip at most. The change is one database step (`splitTrip` in `services/tracking.ts`); `neverTwice()` in `parkedWalk.test` checks it after every replay (app closed at any moment, no signal, Finish by hand, back to the car and off again, across midnight).
  - `core/parked.ts` decides. With steps about 3 to 4 min after parking; without, 6 to 17 min (the end is still at the car).
  - What is recorded after a drive was over is stored and not counted: `own_to` (schema v8, additive), the mirror of `own_from`. Always read points through `OWN`.
  - Second review (team/parked4): once Finish has stopped waiting for a slow step counter, the change can't be made any more, so no walk begins by itself. A phone that counts only some of the steps (trolley, pram, bag): the places alone are asked too, so a walk with 30 to 80% counted is found, in 3 to 12 min. A 150 m GPS jump isn't the car moving; one of 60 m still can be when the phone reports no speed.
  - After the review (team/parked3): the change waits 1 s at most for its turn to save and is never made later; Finish does it inside its own turn, so nothing can begin after it. A shaken phone's false steps no longer turn a rough track or a queue into a walk: ground no step could cover counts as driving. Without steps only wandering in one place, or an even walk after standing, ends a drive; a slow winding track is left whole. An automatic end stops sharing "until I finish". After Finish: "Two trips saved".
  - Of 28 kinds of outing, 20 replays each, with 0, 15, 30 or 60 false steps a minute: all 180 walks caught each time; real drives cut 0, 0, 0 and 12 of 380 (a track at 1.2 m/s with a false step every second can't be told from walking). `TABLE=20 npx jest core/__tests__/parked -t "the table"` prints it.
  - Indoors, a walk's distance comes from its steps when the places say far more (0.7 m a step). The distance shown during the walk is still by GPS.
  - Card in the undecided minutes: "Parked? Still checking". Finish then ends the drive at the car and keeps the walk since as its own trip.
  - Known limits: no step counter and a queue creeping steadily for over 10 min; a phone left in a trolley or pram counts no steps; a drive saved seconds before the first step gets its walk about 1 min late (Android) or 3 min late (iPhone); drives started by hand aren't split.
  - 📋 **"I parked here" on a saved drive** (next version, medium): pick the spot on the trip's line (suggest the one `walkedAway` finds), then the same move of points as `splitTrip`, for a finished trip; work both out again; roads coloured only by the walk part must be uncounted, as `deleteJourney` does; photos and stops go with their time; both trips marked for backup. Undo keeps the old row's figures and joins them again. An iPhone can still give the steps of the last 7 days.
- **31 Dec, team/freezelog, freezes after opening the app during a trip** ☑️ in code and tests, not on a phone; which of the two causes Kara met isn't known. Replayed on 1.0.157's own code (Node on a busy computer, its time counted 20 times over as a phone): (1) gathering the places in view for every picture a following map draws gives pauses of 2 to 15 s, back to back and growing, the closest match (fixed in team/mapsettle, joined here); (2) matching an earlier trip to its roads, 400 positions in one go, grows from 1.4 to 4.3 s. The 7.7 s Save was not reproduced.
  - Matching and measuring are generators now (`core/bySteps.ts`, `matchSteps`, `measureTrip`, `simplifySteps`), run by `inSteps` (`services/pauses.ts`): about 10 ms, then a rest, by the clock. A trip that begins stops it at once, nothing half done. A search ends as soon as nothing further can change the answer: the very same roads on 192 trips over real Adelaide roads and 200 made-up ones, for 3 to 11 times less work (`matchSteps.test` keeps the old answers as a fingerprint).
  - The problem report says what ran in a freeze, how often, how many waited and how long after opening (`services/busy.ts`; wrap long unbroken work in `busy`); never a place or a name. Freezes are watched for whenever the app is open, and at most 40 are kept so they can't push out when trips started and were saved.
  - `finishBusy.test` and `25-finish-busy` now include minutes with the app away, hundreds of places near and a long drive waiting, then Finish at once and a minute later. The practice phone's "huge answer" drive had asked for nothing: probably the map opened where the drive before had ended and asked before the count was reset. It now goes on to new ground (⏳ neither has run).
- **31 Dec, team/widgetrace, three recording fixes from the independent review** ☑️ in code and tests, not on a phone. (1) A drive that began with a walk to the car, and whose very first place was a wrong one, got the walk back when it was finished or repaired: `own_from` now only ever moves later. (2) Rough places at the start of a drive (worse than 30 m) could cut off its first 40 seconds or so: `boarded` now cuts nothing if they were already driving by then, and `noteStartGap` measures from the drive's own start. (3) Battery, `core/departure.ts` `glanced`: somebody on their feet all day away from the car got GPS for two minutes of every five. After two runs for nothing a run is now a glance: over after 30 s if they are where they were, 40 s if GPS sees nothing. In the replays, eight hours deep in a building: about 68 min of GPS (was 128); near the car 36 (was 66).
  - The rest between runs stays five minutes on purpose. Doubling it to 40 was tried: a dog walk straight after such a day, with no Wi-Fi outside, was then never recorded in 7 of 10 replays. Replayed start of a walk where there is no Wi-Fi: at most 6.3 min late after a day on their feet, before and after this change; with Wi-Fi about a minute. Opening the app still allows GPS at once.
  - `patches/expo-location`: `quick`, `endQuick` and `setOptions` can't run at the same time. The patch applies; it hasn't been compiled here.
- **31 Dec, team/widgetrace, a widget that could keep an old Stop** ☑️ in code and tests, not on a phone. `widgetDuringTrip.test` timed out on a busy computer because of code being loaded and four maps drawn inside its 5 seconds; nothing waited for ever. Looking for a race found three faults in the app, fixed: a saved trip kept Recording and Stop until the maps were drawn (now the words are sent first); of two overlapping updates the slower, older one could end last (`widgetProps` now reads the trip after everything it waits for: keep it so); and a trip that ended while its points were read could give its distance to the next (`refreshLive`).
- **31 Dec, notice check on f6c3de0 passed, 44 of 44** (52855245515, 83 of its 120 minutes) ✅ simulated: the step-counter code builds and runs, steps about the house start nothing, a pretend walk began 14 s after setting off and ended once, drives began 11 and 14 s after setting off, and a swiped or switched-off notice stayed away. The steps were pretend; the real sensor and what Samsung does to the app aren't shown.
- **31 Dec, team/finish, updating over 1.0.157 with a drive open** ✅ in tests: storage made by 1.0.157's own code, mid-drive, parked with an unanswered Finish, and just after Save; every position kept, also when switched off at any write (`upgradeFromOld.test`, 19 tests). `13-update` now installs over a drive being recorded too (⏳ not run). `docs/NEXT_BUILD_CHECK.md` is the list for the fixes-first Samsung version.
- **31 Dec, team/finish, home stays out of anything shared (next version)** ☑️ in code. Walks now start at the front door, so: `core/homeArea.ts` `awayFromHome(track, spots)` gives the stretches of a trip at least 500 m from its start, its end and the usual spots (`myPrivateSpots()`); **the new-roads postcard should pass each part to `sharedLine()` by itself, never joined.** Videos already hid home, also when a walk loops back past the door. Shared route drafts didn't (the ends were cut by distance walked): fixed. A GPX export says first that it shows home and times. `homeArea.test`.
- **31 Dec, team/finish, a drive that couldn't be finished (next version)** ☑️ measured and fixed in code, not proven on a phone. Kara's drive on 1.0.157: Finish and Save were answered long after the press. Strongest cause: the home-screen widgets' four maps, drawn in JavaScript every 4 minutes of a trip, widget or no widget, in every Android version since 1.0.18. With a made-up week of city driving (9,000 road pieces, 20 dense road squares; JavaScript without its compiler, on this server) one set took 43 s, longest unbroken pause 2.6 s. A second team found why it can be worse: until a first set was finished, a new one started every minute on top of the last (8 in a six-minute drive on a pretend phone 20 times slower than the server). The timing fits both pictures; it isn't proof.
  - Now: no widget maps during a trip or with the app open. They are drawn on leaving the app, one set at a time, stop at once if it is opened or a trip starts, and carry on next time (`services/widgets.ts`; Refresh in Help still draws them). Same measure: 13 ms. The widget no longer shows the growing line of the trip in progress.
  - Earlier trips waiting for roads aren't worked through while one is recorded with the app open; a minute after it ends they are. Road squares are unpacked and built in small pieces: longest pause 38 ms (was 1.3 s).
  - The map screen no longer redraws for each position (`state/trip.ts` `useTripShape`; the line, marker and card listen for themselves). Not measured on a phone.
  - Freezes are now noted for the whole of a trip, with what was running (`diagnostics.ts` `during`): Help, problem report.
  - Android stops timers once the app is behind another: work done there must wait on the phone's own answers, not `setTimeout`.
  - The widget during a trip shows the distance (about once a minute), Recording or Paused, and Stop; it has never shown a time. Checking that found two older faults, fixed: with the app closed and a drive that began by itself it stayed at 0, and with the app left, a change (paused, saved) waited for a timer Android may not run (`widgetDuringTrip.test`; ☑️ not on a phone).
  - Speed tests now measure the test's own work (`worked`, `longestStep` in `core/__tests__/helpers.ts`), count calls, or check that no question reads a whole big table. Use these, never the clock: other programs on the computer made good code fail.
  - `finishAnswers.test`. Still to do: skip the maps when no widget is placed (needs a small native question to Android).
- **31 Dec, team/walkstart, walks from the front door (next version, Android)** ☑️ automated replays only, not on a phone. Cause: every version noticed a walker only 300 m from home, looking once a minute; steps played no part (after two checks for nothing within an hour, 500 m; after four, 1 km). Replayed with an ordinary walk: 1.0.135 and 1.0.157 miss about 363 m, 4.5 min and 484 steps (754 m, 9.3 min and 1,002 steps after two such checks); the work branch before this 244 m; now 28 m and about 1 step. Now `core/onFoot.ts` with `modules/rlt-motion/…/Steps.kt` (step counter readings, half an hour, memory only), `watchLooks(…, foot)`, `newFootState` (measured from the door, up to 12 min for slow walks), `boarded` (walk to a car, then drive: `own_from` at the car). Steps before the first located place are joined to the walk's own count (`total` in `patches/expo-sensors`); distance never is. The walk's page says how much wasn't seen when it is over 60 m (`startGap:`, `startSteps:`). Phones without a step counter or "Physical activity" behave as before.
  - Cost: no GPS without steps. In the replays: housework, no GPS; an hour's shopping about 14 min of GPS (was none), then deleted; four hours on their feet at work about 3 min. Real battery use isn't measured.
  - The notice check now has an automatic walk with pretend steps (not run yet). A pretend phone can't show the real step counter's delay, when Android says "walking", or what Samsung does to the app overnight.
  - The step counter is read while waiting for a walk: the privacy page, store notes and the permission's words say so. The site page must be put up before, or with, that version.
  - **Health Connect (📋 option, Kara decides):** one place on Android where Google's and Samsung's health apps can share steps and walks. It could give a day's steps, including from a watch, and possibly a walk's own start and end; not a live signal, so it can't start a recording. It needs a new permission per kind of data (`READ_STEPS`, `READ_EXERCISE`), and more for reading in the background; Google wants its Health apps form filled in for each kind, with a privacy page and a clear reason. Android 13 and older need the separate Health Connect app. Samsung Health shares only if the person turns that on. Not needed for this fix. Rules for background reading and routes weren't confirmed. Source: developer.android.com/health-and-fitness/health-connect/publish and …/features/steps.
- **31 Dec, directions on slow road servers (89382f8)** ☑️ in code: one-minute limit with other map apps offered, fewer and smaller downloads, a busy server rested for 30 s. `22-directions` can now end in FALLBACK, which never counts as a passed route. 1,904 tests pass. Next: one `[directions]` run.
- **31 Dec, people in photos (next version)** ☑️ in code: Kara's rule is "OK if they are OK with it". Sharing screens ask for adults who said yes, no children, homes or plates; the Campuhan Ridge Walk photo is in `photoLooks.json` held, so its map shows. Kara picks Photo of the week (`WHO_PICKS` unchanged). If every account/backup test fails at once with ECONNREFUSED, the local test Postgres has stopped: start it again.
- **30 Dec, team/notice3 (next version):** notice check on 3e7b695 passed, 28 of 28 (52815388894): the Android part of the quicker start builds and runs. First drive began 9 s after setting off (70 s in 52796454965) and kept 2,198 m (1,000 m), with the movement hint sent by the test 10 s in; the second, without a hint, 11 s (12 s). A real swipe took the notice away. Not shown: the phone's own movement sensor. `notice-check.sh` now also moves the phone about while standing still (not run yet). `settling` in `services/preflight.ts`: the readiness card waits for the watch to begin instead of saying "Not ready to record". To do: `run-preview.sh` has 80 taps on old wording; Journeys' first-time card kept day colours after a switch to dark (27-journeys-dark).
- **31 Dec, 25a8bf5 → 1.0.157** (android.yml 52811229725; the first try, 52810035352, stopped at a test that depended on the time of day, `app_commit`, `leave_out="films come"`): never `require()` a library that ships two copies (`@maplibre/maplibre-react-native`): it registers its views twice and Android closes the app; use `services/mapPicture.ts` (`oneCopy.test.ts` enforces it). `useOpening` no longer waits for a position (`SOON_MS`). Walkthrough 52797429633 on that code: remaining FAILs are test steps, plus a wrong first fix kept by `cleanPoints` (`matcher.ts`, about 300 m) and `memory_mb` 904 against a guessed 900. Notice check 52796454965 passed (dismissed through the shade's own call). Next version is on local `team/next`.
- **30 Dec, team/latestart, old first position (next version)** ☑️ automated tests only: a phone can answer Start with the last place it knew, dated now (414 m away in walkthrough 52797429633, counted as about 300 m driven; the same in every version so far). `core/firstFix.ts` `ownFrom` lets it go only when nobody could have come from it (braking limits; walks 7 m/s); a tunnel, a gap after pulling out or an on-ramp stays. Kept as `journeys.own_from` (schema v7, additive, NULL for every trip already saved, so none changes); the position itself stays stored. Any query that draws or measures a trip from `points` must add `OWN` (`data/db.ts`). Not covered: an old place followed by more than about 10 s without a position (it could have been driven), and one given after a pause.
- **30 Dec, team/latestart (next version)** ☑️ in code, not on a phone: automatic drives (Android) begin nearer the start. The significant-motion sensor (no permission) or "in a vehicle" brings looks every 10 s for at most 2 min, only while quietly waiting (`Motion.kt`, `LocationTaskConsumer.quick` in the expo-location patch); `core/departure.ts` decides, and looks on the way out are the trip's first points. `settingOff.test`, `departure.test` (run with `SAY=1` for the figures). `startGap:<journey>` in `kv`: metres missing at the start, said on the trip's page, never drawn or counted. Kotlin type-checked against Android 14 with stand-ins for Google's and Expo's libraries, not built. `notice-check.sh` now measures how late the first drive begins.
- **30 Dec, team/oz2, lead photos (next version, not in 95aed4b)** ☑️ in code, not seen on a phone: `src/data/photoLooks.json` holds back 22 photos with a readable plate, a boat registration or a person up close; Christies Beach always leads with its coastline. Campuhan Ridge Walk has a man facing the camera but was chosen by Kara, so it stays until she says. 1,016 of 1,540 looked at, most at 330 px; the other 524 lead only when a place has nothing else. Still to look at when Wikimedia lets us: 48 South Australian places lead with one of those. Photos the phone fetches live from Commons can't be looked at in advance.
- **30 Dec, team/rec2 (5):** `getDbBeside()` in `data/db.ts`: a write made outside `inTransaction` while another transaction is open is written again if that one fails (one shared connection: SQLite takes it back too). Use it for anything a person starts or saves; never inside `inTransaction`. `kvSet` uses it. `recordingBusy.test`. Walkthrough `20-recording-busy` + `test-server?last=1` (what was kept, from the points), `tools/live-test/speed.sh`/`speed.py`/`speed-limits.json` (part `21-speed`, Android, about 13 min; `[android speed]` runs only these two). Not run on a simulated phone yet; no baseline yet
- **30 Dec, team/oz2 (4), closures** ☑️ in code, not seen on a phone: 148 SA park pages and 44 notices read; about 24 closures in `src/data/closures.json` with reason, page and date read. `closureFor`/`isShut` (`services/closures.ts`) hold them back everywhere; `ClosedNote`/`ClosedMark` say why and offer open places close by; `askClosed` shows it before any route; `useOpenAgain` marks a saved place that has opened. Deep Creek is only partly closed (the entry below overstates it). NSW, NZ and Norway alerts can't be read by us, and their cards say so. `tools/catalogue/closures-check.mjs` lists changes for a person. To do at the join: `nav/preview.tsx` uses team/nav2's `ClosedFirst`; swap in `ClosedNote`. The finder now leaves out places closed when you would arrive (`openOnArrival`), and the planner any place closed on the chosen day; Prospect Hill Museum added (Sundays only).
- **30 Dec, Australian places, third round** ☑️ in code, not seen on a phone: Talisker and most of Deep Creek are closed after bushfire, so `src/data/closures.json` and `services/closures.ts` stop every surface suggesting them. 20 new SA places and 2 updated from official pages (452 picks). 7 drives, 6 marked `unsealed` in `scenicDrives.ts` (out of "Everyday car" plans). An hour from Noarlunga goes from 3 offers to 4; Salisbury still has 1.
- **30 Dec, team/rec2 (4):** `docs/NEXT_BUILD_CHECK.md` lists what must pass before a build is offered. Walkthroughs press by `testID` (`flows/onboard.yaml` shared); `liveTestFlows.test` fails when a control or wording a walkthrough needs leaves the app: change the flow with the screen. `upgradeFromOld.test` + `test/fixtures/upgrade` (databases made by 1.0.119, 1.0.129, 1.0.135). `run.sh` gives 19-trips 45 min, the iPhone job 210. None run on a simulated phone yet
- **30 Dec, team/rec2 (3):** `services/notices.ts` holds every limit (all app notices must go through `notify`; a test enforces it). `LocationTaskService.update`: 15 s before "not listed" counts as swiped, a recording's notice is always replaced, `stop()` clears `isPromoted`. Emulator check: run android.yml by hand with `notices` (`tools/widget-host/notice-check.sh`); not run yet
- **30 Dec, team/rec2 (2):** `core/zipStore.ts` (streamed, stored .zip, zip64), `planExport`/`makeFullExport` in `services/dataExport.ts`, `importFullBackup` in `services/dataImport.ts` (photos first, then rows; missing photos join rows already here), `fullExport.test`. `pullFamily` selects `FAMILY_ROAD` only; `insertFamilyRoads` never updates stored rows. Privacy policy draft still says "a JSON file": update with the build that ships this
- **30 Dec, 22:25, joined** ☑️: team/look (`services/mapStyle.ts`, `modules/rlt-bars`), team/oz2, team/euro2 (`inSeason`, `evidence.pick.open`/`.stay`), team/biz2 (`SHOW.workReport`), team/rec2. `worldPicks.json` is one line: merge it by `id`, never by hand. `pick:fairfax-walk` held back (second point 270 m away). Full check: android.yml 52744374681
- **30 Dec, Australian places, second round** ☑️ in code, not seen on a phone: 74 more places (46 SA, 28 NSW) read on their official page, 353 picks in all. An hour from Glenelg goes from 3 offers to 9; Newcastle from none to 4; Wollongong from none to 6. `gemsNear` now measures the drive to the checked car park. Duplicate Route 31 drive removed. Waiting list: `docs/catalogue/STAGING.md`.
- **30 Dec (late), Australian places** ☑️ in code, not seen on a phone: 40 places (30 SA, 10 NSW) read on their official page and added as checked places, plus the Route 31 Coastal Drive (not yet driven). Page facts now win over the map's in `mergePicks`. An hour from each of the five Adelaide starts offers at least one of them. Newcastle and Wollongong still have nothing within two hours. Waiting list: `docs/catalogue/STAGING.md`. The harvest in `tools/harvest/apply.mjs` keeps them. jest 883.
- **30 Dec, team/rec2:** `guardTrip`, `movedUnseen`, `restoreZone` in `services/autoTrack.ts`; `exits()` and honest `wake()` in `modules/rlt-motion`; step event time `t` in `patches/expo-sensors`, late pass in `services/steps.ts` (`LATE.ms`); `walkDistanceOf` averages evenly at the ends; `wideArea` in `planner.ts`, `aboutHere` in `roadData.ts`. New tests: `networkPrivacy`, `recordingStress`, `closedByPhone`. Kotlin only type-checked against stubs: needs an Android build
- **30 Dec, 21:40:** `supabase/livefamily/backup.py` take/prove/compare (read-only endpoint, AES-GCM, restore in /dev/shm). `EXPO_PUBLIC_LIVE_PILOT` (`LIVE_PILOT` in `config/release.ts`), input `live_pilot` in ios.yml/android.yml. `[iphone trips]` in the head commit runs 16-home + 19-trips on iPhone only. Teams `team/look`, `team/people` in worktrees; then one full run on both phones (needed for the VoiceOver label in trip/play.tsx and TripStopCard insets on iPhone).
- **30 Dec, Samsung 1.0.135** (android.yml 52715562908, input `app_commit`=eda845f → release `android-beta-<branch>`; pushes never touch it). Same cert as 1.0.119 (fac61745…). `[trips]` in the head commit runs only 00-setup + 19-trips. `services/geocode.ts`: `vague()` rounds to 0.01°, areas kept in kv `geo:areas`; `placePrivacy.test.ts`. `supabase/livefamily/`: trial.sql (named people only, 2 h), off.sql, remove.sql, prove.sh (in CI). Never re-run schema.sql after the live migration without checking helper grants (it grants all of `private` to authenticated).
- **30 Dec (evening), official-page check:** `evidence.pick.page` (opened page) and `.walk` (whole walk, min) in `worldPicks.json`; `visitNote`, `visitWalk` in `services/catalogue.ts`; `VisitNote` in `components/TierLine.tsx`; such a place counts as reviewed in `recommend.ts`; `tools/harvest/apply.mjs` keeps them. A push touching `tools/catalogue/**` starts the long harvest (catalogue.yml): use `[skip ci]`. Written access notes (`accessSentence`) are their own line, not a cut-off chip. jest 913.
- **30 Dec, TestFlight 1.0.139** (ios.yml 52703679507, c2131da; app = eda845f): VALID, external WAITING_FOR_BETA_REVIEW (beta-review run 52706917401); 1.0.129 still IN_BETA_TESTING. live-test: Android 22/22 (52685602766), iPhone 17/18 (52679022476) + 18-store/19-store-closed (52700053722; first failure = simulator stalled 30 s, Apple's status bar too). `[iphone store]` in the head commit runs only the store part on the iPhone. A fix for the beta must branch from c2131da: the work branch now holds the next build (all teams, jest 907).
- **30 Dec, 22ab859:** markers are pre-rendered sprites (`tools/markers/render.cjs`, `models.html`, `shrink.py` → `assets/markers/*@3x.png`, `src/data/markerArt.ts`): 16 headings per vehicle, 8 × 3 strides per walker; `spriteOf` picks by heading minus map bearing and turns the remainder; `MarkerImages` loads only the markers in use; `useEye` (mapState) gives zoom and bearing. Trail = round-capped dashes / line-placed footprints on the recorded track. `DiscoverChoices.tsx`; Home without quick actions; flows go through `to-map.yaml`. Run 52645314736 (fa53d4a): Android 22/22, iPhone 19/19. Running: 52662448531. Next: look at every new screen, then the approved private TestFlight upload.
- **30 Dec, fa53d4a:** Kara's 10:01–10:30 notes. `tabPress` always `setHome(true)` unless recording; `gemFit` takes `kind`, `walkMin` is the whole walk, `routeMin` for drives; `gemsNear` returns `longer`; `gemFinder.test.ts`; `flows/16-home.yaml`. jest 702. Android map names: emulator needs `-gpu swangle_indirect` (run 52637366955). Previews in `docs/design` (source `miniature-vehicles.html`, three.js 0.170; the app would use pre-rendered sprites per heading). Running: live-test 52645314736, android 52645314724, ios 52645314723. Next: results, then final pictures after Kara picks. Wikimedia/Wikidata were answering 429 to this machine: retry the waiting places later or in CI.
- **29 Dec, store pictures, run 52617083028 (8e56638):** both phones PASS, P1–P12. iPhone map shows driven roads. Android had no location in the app (GPS only; the app's quick look asks for network location), so its map, Discover and planner pictures are not usable: test network provider added. Next run: 1 more for both, then `build-pictures.js`. To do after android.yml 52615914830 ends (an app change restarts it): `plan.tsx` says "No connection to the places server" when the server is only slow; reword to "didn't answer". The places server timed out in both phones' planners: launch risk.
- **29 Dec, store pictures, run 52607357726 (c08cf4f):** iPhone P1–P10 good (`live-test-iphone-b27`); stopped at P12 because a card is one element to a screen reader (flow now taps the card). Android: 5 of 26 trips unmatched as the roads server was slow, and each short opening threw its answer away (now 8 openings of up to 5 min, unmatched trips left out, needs 15). `node tools/store/build-pictures.js <android|iphone> <folder>` or `banner`; order and captions in `tools/store/shots.json`. The finished pictures are git-ignored until Kara approves a set. App fixes: `plan.tsx` scrolls to the first result, `overpass(…, totalMs)` caps the planner's wait at 75 s, stamps grid width in `stats.tsx`. Next: run 52615914895 (pictures), android.yml 52615914830 (full build on this code).
- **29 Dec, run 52506606555 (fa04074), Android 20/21 on three attempts (15-wanderer):** bought, but the confirmation card was scrolled off the top. `wanderer.tsx`: `Shop onHave` scrolls the page to the top after buying or restoring. `StatusShield` added to wanderer, memories, adventures and feed (white status bar over cream when scrolled). iPhone 18/18 on fa04074. Next: a run with these two fixes (15-bought, 15-scrolled pictures), and widget-preview (52506606404).
- **29 Dec, live-test 52538965384 (8555e93):** Android 21/21, iPhone 18/18. **android.yml 52543531763 (#129):** all jobs OK; 6 missed steps (the 85-map steps: pulling the list down refreshed it as the press landed). Found in its pictures: `pending` journeys (finished, waiting for road data) were left out of week and driven totals. `countsInTotals` in `core/lifeMapped.ts` now decides, used by My life mapped and Journeys. Passport, challenges and insights still wait for matching, on purpose.
- **Status bar:** `src/state/statusBar.ts` is now the only place that decides (screens ask, `_layout` applies). Before, the root layout drew again after Home had asked, so a cold start left dark icons on green. Look at `P1-home` in the next pictures run.
- **Store pictures:** `tools/live-test/pictures.sh`: the test version makes sample trips, the store version is installed over it. Put `[pictures]` in the commit message to run only that. Pictures land in `live-test-android-b<n>` / `live-test-iphone-b<n>` as `P1-…P12-…`. Still to do: captions, sizes (Play: no side more than twice the other), feature graphic.
- **29 Dec, android.yml 52506606404 (#128):** all jobs succeeded (Play package built, not uploaded). 36 walkthrough steps, nearly all planner ones, were missed: `unlock` pressed the sentence beside the preview switch, not the switch. Fixed (matches the switch's own label; checked with `ui.py` on a sample screen). Planner pictures come from the next android.yml run.
- **29 Dec, run 52486516333 (1762199):** Android 21/21, iPhone 17/18 (15-wanderer). Cause: auth-js returns a null session when an expired token can't be renewed, though it keeps it; `initCloud` believed it. Now `keptSignIn` in `services/cloud.ts` (storage decides). `fake-supabase` renews tokens; 3 tests in cloudTrouble. `signing.mjs` keeps the certificate after an upload (`uploaded` marker) and `outdated.mjs` tidies older runs; untested against Apple. `run-preview.sh` `unlock` now ignores case. Plan Xcode 27 / iOS 27 SDK before April 2027.
- **29 Dec, run 52469347758 (ee5d963):** iPhone 18/18 incl. store version; Android 21/21 but exit 1 (`BAD` unset in `new-key.sh`, fixed). Screenshot review → `useStatusBar` in `components/brand.tsx` (iOS scene lifecycle: the style must be a screen option on the native stack; `UIViewControllerBasedStatusBarAppearance` true), `byline()` in `core/photoLicence.ts`, sample data impossible with EXPO_PUBLIC_STORE, store builds ask overpass.private.coffee first. Store pictures now need data seeded another way. Kara: first real multi-stop Samsung drive mapped (unmeasured); beta review submitted.
- **29 Dec, run 52455080524 (0f29457):** Android 21/21 (incl. 15-wanderer, key rotation, store version), iPhone 16/16 with RevenueCat 12.5.2 compiled in. Play package 1.0.127 passes `check-play.sh` (run 52462185175). Added since: the store version on the iPhone simulator too (`store.sh`), key rotation moved to `new-key.sh`.
- **29 Dec, launch blockers:** `src/config/release.ts` (EXPO_PUBLIC_STORE), billing (`services/billing/*`, practice store, RevenueCat keyless), `play` job + `scripts/check-play.sh`, `tools/live-test/store.sh` (key rotation + store walkthrough), `flows/15-wanderer`, legal pages (`scripts/build-legal.mjs`), `EMAIL_READY=false` reset flow. RevenueCat pods come from git (`plugins/withPurchasesPods.js`): CocoaPods trunk stopped at 20.16.0. Branch APKs now publish to `android-candidate-…`; `android-next-…` stays 1.0.124. 678 tests. Runs: android 52455080534, ios 52455080556, live-test 52455080524.
- **29 Dec, run 52417944969 (3125740):** Android 15/15, iPhone 15/15 in one run, no second tries, 0 `phone CANCELLED`. App source unchanged since 300c501, so it covers TestFlight 1.0.129. Next: real-phone checks; the next full Android build waits until Kara has 1.0.124 (it replaces the release file).
- **29 Dec, run 52404846935 (e78e894):** Android 15/15, iPhone 14/15. 05-share: "A passenger" lost to the digitizer fault, so the driver screen was right. `tool-press.sh` now invalidates an attempt with any proven tool-cancelled press; one unexplained cancel keeps it a failure.
- **28 Dec, TestFlight 1.0.129** (ios.yml 52404845064, e78e894): VALID, internal READY_FOR_BETA_TESTING, external READY_FOR_BETA_SUBMISSION, 0 groups. Run 52392554779: Android 15/15, iPhone 14/15 (14-presses, same digitizer fault after 70 s idle, so not only a flow's first press). `tool-press.sh` now lets `run.sh` repeat a part once when the log proves it. Next: run 52404846935; Kara starts the external group and beta review themself if wanted; never submit it for them.
- **28 Dec, run 52371460575 (300c501):** Android 15/15, iPhone 14/15, 171 touches, 1 cancelled (08-driver). Cause: Maestro's virtual digitizer registered twice by backboardd (two `init: <BKDirectTouchState` for one `Tapping`), touch-up skipped ("didn't see a previous touch down"), then `digitizer did disappear` cancels the contact. 6 of 6 cancels across 10 runs, incl. b13's 02/04/08; always the first press of a flow. Fix: `flows/warm-up.yaml`; `touches.txt` now also logs `canceling paths contacts`. A `phone CANCELLED` without that line would be a real fault. Next: 15/15, then the signed TestFlight upload.
- **28 Dec (late night), 1.0.124 long check read:** passed (run 52334070401) and offered to Kara for one Samsung install; drive 3 still missed, 3b first fix +34 s. `savingCheck` in `services/preflight.ts`: a late answer is `unknown`, not `fix`; `components/Preflight.tsx` looks again up to 3 times. 645 tests. iPhone run 52349647239 (touch probe): 12/15, 160 touches, 0 cancelled; 01/05 = simulator delivered the link 25 s late, 02 = `Card` had no clear label (`label` prop added). Next: run it again; the b13 cancelled touches are still unexplained. The 12 missed steps in `run-preview.sh` are repaired, unproven until the next full build. Don't start android.yml until Kara has downloaded: it replaces the release file.

- **28 Dec (late morning), Pick me up + park and walk:** `live_sessions` gained pickup/mutual/agreed/suggestion, `live_place` 'agree'/'decline', `live_done`; `core/live.ts` `iWalk`, `arriveWithin`, `spotWarnings`; `stepTravel` in `core/vehicleMarkers.ts` (marker only, never touches the recording); `services/live.ts` `parkAndWalk`, `checkSpot`, kept places; `MeetingCard`, `SpotDetails` in `LiveParts.tsx`; flows 09 and 10. Planned only: Arrive together, Meet halfway, parked-car pin, Business Pickup. **iPhone never opened: `createWidget` at import with null props throws in UserDefaults and kills the bundle; `storable()` drops nulls and creation is guarded (`src/widgets/__tests__/iosWidgets.test.ts`). Next: confirm on the simulator, then a new TestFlight build; no invitations before that.** Pushes: a merge commit needs `[skip ci]` in its own message or it cancels running checks.

- **28 Dec (morning), live sharing + markers:** rules `core/live.ts`, `core/vehicleMarkers.ts`; `services/live.ts` (server or on-phone `livePreview.ts`), `services/mapLook.ts`; screens `app/live/*`, `app/map-look.tsx`; `components/LiveParts.tsx`, `MapPeople.tsx` (map pictures must come from feature properties: a picture named directly in a layer is skipped on Android). Server: `migrations/20261228_live_sharing.sql`, PREPARED, NOT APPLIED, off by default. Web viewer `site/rlt/live` (`LIVE_WEB_READY = false`). Tests: `live`, `liveSharing`, `rls_live_test.sql`, `live_load.sh`, `tools/live-test` (Maestro on both platforms, `web.cjs`). Next: Meet Up walkthrough, owner's approval for a test server, then two real phones.

- **28 Dec (overnight brief), bdb82f6 + 12e02eb:** `services/preflight.ts` + `components/Preflight.tsx` (readiness, problem report), `services/incidents.ts` (redacted log), left-open trips from 1.0.111 saved to their last movement (`finishIfLeftBehind`, `hydrateRecording`), `core/overlap.ts` totals, "Drives and stops" per leg, db v6 indexes, `largeHistory.test.ts`. Backup (`services/sync.ts`): `synced = 3` means on its way, so edits mid-send are sent again; request limits in `cloud.ts`; retry 1/5/15/60 min; refused records skipped; `cloudTrouble.test.ts` (8, seven shown to fail and one to hang on the old code). `supabase/tests/load.sh` (throwaway database, in the CI privacy job, with a deliberate leak). Photo review sheets: Harvest workflow input `sheets_for` + `tools/harvest/catalogue-sheets.mjs`. Catalogue build 17 reviewed: 108 photos in, 41 out; shipped 2,556 places, 553 with a photo. 580 tests. Replay 117 read: leftovers recovered from icon and widget, no crashes; found `getHere` unbounded and blaming the permission, now bounded with honest reasons (`exploreActions.ts`, `whereAmI.test.ts`, 584 tests). Android 118 failed its speed test (live distance 315 ms, limit 300): `refreshLive` now cleans fixes once (`walkDistanceOf`/`drivenDistanceOf`), same results, about 5x less work. Catalogue build 18 reviewed: 36 photos in, 27 out; shipped 567 places with a photo, 1,500 photos. Replay 119 (55e2297) read: planner fixed, leftovers recovered, drives 1, 2, 3b and 4 recorded, no crashes; same signing key as main. It is the phone-check candidate, so nothing that rebuilds Android (`src/`, `tools/widget-host/`) should be pushed until that check is done: the release would be replaced. Waiting for the next build: 32 accepted photos in `tools/catalogue/pending/photos-build-19.json` (append to each place's photo/more in `src/data/catalogue.json`, then delete the file), and have `run-preview.sh` print the `finish-saved` time from kv `diag:incidents:v1` after the walk test. Next: phone QA (`docs/TEST_MORNING.md`).

- **25 Dec (night):** 19:23 Samsung test fixes: `PinSourceButton` + menu sources (`services/linkImports.ts` now keeps a list of links per pin; old single links still read), `PlacePhoto` real photo and count badge always open `app/place-photos.tsx` (now full-screen swipeable, `start` param), `CompactPlaceCard` fallback, `components/KeyboardScroll.tsx` on `app/add-link.tsx`, `knownMatches` (curated + catalogue first), Mount Barker Summit fixed to Q3321686. `app/scenic-drives.tsx` + 5 sourced routes in `data/scenicDrives.ts` (section, source, check), `core/sun.ts`. Next: drive photos, Carrickalinga/Tourist Drive 50/Rondane once sources are reachable, own-photo private cover, Android pinch-zoom.

- **25 Dec (late night):** My Pins tab `(tabs)/boards.tsx` (Passport moved to `app/stats.tsx`, opened from Journeys and Profile); `components/PinsMap.tsx`; Save to Road Less Travelled: `core/linkImport.ts`, `services/linkImports.ts`, `app/add-link.tsx`, Android share target `plugins/withShareIntent.js` (SEND text/plain → `roadlesstravelled://add-link?text=`); world summary `services/worldSummary.ts` + `rlt-world` layer below zoom 8. Next: iOS share extension, photo batches from allowed official sources, competitor scorecard once the sites are reachable.

- **25 Dec (night), Samsung recording:** batches and transitions serialised in `services/tracking.ts` (the cause of duplicate 12:41 journeys, a 0-minute journey and false "unknown" blocked entries; `recordingRaces.test.ts` reproduces it on the old code); `startAutoCheck` returns started/busy/failed; the watcher's departure fixes seed the journey; journey times fit their fixes; one-off reversible repair of old rows (`repairJourneyTimes` / `undoJourneyTimeRepair`). Map by day: `core/mapRange.ts`, `services/mapRange.ts`, `components/MapRangePicker.tsx`, map layer `rlt-range`; links from Journeys and My life mapped. Next: Kara's start-to-stop Samsung drive and a diagnostics export.

- **25 Dec (evening), release blocker:** recommendation gate (`core/verification.ts`, `services/recommend.ts`, bundled Wikidata types `data/placeTypes.json`) on every suggestion surface; Find a hidden gem nearby (`app/gem-nearby.tsx`, `services/gemFinder.ts`); Report wrong place + review queue (`services/placeReports.ts`, `components/ReportPlace.tsx`, `app/place-reports.tsx`); regression tests; walkthrough 81–84 in five regions. Lookouts now need a reviewer. Next: allow parks.sa.gov.au (and council/tourism hosts) so official sources can be reviewed; grow reviewed destinations by region; check Kara's exact places when she names them.
- **25 Dec (afternoon):** planner Start + Finish (one-way, corridor stops, too-long message, ends saved; same in Plan from this board); My Pins from Feed, map chip and recording bar; worldwide Feed search (ISO countries, geocoder without bias, alias folding, region backfill, honest empty state); photo identity fixes merged.

- **2026-12-25 (overnight) — 1.0.78 and 1.0.79.** Exact R from `docs/brand/approved-mark-reference.svg` (generator and
  `BrandMark`). `components/AdventureHome.tsx` + `services/homeMap.ts`: Home overlay in `(tabs)/index.tsx` (`home` state,
  `mapRequest` / `openLiveMap()`, back and tab-press return Home, recording bypasses Home); tab renamed Home. Merged helper
  branches: regional feed + tips (`core/postRegions.ts`, `core/postComments.ts`, `FeedLocation.tsx`, `post-tips.tsx`),
  My Pins (`core/pins.ts`, `services/pins.ts`, `PinButton.tsx`, `app/pins/*`), beta readiness (atomic migrations,
  `data/__tests__/upgrade.test.ts`, `services/dataImport.ts`, recording fixes, docs). Passport `Stamp` (art.tsx; `Patch`
  now renders as a stamp). Brand page `/brand`. 355 tests. Next: spotlight merge into the Home hero, review 1.0.79
  screenshots (feed, pins, stamps, large text), real-phone check by Kara.

- **2026-12-24 (late night) — 1.0.75–1.0.77.** Brand: `tools/brand/build-brand.js` (mark/lockup masters,
  icon/splash/widget exports), theme tokens (forest/ivory/charcoal/sage/amber; `header`, `cta`, `accentText`),
  Barlow fonts, forest `ScreenHeader` with `OnHeader` text context and light status bar, `BrandMark`/`BrandLockup`,
  Explore photo-hero welcome. Samsung review: wording, `Measured` feed media, Discover tab, compact controls.
  Planner `minutes` budget with `DurationScale`. `core/canonical.ts` one card per destination; catalogue photo step
  (`tools/catalogue/photos.ts`, `core/photoMatch.ts`), 167 places with photos. 299 tests. Next: walkthrough
  screenshots, large-text check, a person reviewing the new photos (`tools/catalogue/reviews.json`).
- **2026-12-24 (night, later) — duplicates and photos.** `core/canonical.ts`: one card per destination (ids and
  aliases, Wikidata, normalised names with per-kind distances, core names, jetty → related point of its beach;
  businesses only with the same business); `mergeSamePlaces` now delegates to it; `Place` gains optional `feature`,
  `aliases`, `aka`, `related`. Contributions and catalogue lookups go by every id a card answers to; Discoveries
  and the place sheet show "Also here"; `photoClashes` keeps one photo off two cards; outings skip same-destination
  stops. Catalogue photo step `tools/catalogue/photos.ts` (+ `photos-run.ts`, `report.ts`, rules in
  `core/photoMatch.ts`), run by `ingest.ts` in CI with a cached answer store: 86 → 167 places with photos, 358
  photos, 0 reviewed; galleries show catalogue photos. Tests: `canonical`, `photoMatch`, `catalogueCanonical`,
  widget dedupe. Next: a person reviews the new photos (reviews.json `photos`), Tennyson Dunes candidates, check
  Discoveries near Henley on the Samsung.
- **2026-12-24 (night) — 1.0.73–1.0.74, life journal first pass.** `core/lifeMapped.ts` (periods, summary with
  unclassified kept and steps only when recorded, gentle headline, day grouping; tested), `/life` "My life mapped",
  Journeys sections by month with day cards (`DayThumb` day map, photo, places, note, trips), Explore `WelcomeCard`
  (featured nearby place with `whyGo`, three actions, week strip). 1.0.73 walkthrough passed and screenshots reviewed;
  1.0.74 fixes the headline units, lowercase description fragments and journey row truncation, and the start-up check
  wording. Still to do: empty-state screenshots (walkthrough seeds samples at start-up), recap share card,
  period-filtered map.
- **2026-12-24 (evening) — 1.0.67–1.0.72.** Freeze root cause: `placeTilesFor` enumerated every 0.1° tile at
  world view; now a window around the centre (`placeTilesWorld` test), places skipped below zoom 8, saved views
  below zoom 5 ignored. Wander: unexplored layers always mounted (visibility toggle) so amber stays under purple.
  Posts: `publicKindFor` admits named public places from Photon/Nominatim (`PostKind` adds 'area'), shown as
  "Mapped" to moderators. Age gate removed (posts, gems, photos; migrations keep `adult_confirmed` default false).
  Catalogue build 6 bundled: 1,196 places (259 corroborated, 937 candidates, 86 photos); beach suburbs, beach
  resorts and jetties count as beaches; `exclusions.json`; same-name-nearby de-dup. Diagnostics ignore background
  time; search rows have labels; walkthrough checks Semaphore in posts.
- **2026-12-24 (afternoon) — 1.0.65/1.0.66.** Samsung freeze: widget maps drawn in ~12 ms slices
  (`renderMiniMapAsync`), background cached, `widgetMapAt` persisted, first refresh after 4 s, "Loading your
  roads" instead of 0 km; `services/diagnostics.ts` start-up trace on Help (timings only); test
  `miniMapNonblocking`. Widget: Grange Hall gone (revalidated cache v4, `suitability`/`pickNext` shared ranking,
  wishlist separated), "Find a new road" fallback. Catalogue: `tools/catalogue` (CI workflow `catalogue.yml`,
  Overpass + Wikidata + Commons + official-site check, `exclusions.json`), bundled `src/data/catalogue.json`
  945 places / 14 regions (249 corroborated, 696 candidates, 0 reviewed, 81 licensed photos), screen
  `app/catalogue.tsx`, counts `docs/catalogue/COVERAGE.md`. Community: Feed tab, `core/communityPosts.ts` +
  `services/communityTest.ts` (two test explorers + moderator on the phone), `app/post-new.tsx`, prepared migration
  `20261225_community_posts.sql` + `rls_posts_test.sql` (29 checks, NOT applied). Themed days: Cafés & foodie,
  Markets & farm gates, Thrifting as first-class cards, chains excluded. 245 tests pass.

- **2026-12-24 — 1.0.61.** Shared adventures: `core/adventures.ts` (route points, estimates, `directionLegs` ≤9 waypoints
  per part, `draftLine`/`trimToPlace`, `routeCautions` with `checked` dates), `data/sampleAdventures.ts` (4 editorial),
  `services/adventures.ts` (saved, drafts, leg progress in kv), `components/AdventureCard.tsx`, `app/route/[id].tsx`,
  `app/route-draft.tsx` (from a complete non-work journey; private draft only), feed mixing in `CommunityFeed.tsx`.
  Themed days: kinds thrift/cafe/market/farm in `core/places.ts` (exclusions, diet tags as mapped, `THEMED_KINDS`, kept off
  Explore and "Everything" via `cachedPlaces(..., includeThemed)`), `core/hours.ts` (cautious `dayState`), `core/outings.ts`
  (interests thrift/food, `day`, `diet`, `servesDiet`, `closedThatDay`, `themedFacts`, repeatable kinds), plan.tsx day and
  diet chips; `CATALOGUE_VERSION` 3. Quality: `core/quality.ts` tiers + `components/TierLine.tsx`; `qualityGate.test.ts`.
  Recording: `zone-deferred` (no false alert when the watcher runs), prompt cleared by title. Photos: Port Willunga, Second
  Valley, Belair reviewed (16/36). 230 tests. Test script `docs/TEST_1060.md`. **Recording still unproven on the Samsung.**
- **2026-12-23 night — 1.0.57.** Background-only processes (after a restart/update) never ran `bootstrap`, so
  `store.autoTrack` was the default (off): checks were abandoned, the watcher stopped, journeys got user 'local'. Every
  background task now calls `ensureStoredState()` (src/services/backgroundState.ts) first; bootstrap repairs stranded
  'recording' journeys and adopts 'local' rows. 1.0.56 emulator: two background drives recorded ✅; restart: watcher
  starts (BOOT_COMPLETED) but hit the bug above; force-kill: Android restarts the service after ~32 min (OS back-off).
  1.0.57 emulator: drives 1, 2 and 4 (after restart, app never opened) each recorded and saved once ✅. Samsung still to test.
- **1.0.56.** The expo-location patch had never been compiled (Expo autolinks a prebuilt AAR from
  `node_modules/expo-location/local-maven-repo`): `package.json` `expo.autolinking.android.buildFromSource: ["expo-location"]`, and
  CI greps the APK dex for the patch's log string. **Any future native patch to an Expo module needs the same.** Samsung recording: `patches/expo-location+58.0.24.patch` now lets a restored
  location task start its foreground service from the background (refusal caught) and `GeofencingTaskConsumer` starts it on a
  zone exit (`LocationTaskConsumer.promoteFromBackgroundEvent`); `autoTrack` logs watch-on/watch-lost/blocked detail;
  `auto-recording.tsx` Share diagnostics; `tools/widget-host/auto-drive.sh` (background drives, kill, reboot). Hills/scenic:
  `core/outings.ts` (`hilly`, interests, scenic stops, loop stops), `data/scenicDrives.ts`, `components/RoutePreview.tsx`,
  `core/places.ts` (`genericName`, `withContext`, building-name viewpoints, `ele`). Photos: `tools/curate-photos.mjs`,
  `data/curatedPlaces.json` (13 reviewed), `core/curated.ts`, generated `data/curatedAssets.generated.ts` (CI), placeGallery
  `curatedPhoto`, `notePhoto`. Inspiration: `core/community.ts`, `components/CommunityFeed.tsx`. Passport: `MILESTONES`.
  192 tests. Test script `docs/TEST_1054.md`. **Recording still unproven on the Samsung.**
- **2026-12-23 late evening — 1.0.51, Samsung automatic recording fix.** Root cause: expo-location throws
  ForegroundServiceStartNotAllowed for any background start, and geofence events reach JS via a scheduled job. Fix: an
  Android low-power watcher service (`startUpdates('watch')`, `autoTrack.onWatchFixes`, `ensureWatcher`) switched rather than
  restarted (`tracking.releaseUpdates`), plus `patches/expo-location+58.0.24.patch` (changing a running service from the
  background). Deduplicated fallback notification, failure category in the log, Readiness `proven`. Tests:
  `services/__tests__/autoTrackAndroid.test.ts` (Samsung simulation); the zone suite now runs as iPhone. 181 tests.
- **2026-12-23 evening — test build 1.0.50.** Version label: `app.config.js` sets versionName `1.0.<run>`,
  `core/buildInfo.ts` + Profile footer, CI checks the APK with aapt2. Place photos: `core/photoLicence.ts`
  (several P18s, `wikipediaRef`, `heroIndex`), `services/placePhotos.ts` (Wikipedia → Wikidata, up to 4 photos),
  `services/placeGallery.ts`, `app/place-photos.tsx`; duplicates merged in `core/places.ts` (`mergeSamePlaces`).
  Contributed photos, test mode: `core/contributions.ts`, `services/contributions.ts`, `app/photo-add.tsx`, review in
  `app/gems.tsx`. A+ planner: `core/outings.ts` (pure: buildOutings, recompute, whyGo, cautions),
  `services/outings.ts` (plan, save, skip, move, tick, checkOutings after each trip, Discoveries), `app/plan.tsx`,
  `app/outing.tsx`. Automatic walks: `core/driveDetect.ts` ('walking' phase, `walkWorthKeeping`),
  `services/autoTrack.ts` (`walks` opt-in), `app/auto-recording.tsx`. 173 tests. Test script `docs/TEST_1050.md`.
  Not possible from the build server: a live Wikimedia check (rate-limited, HTTP 429).
- **2026-12-23 day — integrated test build (1.0.46+).** Purpose map + work privacy (`core/purpose.ts`, `services/journal.ts`,
  `app/purposes.tsx`, `services/sync.ts` capability check); walking (`core/walk.ts`, `services/steps.ts`, tracking/processing);
  trip photos (`services/tripPhotos.ts`); Memories and recaps (`core/memories.ts`, `app/memories.tsx`, `app/recap.tsx`);
  Adventures (`core/challenges.ts`, `services/challenges.ts`, `app/adventures.tsx`, `app/challenge-new.tsx`); Hidden Gems
  test mode (`core/gems.ts`, `services/gems.ts`, `app/gems.tsx`, `app/gem-submit.tsx`); destination photos
  (`core/photoLicence.ts`, `services/placePhotos.ts`, `components/PlacePhoto.tsx`); "Where to next?" widget and
  readiness/log (`widgets/*`, `services/widgets.ts`, `services/autoTrack.ts`, `app/auto-recording.tsx`). Local
  migrations v3 (walk, steps, photos) and v4 (challenges, place_stops), additive. **Prepared, not applied:**
  `supabase/migrations/20261223_journal_privacy.sql`, `20261224_hidden_gems.sql` (tests in `supabase/tests/`).
  142 tests. Test script `docs/TEST_INTEGRATED.md`. CI run 46: tests, privacy, APK and emulator
  walkthrough all green; screenshots `docs/screenshots/integrated-*.png`. The iPhone build is still unproven (its runs were
  cancelled or cut short by newer pushes; last failure was a 15-minute stop, not a compile error to fix).
- **2026-12-23 overnight — cohesive redesign (test build 1.0.39+).** Original art kit (`src/components/art.tsx`:
  patches, contours, route thumbnails, scenes) and brand components (`brand.tsx`). Journeys travel journal with
  purpose tags (`core/purpose.ts`), filters and notes; Discoveries with Nearby / Want to go / Been there;
  Adventure Passport (`core/passport.ts`, levels, next adventures, patch collection); restrained amber and
  Layers on Explore; collapsible card; illustrated onboarding with opt-in auto-recording. Wanderer preview
  (`services/wanderer.ts`, no billing): Adventure Planner (`core/planner.ts`), insights (`core/insights.ts`),
  offline discovery packs. Migration v2 (additive: journeys.purpose, journeys.note, discoveries.wish; phone only,
  cloud backup awaits approval). Emulator walkthrough uses sample data (`services/sampleData.ts`, emulator build
  only). Morning test: `docs/TEST_REDESIGN.md`.

| Date | What | Where |
|---|---|---|
| 2026-12-22 | **Explore redesign, first pass**: Wander mode (unfamiliar roads amber), places worth exploring from OpenStreetMap (test catalogue, clustered pins, place card, Save for later, Directions, 30-day cache), new search bar, serif display font (Fraunces), "Where to next?" card with automatic-recording status, starts near you. Fixed: Back reopened setup, search duplicates. Emulator walkthrough in CI. Kara's test: `docs/TEST_EXPLORE.md` | `src/app/(tabs)/index.tsx`, `src/core/places.ts`, `src/services/places.ts`, `ExploreMap.tsx` |
| 2026-12 | **Widget root cause fixed**: the app bundled the no-op `RoadWidgets.ts` stub instead of the Android/iPhone widget code (Metro tries `.ts` before `.tsx`), so widgets never updated. Also an empty widget folder on Android. Widget status and a Refresh button in Reliable recording | `src/widgets/`, `widgets.ts`, test `platformFiles.test.ts` |
| 2026-12 | New photos resized to 2048 px before saving and backup (≈5× smaller) | `discoveries.ts` |
| 2026-12 | Privacy policy, terms and store listing drafts | `docs/legal/`, `docs/store/` |
| 2026-12 | Worldwide basics: search no longer limited to Australia; km/miles setting (automatic by locale); dates and numbers follow the phone's locale; "My state" replaces the SA-only shortcut | `theme.ts`, `geocode.ts`, Profile → Distances |
| 2026-12 | Product vision, roadmap, risks, costs, free/premium split, launch checklist | `docs/` |
| 2026-12 | Widgets redesign: map-first explorer widget, compact road-badge tracker, sizes that adapt (patched expo-widgets passes the real size) | `src/widgets/`, `patches/`, `plugins/withRoadWidgets.js` |
| 2026-12 | Emulator CI job that screenshots widgets at several sizes, light and dark | `tools/widget-host/`, `android.yml` → `widget-preview` |
| 2026-12 | Automatic journey recording (opt-in, privacy pause, "checking for a drive"), first widgets, earthy icon, iPhone build in CI | |
| 2026-11 | Clickable invitation links (family site on GitHub Pages), server hardening, row-level security tests (29) | `site/`, `supabase/` |
| 2026-11 | Supabase backup and restore, family groups, export and deletion, offline maps, exploration routes, achievements, area completion | |

## Next up (Phase 1, in order)

1. 🟡 Widgets verified on the CI emulator (they update, draw the map, adapt from 1×1 to 4×4, light and dark). Waiting for Kara to check on her Samsung (APK 1.0.34+) and the girls' iPhones. Not yet seen on the emulator: the recording state, because the test app is still on onboarding.
2. 🟡 Photo pipeline: new photos are resized to at most 2048 px (done); thumbnails and backup quotas come with the gallery (Phase 2).
3. ⬜ Road tiles from OSM extracts on static hosting (move off public Overpass), and a geocoder on a commercial-use plan.
4. 🟡 Versioned migrations: the phone database already migrates by `PRAGMA user_version` (`src/data/db.ts`); server `supabase/schema.sql` is idempotent. Add numbered server migration files before the first schema change.
5. ⬜ Production Android signing key (needs Kara's OK and a planned reinstall after backup).
6. ⬜ Verified email sign-up and custom SMTP (needs a domain).
7. ⬜ Crash reporting (Sentry free tier, location data stripped).
8. 🟡 Privacy policy and terms drafts done (`docs/legal/`, for Kara and a lawyer to review); age gate still to do.

Then Phase 2: trips, journey notes and timeline, place favourites, collections and wishlist,
galleries, and groups v2 with per-group sharing.

## Waiting on Kara

- Install 1.0.77 over the top on the Samsung: review the new brand, Explore welcome, feed, planner time scale and
  Discover (Henley now one card); check Wander colours, tag Semaphore/Shelly's in a post, and look
  for metro beaches in Discoveries nearby. (Start-up responsiveness confirmed by Kara on 1.0.67.)
- Approve (or not) applying migrations 20261223/20261224/20261225 and a private post-photo bucket to the live
  project, or creating a free staging project first; decide moderators and response time for posts.

- Create the public `mystic-cyber-beep.github.io` repository (family site), then make this repository private.
- Supabase auth URL settings (see README "Server").
- Developer accounts (Google US$25, Apple US$99 a year), name/trademark check, domain.
- Approve Supabase Pro when the beta starts.
- Test the new widgets on the Samsung (branch APK installs over the top and keeps data).

## Rules for every session

- Preserve all existing user data. Make no destructive database changes; schema changes are additive and migrate.
- Purchase nothing, publish nothing, switch on no live payments, broaden no tokens without Kara's approval.
- Never touch Rediscovery Isle.
- Never weaken security to make testing easier. Only the public anon key goes into the app.
- The app is worldwide: no Australia-only assumptions in code (content such as specific achievements is fine).
- Keep CI green: `npm test` (needs local Postgres, see README), `npx tsc --noEmit`, privacy tests.

## Known gaps and notes

- Older, not fixed: words typed on a full page (a new discovery) are lost when a widget or a link to one of the tabs goes to the map. Sheets are safe since 31 Dec (`src/core/sheetClose.ts`).
- Achievement descriptions use fixed km goals (e.g. "Explore 100 km"); show them in miles for miles users when achievements are redesigned (Phase 3).
- The map reopens where it was left (first run: world view; upgrades: the latest explored road).
- The "Into the Outback" achievement is Australia-specific content.
- Android signs with the public Expo debug key (see ROADMAP R6).

## 27 Dec 2026: colour palettes and driving time (founder notes 10:17 and 10:22)

- ☑️ Profile → App → Colours: Forest (default, unchanged), Coastal, Outback, Sunset. `themeFor(palette, dark)` overrides the semantic tokens only; saved as kv `palette`; the floating tab bar uses theme tokens now. Tests: Forest identical to before, WCAG contrast for every palette light and dark, saving/changing back (11 tests). Widgets stay Forest.
- ☑️ Driving time: `core/driveTime.ts` (parked stop = within 60 m for 3 min or more; a GPS gap over 2 min with movement is estimated time and distance). Migration v5 adds `moving_ms, stopped_ms, est_ms, est_m` (NULL until worked out); worked out when a journey is processed and, for older journeys, after start-up from their own fixes (journey itself unchanged, tested). Shown on the journey, day cards, Journeys header (follows the purpose filter) and My life mapped. 8 tests.
- 🟡 Overlapping journeys aren't merged in time totals yet; per-leg times in an outing to do.
- Walkthrough adds 98-colours-* screenshots (picker, each palette on Journeys and Home, light and dark, back to Forest); runs in the build after 111.
- 📋 Secret Spots on-arrival discoveries; work summary/export prototype after Samsung accuracy is proven.
- iPhone: build 98 passed. 27 Dec: Kara enrolled in the Apple Developer Program (individual) and Google Play Console (personal). Next: App Store Connect app record, API key as GitHub secrets (Kara adds them), signed TestFlight upload from CI. 27 Dec: Kara added the four secrets; registration run 52071619069 registered app.roadlesstravelled and app.roadlesstravelled.widgets with App Groups switched on ✅. Next: Kara creates the app entry, then the TestFlight run. App entry created by Kara (Road Less Travelled: Explore); signed TestFlight run 52074166621 (iOS 102) started.
- 507 tests, tsc clean.

## 26 Dec 2026 (night): photos in the app, build 1.0.107 reviewed, CI releases fixed

- Harvest round 4 reviewed by eye on contact sheets: 119 of 154 places accepted (wrong place, plaques, vehicles, insects, archive prints and portraits rejected). Only Wikimedia Commons photos are used; a photo is never put on two places. The app now ships 821 photos on 383 of 2,423 places (was 555 on 284); promoted 275/552 (50%, was 43%).
- A worldwide pick's extra photos now follow the catalogue entry's own photos instead of being dropped (test added). 488 tests, tsc clean.
- Build 1.0.107 passed. Recording 3b latency: first saved fix 10 s after sensing (40 s after moving off, the test's deliberate 30 s gap), last fix 121 s after sensing, 33 fixes, journey processing. Floating bar (97-*): six tabs, clear of content, light and dark. Permission-refused readiness screen shows "Not ready: 1 thing to fix".
- Walkthrough: 80 missed taps recorded with a screenshot and layout each. Causes fixed in the scripts: sheet layout offset while the keyboard is up (Android pans the pop-up; tapping what you see works), tab label matching, board card centre opening its cover gallery, controls now below the fold, and a stray back. App note: inside a pop-up the accessibility positions are ~750 px off while the keyboard is up (TalkBack); 📋 to look at.
- Mount Barker Summit's photo (hazy sky, 960 px) removed: it made a poor Home hero.
- CI: GitHub refuses a release tag on a commit that changes a workflow file. Releases now tag the default branch when that happens, are created before the old one is removed, and harvest keeps its cache on failure.
- Harvest round 5 reviewed: 77 more places accepted (89 shown; 72 places rejected in round 4 with unchanged photos skipped). Shipped now: 2,497 places, 456 with a photo, 1,027 photos. 536/619 requested places looked up; round 6 running for the rest.
- Fix: a post near Dunedin was labelled "New Zealand: South Island (picks)". Picks groups are no longer used as a post's region when the map address is known, and "(picks)" never shows (test). 488 tests.
- Catalogue build 16 (+66 photos on 28 places) merged locally with nothing lost, held back until its new photos are checked by eye (Wikimedia rate-limited the thumbnail check; retrying slowly).
- iPhone 96: GitHub had no Mac runner (capacity), not a code fault; the next push rebuilds.
- Harvest round 7 reviewed (75 places on 13 sheets): 68 places accepted with 280 photos. Rejected: rugby matches, a playground, a shop strip, sea shells, a cathedral interior mislinked to Lokrum, crowds, generic countryside for Pienza, archive prints. The 28 places catalogue build 16 found photos for were checked here too; 17 passed, so build 16's unchecked photos are not merged (superseded). Shipped now: 2,543 places, 510 with a photo; worldwide picks 222 (216 with a photo), new Italy, Croatia and Norway groups. 488 tests, tsc clean. 625/647 requested places looked up; round 8 running for the rest.
- iPhone 97 (rerun after the capacity failure) published.
- Build 1.0.110 passed. Recording 3b: first saved fix 9 s after movement was sensed (40 s after moving off), last fix 124 s, 34 fixes; drives 1, 2, 3b and 4 (after a phone restart) recorded; drive 3 (killed, no movement sensing) still missed, as expected. Recording grew while browsing (4 → 66 → 81 → 110 points). 40 walkthrough misses, all from the script: buttons below the fold (journey rows, board plan buttons, "Put these days on the board"), Pin now opening the "Pin to a board" sheet, and one planner run longer than 5 minutes; the rest were knock-on. Script fixed (scroll-to-find, choose Want to go then Done, 8-minute planner wait); build 111 re-runs it.
- Harvest round 8: all 647 requested places looked up. 16 Norway places accepted (64 photos; archive prints and architect drawings rejected). Shipped now: 2,556 places, 526 with a photo; picks 238 (232 with a photo). In the next build after 111.
- 📋 Open: the journey check finds one 0 km "Short trip" with 1 point (also in build 107). Likely a journey stranded when the app was killed during "Checking for a drive", which the start-up repair keeps on purpose ("nothing recorded is lost", tested). Not changed without proof of the cause; to confirm from the next build's log.

## 26 Dec 2026 (evening): Kara's QA evidence and floating navigation

- Floating capsule tab bar (six tabs, shared bottom clearance `useTabClearance`, hidden while typing). To verify in walkthrough 97-*.
- Android sheets above the keyboard. Build 1.0.100 showed results visible but a tap only closed the keyboard; the sheet now waits 300 ms before settling (screenshot 72-start-chosen).
- Ubud 3 h → Campuhan Ridge Walk (curated, from Kara's sources); Kajeng pending until access is confirmed.
- Tests (486): in-place upgrade keeps everything with no duplicates; two-person shared Bali board → days; restore message honest about photo bytes; one destination per photo file in the catalogue.
- Recording test now measures wake-up → first saved fix, the last fix and the fix count, and checks Physical activity refused.
- Build 1.0.100: all green. Recording kept growing while browsing (3 → 51 → 64 → 98 points); 3b clean (only watching before the kill, nothing for 60 s, woke on movement, recorded, saved); journey check 13/0.
- Catalogue #11 merged: 271/2334 with a photo; promoted 199/489; SA 115/785.
- Next: harvest #3 review → accepted.json → apply, then shipped counts by region.

## 26 Dec 2026: "execute the remaining work, no interim installs"

No install links until the gate is met (Kara's pause). Status marks: ✅ tested, ☑️ built (emulator/CI) not proven on a phone.

- ☑️ **Recording after Android kills the app** (the release blocker). Cause (from 1.0.92 logs): Android
  delays restarting a killed location service (32 min seen) and only allows a few background
  fixes an hour. Fix: a small native module (`modules/rlt-motion`) asks Google Play services
  for activity transitions (in a vehicle, walking, running, cycling, still); a transition wakes
  the app and Android's documented short exemption lets it restart the watcher. Asked for only when
  automatic recording is turned on (explanation first); readiness row; re-registers after a phone
  restart or app update. Keeps only movement kind + time on the phone (never a position).
  Emulator proof (run 98, clean test): killed while only watching → nothing for 60 s → movement
  sensed 07:03:29 → watcher back in 4 s → recording automatically by 2 min. A real Samsung drive is the
  final proof. Without movement sensing, a drive straight after a kill is still missed (Android's
  restart delay), as before.
- ☑️ Automatic false starts (fewer than 3 fixes or under 50 m) are not saved as empty "Short trip"s.
- ☑️ Walkthrough: journey check (13 journeys, 0 problems: no empty, overlapping or out-of-range
  points); recording-while-browsing now drives a moving GPS track so the point count must grow.
- ☑️ **Keyboard**: every bottom sheet with a text box (start/finish search, new board, notes,
  report) sat behind the keyboard on Android; it now sits above it, and closes the keyboard on close.
- ✅ (jest) **Catalogue** rebuilt for 26 regions: 1192 → 2334 places, promoted 259 → 489; places with a
  photo 164 → 269, promoted with a photo 99 → 199. New: Blue Mountains, Hobart, Sunshine Coast
  hinterland, Margaret River, Queenstown, Coromandel, Dolomites, Cinque Terre, Split, Plitvice,
  Lofoten, Geiranger. A rebuild can no longer lose a photo (`keepPhotos`, honours rejections).
- ☑️ **Nine worldwide scenic drives** (Great Ocean Road … Makarska Riviera), town waypoints checked.
- ✅ (jest) **Worldwide picks** path: harvest → accepted.json → `src/data/worldPicks.json`, merged into
  the catalogue without duplicating a destination; OSM car parks within 600 m become the
  navigation target (labelled as from the map).
- ✅ (jest) **Planner** (helper branch): best order of up to 7 stops, slower road pace by country,
  board → days (stay in one place / move on), 13 scenario tests.
- ✅ (jest) **Backup restore now brings back My Pins** (before, a restore silently left them out).
- 🟡 **Photo harvest**: CI tool built (`tools/harvest`); the first full run stalled on one hung
  request for 4.5 h; fixed (timeouts, self time limit, cache) and re-running.

## 25 Dec 2026 (late): 21:40 / 20:59 round
- Done: 12 reviewed Commons drive photos (all 5 new routes) with credits and the swipeable gallery, proven on the 1.0.92 emulator walkthrough; own-photo pin covers; fixes for a second share, the "Saved place" label and duplicate search results (Mount Barker, and Morialta, merged by name within 5 km).
- Not proven: the Instagram → Morialta → board → Open post → gallery path. The walkthrough script was at fault (an off-screen tap and a blind Back) and is fixed for 1.0.93.
- Place-photo pass: blocked by Wikimedia 429s for about 2 h. 0 added; the 88-place shortlist is kept in the session scratchpad, not the repo.
- Recording: the drive after a process kill was missed. Android restart back-off of 32 min; the geofence woke the app after 7.5 min. Next: an earlier wake signal, then a Samsung check.
- Kara: no interim downloads. Send one link only when the walkthrough proves the flows.

## 25 Dec 2026 (night): build 1.0.94
- CI all green. The walkthrough proves the Instagram share → save → board → Open post → gallery path, and Morialta listed once.
- Ready for Kara's single on-phone pass (install over the top).
- Open: recording right after a process kill (Android restart back-off), place-photo gaps (Wikimedia 429s), worldwide routes.
- Note: CI's jest type-checks test files and local runs don't; run `npx tsc --noEmit` against the tests before pushing.

### Build 111 (27 Dec, Android walkthrough)
- The walkthrough job hit its 190-minute limit and was stopped, but its screenshots and the recording report uploaded.
- Recording: drives 1, 2, 3b and 4 (after a restart) all recorded. 3b: first saved fix +32 s after sensing (62 s after moving off; build 110 was +9 s), 27 fixes.
- Cause of the misses (80): the "Arrange the board in these days?" dialog shows its button as ARRANGE, so the script never closed it and every later step was blocked behind it. Fixed (both spellings, plus a back-press if the dialog is still up), along with the journey row and More insights steps. Job limit raised to 240 minutes.
- Journey check and the Short trip follow-up were not reached; check them in build 112.

### Build 112 (27 Dec, first build with colour palettes and driving time) ✅ passed
- Palettes: Coastal, Outback and Sunset screenshots on Profile, Journeys and Home, light and dark, then back to Forest. Header, buttons and tab bar recolour; photos and map road colours unchanged. ☑️ on the emulator, not yet on a phone.
- Driving time: journey detail shows "9 min driving time · – stopped · 11 min start to finish"; Journeys header shows "49 min driving". ☑️
- Recording: drives 1, 2, 3b and 4 recorded; 3b first fix +9 s after sensing (39 s after moving off), 35 fixes.
- Journey check: 14 journeys, 1 flagged problem (the 1-point, 0.2 min Short trip). A second 0 km Short trip (2 min, 48 points) also appears. 📋 Look at whether a stationary "Checking for a drive" period is being saved as a journey; data kept as is (never-lose-data rule).
- Walkthrough misses (80): planner buttons above the visible part (fixed with a scroll-up seek), a stacked screen left open before the Discover tab (fixed: back out to the tabs first), and Android dialog buttons in capitals, e.g. REPORT THIS POST (fixed: the matcher retries ignoring case). The palette picker shots now scroll the colour cards into view.

### Build 113 (27 Dec) ✅ passed, and what its review found
- Recording: drives 1, 2, 3b and 4 recorded; 3b first fix +9 s after sensing, 35 fixes. Palette screens good. Walkthrough misses 80 → 50.
- 🐞 **Distance fault found and fixed (for build 114):** when a recording's first GPS fix is an old one from somewhere else, the jump filter trusted it and threw away the real fixes after it. Reproduced in a test: a 1.3 km drive came out as 0 m, or as 11–13 km. Walks had the same fault. The live number and the saved one were also worked out differently (live 8.3 mi in the test drive). Now a lone first fix gives way once later fixes agree with each other, and live = saved. Raw fixes were always kept. 19 new tests (526 in all). ☑️ not yet proven on a phone.
- The 63-point "Short trip" at 0 km is very likely this fault (it matches the test drive with 63 points); the 1-point one is the script's own 10-second start and stop. Neither comes from a parked "Checking for a drive": those are already dropped. Build 114 saves the test drive's fixes to confirm (`70-recording-fixes.txt`).
- 📋 Already saved journeys keep their old numbers. Offer a safe re-measure of affected ones from their stored fixes (points never changed).
- 🐞 **Feed search fixed:** with the keyboard open, the first tap on a result only closed the keyboard. Same fix on Shared boards and the journey page.
- Script faults fixed: search box cleared between searches, buttons found by scrolling, no swipes across the time slider, back to the tabs first, location kept fed, app brought back if Chrome is in front.

### Stuck walk / blank opening screen (27 Dec, physical Samsung) ☑️ code + fault tests, not proven on a phone
- src/core/bounded.ts (time limits, native lane), src/core/stopWatch.ts (stopping), tracking.ts (save first; syncUpdates reconciles the location service with what's recorded; updateRec can't revive a finished trip), bootstrap.ts (hydrate from storage, then services; retry), _layout.tsx (opening/recovery screen, ErrorBoundary), index.tsx (Finish inside the card), canonical.ts (place merging 10x faster), widgets.ts (once a minute while recording), patches/expo-sensors (steps with the screen locked, built from source).
- Tests: src/services/__tests__/stuckWalk.test.ts, src/core/__tests__/stopping.test.ts. Emulator replay: 72-walk-check.txt and 72-*.png.
- Installed on the founder's Samsung: 1.0.111 (25f7776). Its finishNow, restoreRecording and _layout have these faults, and it predates the distance fix 0cee6a8.
- **Next:** read 72-walk-check.txt in the next build's results, then upload a new TestFlight build and give one short phone checklist. Remaining brief items are listed in the handover.

### iPhone TestFlight (27 Dec) ☑️ build 1.0.109 uploaded, ready for internal testers
- App entry exists (Road Less Travelled: Explore). Key checked: Admin, team ID matches. The app archives.
- Xcode's cloud signing is refused with this key (NOT_AUTHORIZED), so signing now uses a temporary distribution certificate and profiles made through the API and removed after each run (`tools/ios/signing.mjs`). Run 52082262006 proved that part.
- App Group made by Kara and assigned to both IDs. Run 52090782584 (fresh archive of a9dee08) signed and uploaded 1.0.109; Apple's status: VALID, READY_FOR_BETA_TESTING, encryption question answered. No tester groups yet.
- **Next:** Kara makes an internal group and adds testers, then the first test on a real iPhone. Status check any time: ios.yml with `check_key=true` (read-only).

### Samsung Start freeze, physical 1.0.119 (28 Dec) 🔴 open, changes ☑️ in code
- Router: `navigate('/')` pushes a second `(tabs)` whenever another screen is on top. Now `dismissTo` everywhere, `src/app/+native-intent.ts` for links while open, guard in `src/core/__tests__/oneMap.test.ts`.
- `src/services/startTrip.ts` + `src/components/StartPanel.tsx` replace the `Modal` StartSheet. `startJourney(…, wanted)` lets a cancelled start create nothing.
- `src/services/trace.ts` (walkthrough builds only) and `tools/live-test/flows/11-start.yaml`: `test-server?history=1` seeds years of use, `?maps=8` puts the old fault back, `?report=x` shows the timings.
- Run 52207513894 (4d58066): Android 12 of 12 parts pass, iPhone 4 of 12. "Back to the map" now works while a drive records; why it was ignored before was never identified.
- **Second cause found from those timings:** the map library turns a source's data into text on every redraw, because its children are new each time. Five years of roads is about 10 MB, redone for every GPS reading, press and open copy of the map: 0.3–1 s stalls on the emulator. Now `src/components/MapSource.tsx` does it once per change (guard: `mapSource.test.ts`), and `src/services/roadLayer.ts` + `src/core/roadText.ts` build the roads in pages of 1,000, shared by every map, only when the roads change.
- The 3–4 s "stalls" seen when starting a shared trip came just as the phone's share sheet opened, which pauses the app's clock; stalls are now only counted while the app is in front, to check that.
- A trip started from the widget while the choices are open now closes them. New flow `12-start-choices.yaml`: passenger, walking, widget press while choosing, screen lock.
- iPhone failures in that run were the walkthrough's: a press on something under the fixed footer (02), and a share sheet it never closed (06 onwards). Steps corrected.
- **iPhone photos after an update:** photos were saved with their full address, and an iPhone moves the app's folder on each update, so they would have seemed to vanish. `src/services/photoHome.ts` corrects saved addresses at opening (discoveries, trips, kv); files untouched, nothing re-synced. ☑️
- `tools/live-test/update.sh` + `olddb.py`: puts the first version's database (120 trips) in place, installs over the top, opens twice, compares everything. Runs last on both phones as `13-update`.
- **Run 52213549498 (7e1cb55), Android: 14 of 14 pass.** With five years of history: press to choices 38-80 ms (was 268-1,225), choice heard in 6-23 ms (was up to 1,060), choice to recording 255-626 ms (was 880-2,368), worst pause after opening 0.8 s (was 3.7 s). The roads take 6-8 s to appear, in the background. Pauses of 0.3-0.9 s remain on the software-drawn emulator, also with no history. Database 1 -> 6 over the top: everything kept.
- Same run, iPhone (ran later, once a Mac was free): 5 of 14 (00, 01, 03, 12, 13-update). Causes: 02 `PersonRow` was one accessible item, hiding "Let in"; 08 the "Discard" row appeared as `locked` cleared and moved Save by 46 pt (10 and 11 followed: still recording); 04 one press on the adult gate reached the window but no `live_adult` call followed (05, 07, 09 followed), passed in b6 and b7, cause unknown; 06 looked for "Explore", which is labelled differently on iPhone.
- Fixes: Discard above Save; `holdsButtons`/`rowWords` in `ui.tsx` for rows with buttons inside (iPhone only), guard `nestedButtons.test.ts`; walkthrough parts now start clean (`clear.yaml`), `gate.yaml` fails on an ignored press, `report.yaml` records the presses heard after any failure. Run 52228413568.
- **Run 52228413568 (5531aae):** Android 14 of 14; iPhone 11 of 14. 02: first press on "Convoy" reached the UIWindow at (201, 484), nothing followed (same signature as the adult gate in b9). 06: centring scroll timed out. 10: Maestro lost its driver.
- Added: every touch is traced in walkthrough builds (`Touches` in `_layout.tsx`: touch / touch-up / touch-taken, with times), `14-presses.yaml` (12 first presses), one retry only when the tool's own log says it lost the phone, and `ListItem` rows with a button at the end are reachable with VoiceOver. If the trace shows `touch-taken`, look at `RCTSurfaceTouchHandler` cancelling for an outside gesture (iOS 26 content pop in react-native-screens).
- **Run 52239443395 (c3097a3):** Android 14 of 15, iPhone 13 of 15; `14-presses` 12 of 12 on both. Android 08: `locked` flipped with each speed reading (0.07 / 13 m/s), the screen under "Back to the map" had been swapped 0.9 s before the touch, no `press-in`. Now `src/core/moving.ts` (lock at once, let go after 15 s slow, 30 s without a fix), one answer shared by all screens. iPhone 10: `iWalk` relied on the marker last posted, and nothing is posted near a private place; it now also takes "recording a walk" from this phone. iPhone 02: `simctl openurl` timed out (now counted as the tool losing the phone, one retry).
- **Run 52300333668 (269bd7b):** Android 14 of 15; iPhone never got a Mac. Android 08: "Eyes on the road" missing, because only the last reading of each batch counted and the emulator said 0.3 m/s while moving 15. `moving.ts` now steps through every fix and also uses distance over 6 s or more (25 m or more, accuracy 30 m or better); `store.live.fastAt` holds the answer.
- android.yml 52300331400 (1.0.123) was built from 269bd7b, before that fix: useful as a check, not as a download.
- **Run 52321265983 (730a92f):** Android 15 of 15; iPhone 12 of 15. iPhone 02, 04, 08: `press-in` then `touch-taken` 150 to 250 ms later at the same point (`onTouchCancel`), so `onPress` never ran. Ruled out by reading: `SystemMenuTouchGate` (only installed with an Expo SwiftUI host in the window; ours are widgets only) and the back-swipe cancel in react-native-screens (needs an edge pan). `tools/live-test/touch-probe.py` now adds a logger to the generated simulator project (`touches.txt`: what the phone delivered, every gesture on a taken touch, the call stack). Don't paper over it in JS before the cause is known: a touch iOS cancels must not press Discard.
- android.yml 52300331400 (1.0.123): all jobs succeeded. `missed/` has 12 walkthrough steps whose target wasn't on screen (labels or scrolling in `run-preview.sh` out of date: "Been there", "Nearby", "Browse countries", "Tips", "Save for later" and others); no ignored press. 📋 Bring those steps up to date.
- Next: the full android.yml build started on the head commit; if it passes, it is the one offered.
- android.yml 52217571926 (1.0.122, 7e1cb55): all jobs succeeded. Superseded by later fixes, so not offered. Next: both phones, then dispatch android.yml on the fixed commit. 642 automated tests pass.
- **Next:** read the iPhone run, look at any `work` or `stall` line left, then upgrade-over-install on both before any new build is offered.
