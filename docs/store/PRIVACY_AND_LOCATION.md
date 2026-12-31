# Privacy and location: what we tell the stores (draft)

For the first release. Must match `docs/legal/PRIVACY_POLICY_DRAFT.md`, `DATA_SAFETY_DRAFT.md` and the code.

## In one paragraph
Road Less Travelled uses your location to record the roads you drive and the walks you take, only while a recording is
on: one you start, or one that automatic recording starts after you've turned it on. A notification shows on Android,
and iPhone shows its location indicator. Journeys are stored on your phone; backup is optional. Family can't see where
you are now. There are no ads and your data is never sold.

## Google: background location
Google allows **one feature** to be declared, shown working from the background in a video of about 30 seconds
([Google](https://support.google.com/googleplay/android-developer/answer/9799150), through search, 30 December 2026).

- **Feature:** Automatic trip recording.
- **What it does:** "When the user turns it on, the app notices that a drive or walk has begun and records the route to
  colour in the roads they have explored. It stops by itself after they park or finish."
- **Why it needs the background:** "Trips start and end while the phone is locked, in a pocket, or showing a navigation
  app. The user is driving and can't open the app. Without background access the feature can't work."
- **Not used for:** advertising, analytics or selling. Between trips Android compares rough network positions with the
  last stopping place and doesn't store them. iPhone sets a zone around it and runs no GPS.
- **Off by default.** Privacy pause for an hour or until tomorrow.

**Words shown before the phone asks** (when automatic recording is turned on; the first screens don't ask for this):
"Road Less Travelled collects location data to record your drives and walks and colour in those roads, even when the app
is closed or not in use…"

**Video 1 (Kara, on a real phone, unlisted link, no real trips or home in view):** Profile › Recording › Automatic recording › turn
it on › the app's explanation › the phone's own question › "Ready for your next drive" › leave the app › the recording
notification.

## Google: foreground service
Type: location. "Records the user's trip while they drive or walk. The user starts it, or their opt-in automatic
recording does. A notification shows throughout and the user can stop it at any time."
**Video 2:** tap Start › lock the phone › the notification › open › Finish.

## Google: physical activity
Google Play services tells the app when the phone starts moving in a vehicle or on foot, so automatic recording can wake
after Android has closed it. Also used to count steps on walks, if the person turns that on, and,
with automatic walks on, to read the step counter while waiting so a walk begins near the door (in memory for half an hour; a walk's own steps are saved with it, the rest are thrown away), and during an automatic drive to notice that the person parked and walked away. Asked for with an
explanation first. The kind of movement and the time stay on the phone (last 30) and are never uploaded.

## Every permission in the Play package
Location (rough, exact, background), foreground service, notifications, physical activity, camera (photos of places),
photo storage (older Androids only), start after restart, stay awake, vibrate, internet and network state, billing
(present but unused while nothing is for sale). The list is checked on every build (`scripts/play-permissions.txt`).

## What's stored where
| Data | On the phone | In the optional backup | Seen by family |
|---|---|---|---|
| Raw GPS points | Yes | Never | Never |
| Trips: simplified route, times, distance, towns | Yes | Yes | Never |
| Explored roads | Yes | Yes | If in a group and "Share my exploration" is on. It starts **on** |
| Saved places, notes, photos | Yes | Yes | Only ones marked shared. New places start **marked shared** |
| Work-only roads | Yes | No, until the server update | No |
| Name, colour, picture | Yes | Yes | Yes |
| Email | — | Yes | No |

## To fix in the app before submitting
1. Done (30 Dec): the "collects location data… even when closed" words come straight before the phone's question, and
   the first screens no longer ask for this at all. Google checks for exactly this.
2. Tapping Start by hand is refused unless location is "all the time". Google and Apple may ask why.
3. Ask about sharing when someone joins a family group, instead of starting switched on.
4. Trip points for town names: see `DATA_SAFETY_DRAFT.md`.

## The work report's calendar (NOT in the first release: test builds only)
Words ready for the release that adds it. Checked against the code on 31 December 2026; the stores' own rules still need looking up.

- **On the screen, before the phone asks:** "The app reads the events in the calendars you choose. They stay on this phone: we never see them, and
  event names never go on a report or in a backup." Asked only when somebody presses "Use my calendar".
- **The phone's question (iPhone):** "If you use your calendar with the work report, Road Less Travelled reads the calendars you choose so you can tick
  the events that were work, and adds your checked times when you ask. It all stays on your phone."
- **Google, why the permission:** "Optional. A worker picks the calendars that hold their shifts and ticks which events were work. They check each time
  before it goes on their own hours report. When they ask, the app adds their checked times as new events."
- **Data safety and Apple's label:** calendar events: not collected, not shared. They are read on the phone and never sent. The initials and times
  somebody accepts are part of their work report, which stays on the phone and in the export file they make themselves.
- **Privacy policy:** "**Your calendar**, only if you use it with the work report. The app reads events in the calendars you choose, to show them to you.
  It keeps the initials you accept and the start and finish time. It doesn't keep event names, notes, places or guests, and none of it is sent to us.
  If you ask it to, it adds events with initials and times to a calendar you choose. That calendar may be shared or synced by whoever provides it.
  It never changes or deletes an event. You can stop at any time in the app and in your phone's settings."
- **For whoever tests it:** names in calendars can belong to people who are vulnerable. Use a made-up calendar for screenshots and videos.
