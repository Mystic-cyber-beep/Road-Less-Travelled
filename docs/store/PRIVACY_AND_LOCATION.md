# Privacy and location: what we tell the stores (draft)

For the first release. Must match `docs/legal/PRIVACY_POLICY_DRAFT.md`, `DATA_SAFETY_DRAFT.md` and the code.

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
- **Not used for:** advertising, analytics or selling. Between trips it uses rough network positions (Android) or
  a zone set around the last stopping place (iPhone). When the phone reports movement it checks more closely for a short
  while, with GPS if needed. If no trip begins, those positions are not kept.
- **Off by default.** Privacy pause for an hour or until tomorrow.

**Words shown before the phone asks** (when automatic recording is turned on; the first screens don't ask for this):
"Road Less Travelled collects location data to record your drives and walks and colour in those roads, even when the app
is closed or not in use…"

**Video 1** (about 30 seconds; Kara, on a real phone; an unlisted link; no home, real trip or messages in view):
1. Profile › Recording › Automatic recording.
2. Turn on "Record my drives automatically".
3. Hold still on our words, **"Location, even when the app is closed"**, long enough to read. Press Continue.
4. The phone's own question: choose "Allow all the time".
5. Leave the app. Show the quiet "Ready for your next drive" notice.
6. Cut to a trip that started by itself: the "Recording your drive (automatic)" notice, filmed parked or by a passenger.

Google also asks to see what happens when someone says no, so film "Not now" once as well.

## Google: foreground service
Type: location. "Records the user's trip while they drive or walk. The user starts it, or their opt-in automatic
recording does. A notification shows throughout and the user can stop it at any time. If it were delayed or stopped,
part of the trip would be lost."

**Video 2** (about 30 seconds): Home › Open my map › Start adventure › choose who's going › lock the phone › the notice on
the lock screen › open › Finish › Save.

**The question Google is most likely to ask.** With automatic recording on, Android keeps a quiet service running between
trips, using rough network positions, and GPS for a short while when the phone reports movement, so it can notice someone
setting off. (If the shop version stops using this service, on `team/store-watch`, this paragraph goes and "Between trips"
above is read again; the closer check with GPS is likely to stay.) Google's rule is that this kind of service
continues something the user started, and from 27 January 2027 it no longer accepts *geofencing* as a reason for one
([Google](https://support.google.com/googleplay/android-developer/answer/16965181), through search). Our answer: it is part
of automatic recording, the one background feature declared above; the user turns it on, sees its notice and can pause or
stop it. **This could still be refused.** Then the choice is to send the first version with Start and Finish only and add
automatic recording later, and to say so in the listing.

## Google: exact location, from 27 January 2027
Google wants every app with exact location to say why rough location or a one-time button isn't enough
([Google](https://support.google.com/googleplay/android-developer/answer/17033915), through search). It is on Play Console's App
content page. "The app matches each trip to the road it was driven on, to colour in that road. Rough location can't tell
one street from the next, and a one-time position can't record a route."

## Google: health apps form
Every app has to fill this in ([Google](https://support.google.com/googleplay/android-developer/answer/14738291), through
search). Choose **Activity and fitness**: the app records walks and, if switched on, counts their steps. Not a medical
app; no health advice; no other health data.

## Google: physical activity
Google Play services tells the app when the phone starts moving in a vehicle or on foot, so automatic recording can wake
after Android has closed it. Also used to count steps on walks, if the person turns that on, and,
with automatic walks on, to read the step counter while waiting so a walk begins near the door (in memory for half an hour; a walk's own steps are saved with it, the rest are thrown away), and during an automatic drive to notice that the person parked and walked away. Asked for with an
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
