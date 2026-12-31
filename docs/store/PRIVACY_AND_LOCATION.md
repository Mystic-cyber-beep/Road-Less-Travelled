# Privacy and location: what we tell the stores (draft)

For the first release. Must match `docs/legal/PRIVACY_POLICY_DRAFT.md`, `DATA_SAFETY_DRAFT.md` and the code.
**What happens between trips is written for the shop version with `team/store-watch` (7c2ba09) joined. Don't send these
words before it is.** How late a trip is noticed has not been measured on any phone.
**Check the exact wording of every Google form in Play Console before submitting.** What is written here comes from help pages
and search, not from the forms themselves.

## In one paragraph
Road Less Travelled uses your location to record the roads you drive and the walks you take, only while a recording is
on: one you start, or one that automatic recording starts after you've turned it on. A notification shows on Android,
and iPhone shows its location indicator. Journeys are stored on your phone; backup is optional. Family can't see where
you are now. There are no ads and your data is never sold.

## Google: background location
Google allows **one feature** to be declared, shown working from the background in a video of about 30 seconds
([Google](https://support.google.com/googleplay/android-developer/answer/9799150), through search, 31 December 2026).

- **Feature:** Automatic trip recording.
- **What it does:** "When the user turns it on, the app notices that a drive or walk has begun and records the route to
  colour in the roads they have explored. It stops by itself after they park or finish."
- **Why it needs the background:** "Trips start and end while the phone is locked, in a pocket, or showing a navigation
  app. The user is driving and can't open the app. Without background access the feature can't work."
- **Not used for:** advertising, analytics or selling. Between trips nothing of the app runs, on either phone:
  the phone itself watches a zone around the last stopping place and wakes the app when it is left. On Android, Google Play
  services saying "in a vehicle" or "walking" wakes it too. On "walking" the app takes one rough position, compares it with that
  place and doesn't store it.
- **Off by default.** Privacy pause for an hour or until tomorrow.

**Words shown before the phone asks** (when automatic recording is turned on; the first screens don't ask for this):
"Road Less Travelled collects location data to record your drives and walks and colour in those roads, even when the app
is closed or not in use…"

**Video 1** (about 30 seconds; Kara, on a real phone; an unlisted link; no home, real trip or messages in view):
1. Profile › Recording › Automatic recording.
2. Turn on "Record my drives automatically".
3. Hold still on our words, **"Location, even when the app is closed"**, long enough to read. Press Continue.
4. The phone's own question: choose "Allow all the time".
5. Leave the app. There is no notice: nothing of the app is running.
6. Set off, filmed by a passenger: the "Checking for a trip…" notice, then the recording one. It comes a minute or more
   after setting off, so cut the wait.

Google also asks to see what happens when someone says no, so film "Not now" once as well.

## Google: foreground service
Type: location. "Records the user's trip while they drive or walk. The user starts it, or their opt-in automatic
recording does. A notification shows throughout and the user can stop it at any time. If it were delayed or stopped,
part of the trip would be lost."

**Video 2** (about 30 seconds): Home › Open my map › Start adventure › choose who's going › lock the phone › the notice on
the lock screen › open › Finish › Save.

**Never between trips.** From 27 January 2027 Google no longer accepts geofencing (waiting for somebody to leave a place) as a use
of a foreground service and points to the Geofence API instead
([Google's policy dates](https://developer.android.com/distribute/play-policies?hl=en), opened 31 December 2026). The store version
does that: `WATCH_ASLEEP` in `src/config/release.ts`. The service starts only after the phone says the zone was left, or that the
person is driving or walking. Android allows a start from the background after those two events
([rules](https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start)), and a location service also needs
"Allow all the time" ([rules](https://developer.android.com/develop/background-work/services/fgs/service-types)). For the first few minutes the
service is checking whether it is a trip; if not, it stops and what it recorded is deleted.
The founder's own test version still keeps a quiet service between trips, so it must never be sent to the Play Store.

## Google: precise location (same date, 27 January 2027)
**What it asks** (from Google's policy dates page above): apps that target Android 17 (API 37) or later must use Android's location button for
one-off precise positions, or send a declaration saying why the button or a rough position isn't enough. The help pages, seen only
through search, say it asks which features need exact location and why rough location or the button won't do.
**Does it apply yet?** By that wording, not while the package targets Android 16 (API 36), as React Native sets now. Check the
finished package, and whether Play Console asks anyway: one help page seems to include every app that asks for exact location.
**Our answer:** "Recording the user's trip. The app follows the user's position for the whole of a drive or walk, matches it to
the road or path they were on and colours that road in. A rough position can cover several streets, so it can't tell which was
driven, and distances would be wrong. The location button gives a position after a tap; a trip needs one every few seconds, with
the phone locked, while the user is driving and can't tap." If somebody allows only rough location, saved places and exploring the map
still work; trips aren't recorded properly, and the app says so.

## Google: health apps form
Every app has to fill this in ([Google](https://support.google.com/googleplay/android-developer/answer/14738291), through
search). Choose **Activity and fitness**: the app records walks and, if switched on, counts their steps. Not a medical
app; no health advice; no other health data.

## Google: physical activity
Google Play services tells the app when the phone starts moving in a vehicle or on foot, so that automatic recording can begin
although nothing of the app is running. Also used to count steps on walks, if the person turns that on, and, with automatic walks on,
while a trip is being checked or recorded, to tell a walk from a drive (in memory for half an hour; a walk's own steps are saved with it, the rest are thrown away), and during an automatic drive to notice that the person parked and walked away. Asked for with an
explanation first. The kind of movement and the time stay on the phone (last 30) and are never uploaded.

## Every permission in the Play package
Location (rough, exact, background), foreground service, notifications, physical activity, camera (photos of places),
photo storage (older Androids only), network and Wi-Fi state, start after restart, stay awake, vibrate, internet, billing
(present but unused while nothing is for sale). The list is checked on every build (`scripts/play-permissions.txt`).

## What's stored where
| Data | On the phone | In the optional backup | Seen by family |
|---|---|---|---|
| Raw GPS points | Yes | Never | Never |
| Drives: simplified route, times, distance, towns | Yes | Yes | Never |
| Walks, steps, trip notes, purposes and trip photos | Yes | **Not yet.** Needs a server update | Never |
| My Pins and boards | Yes | **Not yet** | Never |
| Want to go places | Yes | Yes, as places wanted | Only if marked shared |
| Explored roads | Yes | Yes | If in a group and "Share my exploration" is on. It starts **on** |
| Places you've been and saved, with notes and photos | Yes | Yes | Only ones marked shared. New places start **marked shared** |
| Work-only roads | Yes | No, until the server update | No |
| Name, colour, picture | Yes | Yes | Yes |
| Email | — | Yes | No |

## Still to change in the app
Family sharing starts switched on; better to ask. The rest of the earlier list is done: `docs/LAUNCH_CHECKLIST.md`,
section 5.
