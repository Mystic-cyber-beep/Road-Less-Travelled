# Recording test matrix

What has been proven about recording, and where. Three levels, kept apart on purpose:

- **Unit/integration (jest):** the app's real tracking, detection, database and processing code,
  with GPS, the background task runner, geofencing, notifications, the step sensor and the
  network simulated. Proves the logic, not Android's or iOS's behaviour.
- **Emulator (CI):** the real APK on the Android 14 emulator in `.github/workflows/android.yml`,
  driven by `tools/widget-host/run-preview.sh` and `tools/widget-host/auto-drive.sh` (simulated
  GPS, real Android background-start rules). Results are in each run's `auto-report.txt` and
  screenshots (`auto-*.png`).
- **Physical phone:** only what the owner or a tester has actually seen on a real phone, with
  the build noted. Nothing here is inferred from the other two levels.

Marks: ✅ passed · ☑️ built and tested below this level only · 🟡 partial · ❌ failed ·
⏳ not yet tried · — not applicable.

Last reviewed: 30 December 2026. Rows marked "30 Dec" are in the code only, for the build after iPhone candidate 22ab859.

## Manual recording

| Scenario | Jest | Emulator | Physical phone |
|---|---|---|---|
| Start a drive: foreground service, persistent notice, `killServiceOnDestroy: false` | ✅ `journeys.test` | ✅ (walkthrough `4-recording-*`) | ⏳ |
| With only "While using the app": starts by hand, and says it stops if the phone closes the app (30 Dec) | ✅ `permissionsAndPlaces.test` | ⏳ | ⏳ screen-locked check needed on both before relying on it |
| Phone full, or a save refused: never says "recording" or "paused" unless that was saved; fixes wait in memory and are stored once (30 Dec) | ✅ `recordingFaults.test` | ⏳ | ⏳ |
| An old first fix (minutes or years old) doesn't lengthen the trip (30 Dec) | ✅ `recordingFaults.test` | ⏳ | ⏳ |
| Pause: no fixes kept while paused; resume starts a new segment | ✅ `journeys.test`, `recordingReliability.test` (two pauses, three segments) | ⏳ | ⏳ |
| Finish while paused (even hours later): journey ends at the pause, not at Finish | ✅ `recordingReliability.test` (fixed 25 Dec) | ⏳ | ⏳ |
| App killed mid-drive: state restored, service restarted, same journey continues | ✅ `journeys.test` | ⏳ | ⏳ |
| App restarted while paused: stays paused, no service; resumes afterwards | ✅ `recordingReliability.test` | ⏳ | ⏳ |
| Screen locked / another app (Google Maps) in front | — (needs a real OS) | 🟡 background only (app sent Home) | ⏳ |
| Finish without reception: saved as pending, roads coloured once online | ✅ `journeys.test` | ⏳ | ⏳ |
| Journeys left "Recording now" after a crash are saved (with points) or removed (empty) | ✅ `autoTrackAndroid.test` | ⏳ | ⏳ |
| App closed by Android mid-trip: a zone that travels with the trip restarts the recording when it's left; the gap isn't filled in (30 Dec) | ✅ `closedByPhone.test` | ⏳ | ⏳ how long the gap is can only be measured on a phone |
| Everything pressed at once; Finish twice then Start; clock put forward or back an hour; another time zone; no reception; full phone; killed while saving; 12 h with 21,600 fixes (30 Dec) | ✅ `recordingStress.test` | ⏳ | ⏳ |

## Walks

| Scenario | Jest | Emulator | Physical phone |
|---|---|---|---|
| Walk: own notice, colours no roads, not counted as driving | ✅ `journeys.test` | ✅ sample walks shown (`33-walks`, `34-walk-detail`) | 🟡 picker seen on the Samsung (23 Dec); recording not confirmed |
| App restarted during a walk: the walk service (not a drive one) restarts | ✅ `recordingReliability.test` | ⏳ | ⏳ |
| Steps: counted only when switched on, never estimated | ✅ `journeys.test`, `recordingReliability.test` | — (no step sensor) | ⏳ |
| Walks of 1 to 5 minutes measure right. Before, about 20 m was cut off every walk, a quarter of a one-minute one (30 Dec) | ✅ `walk.test`, `recordingStress.test` | ⏳ | ⏳ |
| Steps the phone reports after Finish are added if they were taken before it, and only those (30 Dec) | ✅ `recordingStress.test` | — | ⏳ needs `t` from the patched step sensor |
| Discarding a walk stops the step counter | ✅ `recordingReliability.test` (fixed 25 Dec) | — | ⏳ |
| Drives and walks back to back stay separate and process correctly | ✅ `recordingReliability.test` | ⏳ | ⏳ |

## Automatic recording

| Scenario | Jest | Emulator | Physical phone |
|---|---|---|---|
| Turning it on: quiet low-power watcher (Android) / stopping-place zone (iPhone) | ✅ `autoTrackAndroid.test`, `autoTrack.test` | ✅ (`auto-1-on`) | 🟡 Samsung settings screen shows it on |
| A drive in the background starts, records and saves after 5 minutes parked | ✅ both suites | ✅ drives 1 and 2 (1.0.57–1.0.62) | 🟡 owner saw one automatic start (24 Dec); she stopped it by hand, so auto-stop/save is not proven |
| Consecutive automatic drives, no app opened in between | ✅ `autoTrackAndroid.test` (two), `recordingReliability.test` (three, iPhone path) | ✅ drives 1 and 2 | ⏳ |
| A walk to the shops is checked and dropped (never a drive) | ✅ both suites | ⏳ | ⏳ |
| Automatic walks (own opt-in): kept however short once recognised, which takes about 250 m and 3 min (30 Dec; it was 10+ min and 500+ m) | ✅ `autoTrack.test` | ⏳ | ⏳ |
| Stray fast GPS readings minutes apart don't end a long walk (30 Dec) | ✅ `driveDetect.test` | ⏳ | ⏳ |
| Steps on an automatic Android walk cover it from its start, and none after its end (30 Dec) | ✅ `recordingFaults.test` | — | ⏳ |
| Start pressed for the other kind while an automatic trip runs: that trip is saved, not dropped (30 Dec) | ✅ `recordingFaults.test` | ⏳ | ⏳ |
| Paused check resumes as a check (same notice), never ended while paused | ✅ `recordingReliability.test` (fixed 25 Dec) | ⏳ | ⏳ |
| Privacy pause: nothing recorded, carries on by itself afterwards | ✅ both suites | ⏳ | ⏳ |
| Phone restarted, app never opened: a drive still records under the right account | ✅ `autoTrackAndroid.test` | ✅ drive 4 (1.0.61, 1.0.62) | ⏳ |
| Straight after the app is force-killed | — | ❌ expected: Android holds the service back ~30 min; the alert correctly says it was missed | ⏳ |
| No false "didn't start" alert after a restart (zone fired before Android allowed it) | ✅ `autoTrackAndroid.test` | ✅ (1.0.61, 1.0.62) | ⏳ |
| A missed trip is said once when the app is opened, with Android's own reason if it gives one (30 Dec) | ✅ `closedByPhone.test` | ⏳ | ⏳ |
| Location switched off and on: the zone is set again at the same place (30 Dec) | ✅ `closedByPhone.test` | ⏳ | ⏳ |
| Real failure: one notice at most, reason kept, never repeated | ✅ `autoTrackAndroid.test` | ✅ | ❌ earlier builds showed repeated prompts on the Samsung (23 Dec); not re-tested on the current build |
| Samsung battery "Unrestricted" vs "Optimised" | — | — | ⏳ (the app can't read this setting) |

**A drive right after Android closes the app.** What is possible: with "Physical activity" allowed, Google Play services
can wake the app when it senses driving, and leaving the stopping place can too; both are built. Neither is
instant, so the first part of such a drive is lost
even when it works. After a force-stop in Settings, Android delivers nothing until the app is opened again: no app can
get round that. Android lets the location service start from the background only after a few events (sensed movement,
leaving a zone, a restart, an app update); all are used. Not used: the car's Bluetooth, which would be the quickest
signal but needs another permission, so it is the owner's choice. A fully reliable version isn't possible on Android; the listing should keep saying "most drives".

## Upgrades and data

| Scenario | Jest | Emulator | Physical phone |
|---|---|---|---|
| Oldest shipped database (v1) upgraded with every row kept; schema equals a fresh install | ✅ `src/data/__tests__/upgrade.test` | ✅ every CI walkthrough installs over the previous build | 🟡 test builds are installed over the top on the Samsung; no data loss reported in the handover, but no formal before/after count |
| Upgrade interrupted part-way: re-runs safely, failed step rolled back | ✅ `upgrade.test` (fixed 25 Dec) | — | — |
| Export, then restore into the same or a fresh install (additive, never deletes) | ✅ `dataImport.test` | ⏳ | ⏳ |
| Trips not yet matched to roads keep their points in a backup; driving time comes back; a restore isn't undone by earlier deletions; part-damaged files; phone fills up half-way (30 Dec) | ✅ `restoreFaults.test` | ⏳ | ⏳ |
| New phone, export without photos: trips, names, notes, purposes, pins, profile name and colour come back; own photos are counted as missing (30 Dec) | ✅ `dataImport.test`, `pinsRestore.test` | ⏳ | ⏳ |
| New phone, export with photos (.zip): every own photo and the profile picture too; 3,000 photos, a full phone, closed part-way, restored twice, cut short or damaged file (30 Dec) | ✅ `fullExport.test` | ⏳ | ⏳ sharing and choosing a large file needs a real phone |
| Family members' roads arrive without when or how often they were driven (30 Dec) | ✅ `cloudSync.test` | — | ⏳ |

## Still needed on a real phone (beta blockers)

1. Two consecutive automatic drives with the phone locked, each saved by itself after parking.
2. A manual drive with Google Maps navigating in front, screen off.
3. A walk, then a drive straight after (walk-to-drive), one journey each.
4. A drive with no reception, saved and coloured later.
5. Pause, resume and finish while paused on a manual drive.
6. Phone restart during the day, then a drive without opening the app.
7. iPhone: all of the above via TestFlight (needs the Apple developer account).
