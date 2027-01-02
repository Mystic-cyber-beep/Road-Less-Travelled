# Privacy and location: what we tell the stores (draft)

For the first release. Must match `docs/legal/PRIVACY_POLICY_DRAFT.md`, `DATA_SAFETY_DRAFT.md` and the code.
**The shop version now does what this says between trips** (joined on `team/twelve`, 2 January 2027), but no phone has run it yet. Don't send
these words before the practice phone has. How late a trip is noticed has not been measured on any phone.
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

**Words shown before the phone asks** (when automatic recording is turned on, and beside its switch until it is; the first screens don't ask for this):
"Road Less Travelled collects location data to record your drives and walks and colour in those roads, even when the app
is closed or not in use…"

**Video 1** (about 30 seconds; filmed on the practice phone with made-up trips, so nobody's home or roads are in it. If Google wants a real
phone: away from home, on a phone with no trips in it. Nothing found says which it must be):
1. Profile › Recording › Automatic recording.
2. Turn on "Record my drives automatically".
3. Hold still on our words, **"Location, even when the app is closed"**, long enough to read. Press Continue.
4. The phone's own question: choose "Allow all the time".
5. Leave the app. There is no notice: nothing of the app is running.
6. Set off: the "Checking for a trip…" notice, then the recording one. It comes a minute or more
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
although nothing of the app is running. Also used, if the person turns on "Count my steps", to count steps on walks and
each day's steps (Google's Recording API on mobile: kept by Play services on the phone, no Google account; the daily total is saved only on the phone, never uploaded or shared), and, with automatic walks on (they go on with automatic drives, and have their own switch),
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
| Explored roads | Yes | Yes | If in a group and they said yes when joining or starting it |
| Places you've been and saved, with notes and photos | Yes | Yes | Only ones marked shared. New places start **marked shared** |
| Work-only roads | Yes | No, until the server update | No |
| Name, colour, picture | Yes | Yes | Yes |
| Email | — | Yes | No |

## Still to change in the app
See `docs/LAUNCH_CHECKLIST.md`, section 5.

## The work report's calendar (NOT in the first release: test builds only)
Words ready for the release that adds it. Checked against the code on 31 December 2026. The stores' rules are below.

- **On the screen, before the phone asks:** "The app reads the events in the calendars you choose. They stay on this phone: we never see them, and
  event names never go on a report or in a backup." Asked only when somebody presses "Use my calendar".
- **The phone's question (iPhone):** "If you use your calendar with the work report, Road Less Travelled reads the calendars you choose so you can tick
  the events that were work, and adds your checked times when you ask. We never see your calendar." (Not "it all stays on your phone": times
  put back in a synced calendar go to whoever provides that calendar.)
- **Google, why the permission:** "Optional. A worker picks the calendars that hold their shifts and ticks which events were work. They check each time
  before it goes on their own hours report. When they ask, the app adds their checked times as new events."
- **Data safety and Apple's label:** calendar events: not collected, not shared. They are read on the phone and never sent. The initials and times
  somebody accepts are part of their work report, which stays on the phone and in the export file they make themselves.
- **Privacy policy:** "**Your calendar**, only if you use it with the work report. The app reads events in the calendars you choose, to show them to you.
  It keeps the initials you accept and the start and finish time. It doesn't keep event names, notes, places or guests, and none of it is sent to us.
  If you ask it to, it adds events with initials and times to a calendar you choose. That calendar may be shared or synced by whoever provides it.
  It never changes or deletes an event. You can stop at any time in the app and in your phone's settings."
- **What Apple asks** (its own pages, read 31 December 2026):
  - An app can't ask only to read a calendar. Reading needs full access, with `NSCalendarsFullAccessUsageDescription`; without it iOS 17 and later refuse by
    themselves. So the iPhone's question will say full access. Our plugin sets it, and the older key for earlier iPhones.
    ([EventKit](https://developer.apple.com/documentation/eventkit/accessing-the-event-store))
  - The words must "clearly and completely describe" the use. Ask only for what the feature needs, offer another way to anyone who says no (typing the
    hours), don't make a paid feature depend on saying yes, give an easy way to stop, and link the privacy policy in the app and the store.
    ([Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) 5.1.1 and 5.1.2; they have no rule about calendars by name)
  - Data used only on the phone isn't "collected" and needn't be on the label. Anything made from it and sent to us would count separately. Calendars
    aren't named in Apple's list of data types. ([App privacy](https://developer.apple.com/app-store/app-privacy-details/))
- **What Google asks:**
  - Its developer pages (read 31 December 2026): reading needs `READ_CALENDAR` and adding needs `WRITE_CALENDAR`. For apps that aren't calendar apps it
    recommends opening the phone's calendar app instead, which needs no permission. That can't list events to tick, so we need the first. It could replace
    the second: each checked time would open in the calendar app to be saved. Both are on Google's list of ways an app uses calendar data.
    ([Calendar Provider](https://developer.android.com/identity/providers/calendar-provider), [data use](https://developer.android.com/privacy-and-security/declare-data-use))
  - NOT CONFIRMED: the Play policy pages (support.google.com) couldn't be opened from here. Search summaries of them say: explain in the app just before the
    phone asks, then a clear yes; "Calendar events" is a type on the Data safety form; data used only on the phone needn't be declared. No special form for
    calendars turned up. Open [User Data](https://support.google.com/googleplay/android-developer/answer/10144311),
    [Permissions](https://support.google.com/googleplay/android-developer/answer/16558241) and
    [Data safety](https://support.google.com/googleplay/android-developer/answer/10787469) before sending it.
- **For whoever tests it:** names in calendars can belong to people who are vulnerable. Use a made-up calendar for screenshots and videos.
