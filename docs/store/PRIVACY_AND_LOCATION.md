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

**Words shown before the phone asks** (when automatic recording is turned on, and beside its switch until it is; the first screens don't ask for this):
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
| Explored roads | Yes | Yes | If in a group and they said yes when joining or starting it |
| Saved places, notes, photos | Yes | Yes | Only ones marked shared. New places start **marked shared** |
| Work-only roads | Yes | No, until the server update | No |
| Name, colour, picture | Yes | Yes | Yes |
| Email | — | Yes | No |

## To fix in the app before submitting
1. Done (30 Dec): the "collects location data… even when closed" words come straight before the phone's question, and
   the first screens no longer ask for this at all. Google checks for exactly this.
2. Done: Start by hand works with "while using the app".
3. Done (31 Dec): joining or starting a family group asks about sharing.
4. Done: trip points for town names are rounded, see `DATA_SAFETY_DRAFT.md`.
5. The waiting between trips may count as geofencing, not allowed in a foreground service from 27 January 2027 (`LAUNCH_CHECKLIST.md`, 5).
