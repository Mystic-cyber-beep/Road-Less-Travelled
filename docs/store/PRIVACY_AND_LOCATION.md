# Privacy and location: what we tell people (draft)

Used for the store listings, Google's background-location declaration, Apple's review notes and
the in-app explanations. Must match `docs/legal/PRIVACY_POLICY_DRAFT.md` and the code. Nothing
here claims a test result.

## In one paragraph (listing, onboarding)
Road Less Travelled uses your location to record the roads you drive and the walks you take, only
while a recording is on: one you start, or one automatic recording starts after you've turned it
on. A notification shows whenever recording is on. Your journeys are stored on your phone; backing
them up to your account is optional. Nobody can see where you are unless you start a live share yourself, there are no ads and your
data is never sold. You can export, restore or delete everything from Profile › Privacy & your data.

## Why background location ("Allow all the time" / "Always")
- **Recording you started:** a drive or walk keeps recording when the screen locks or when another
  app, such as a maps app, is in front. Without background access Android and iOS stop location
  as soon as the app isn't on screen, and the trip would be cut short.
- **Automatic recording (optional, off by default):** notices when you set off and records the
  trip, then stops about 5 minutes after you park. While waiting for the next trip:
  - Android keeps one low-power location service running (Wi-Fi and mobile network, not GPS) with
    its own notification ("Ready for your next drive"). Rough positions are only compared with
    where you last stopped and are **not stored**.
  - iPhone sets a zone around where you stopped; the phone wakes the app when you leave it. No GPS
    runs while you're not moving.
  - A check that turns out not to be a drive (a walk to the shops) is deleted completely.
  - Privacy pause for an hour or until tomorrow; it carries on by itself afterwards. Off at any time.
- Not used for: advertising, analytics, selling, or anything when no recording is on (apart from
  the automatic watcher described above, which keeps nothing).

## Physical activity (Android ACTIVITY_RECOGNITION), added 26 Dec 2026
- **What for:** Google Play services' activity transitions ("in a vehicle", "walking") wake
  automatic recording after Android or the phone maker closes the app; Android allows the app to
  restart its location service for a few seconds after such an event (a documented exemption).
  Also used, as before, for step counts on recorded walks.
- **When asked:** only when the person turns on automatic recording, with an in-app explanation
  first ("Notice when you set off…"); optional; a readiness row offers it again.
- **Data:** the movement kind and time only, last 30 events, on the phone; never a position,
  never uploaded. Data safety: not collected (stays on device).
- **Review note for Play:** no fitness tracking or advertising use; transitions only restart the
  user-enabled recording.

## Google Play: background location declaration (Play Console › App content › Sensitive permissions)
- **Core feature that needs it:** "Recording drives and walks to colour in the roads the user has
  explored, including optional automatic recording of trips."
- **Why foreground-only is not enough:** "Trips are recorded while the phone is locked or a
  navigation app is in front; automatic recording must notice the start of a trip when the app is
  not open."
- **Prominent disclosure (in app, before the system prompt):** onboarding's location step
  and Profile › Recording › Automatic recording explain the above in plain words and need a tap to
  continue; the system prompt only follows that tap. 🤖 to check the exact wording against
  Google's prominent-disclosure rules before submission and screenshot it.
- **Demo video (👤 to record on a real phone, ≤ 30 s, unlisted YouTube link):** open the app →
  Profile › Recording › turn on automatic recording → the explanation → system prompt "Allow all
  the time" → the "Ready for your next drive" notification → start a manual recording → lock the
  phone → the recording notification.
- **Foreground service type:** `location` (declared by expo-location). Play's foreground-service
  form: "Location — records the user's trip while they drive or walk; started by the user or by
  their opt-in automatic recording; a notification shows throughout."

## What's stored where
| Data | On the phone | In the optional backup (signed in) | Shared |
|---|---|---|---|
| Raw GPS points of each trip | ✅ | ❌ never uploaded | ❌ |
| Trip summary: simplified route, times, distance, places passed | ✅ | ✅ | ❌ never (journeys are private) |
| Explored road sections | ✅ | ✅ | Only with your family group, only if "Share my exploration" is on; work-only roads can be kept private |
| Saved places, notes, your photos | ✅ | ✅ (photos in private storage) | Only places you mark as shared, with your family group |
| Community posts | Draft on the phone | ✅ when sent | Other members, only after a moderator approves it; no exact times, no contact details, photo location data removed |
| Account: email, display name, colour | — | ✅ | Display name and colour with your family group |

## Export, restore, delete (Profile › Privacy & your data)
- **Export all my data:** a JSON file (everything) and a GPX file (journeys, for other apps).
- **Restore from an export file:** adds what's missing from an export; never changes or deletes
  anything already on the phone (Android in the current build).
- **Delete all journeys**, **Delete my account / Delete all my data:** immediate on the phone;
  the backup copy is deleted with the account.

## Third parties that see location-related requests
Map tiles (OpenFreeMap), road data and place search (OpenStreetMap services: Overpass, Nominatim,
Photon) receive the device's IP address and the map area or search text, never the account or
journey history. Before launch these move to providers with commercial terms (ROADMAP R1/R2).
