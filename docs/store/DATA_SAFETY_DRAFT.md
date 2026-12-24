# Data safety (Google) and privacy label (Apple): draft answers

For the owner to check before submitting; a short legal review is recommended. Based on the code
on 25 December 2026. Change these answers whenever crash reporting, analytics, billing or the
community backend changes. Google's definitions: data processed only on the device is **not**
"collected"; sending it off the device (our backup) is.

## Google Play › App content › Data safety

**Does your app collect or share any of the required user data types?** Yes.
**Is all of the user data collected by your app encrypted in transit?** Yes (HTTPS to Supabase).
**Do you provide a way for users to request that their data is deleted?** Yes: in the app
(Profile › Privacy & your data › Delete my account) and by email to the support address. Google
also requires a **web link** for account deletion: 👤 host a short page (see `docs/OWNER_DECISIONS.md`).

| Data type (Google's names) | Collected | Shared | Optional? | Purposes | Notes |
|---|---|---|---|---|---|
| Location › Precise location | Yes | No | Optional (only if signed in for backup; recording itself is on-device) | App functionality | Simplified routes and explored road sections in the backup; raw GPS points never leave the phone |
| Location › Approximate location | Yes | No | Optional | App functionality | Towns passed through, place visits |
| Personal info › Email address | Yes | No | Optional (account is optional) | Account management | |
| Personal info › Name | Yes | No | Optional | App functionality, Account management | Display name only |
| Personal info › User IDs | Yes | No | Optional | Account management | Account id; public explorer id for posts |
| Photos and videos › Photos | Yes | No | Optional | App functionality | Backup of photos added to trips/places; community post photos (re-encoded, location data removed) |
| App activity › Other user-generated content | Yes | No | Optional | App functionality | Notes, saved places, community posts and reports |
| App activity › Other actions | Yes | No | Optional | App functionality | Saves, appreciations, blocks in the community |
| Financial info › Purchase history | Not yet | — | — | — | Add when subscriptions launch (Google Play Billing / RevenueCat) |
| App info and performance › Crash logs / Diagnostics | No | — | — | — | The on-phone diagnostics screen stays on the phone. Update if crash reporting is added |
| Device or other IDs | No | — | — | — | No advertising id |
| Health and fitness › Fitness info | Yes | No | Optional (step counting is off by default; backup needs an account) | App functionality | A walk's step count, backed up with the walk once the server has the journal columns |
| Contacts, Messages, Calendar, Audio, Files, Web browsing | No | — | — | — | |

"Shared" is No throughout: Supabase is our service provider (processing on our behalf). Map and
place services (OpenFreeMap, OpenStreetMap's Overpass, Nominatim, Photon) receive the IP address
and the map area or search text; 👤/legal to confirm these count as service providers or
"processing for app functionality" rather than sharing, and revisit when ROADMAP R1/R2 move them
to commercial providers.

**Security practices:** encrypted in transit ✅; deletion request ✅; independent security review ❌
(leave unticked); follows Families policy — not applicable (not designed for children).

## Apple › App Privacy ("nutrition label")

**Data used to track you:** none.

**Data linked to you** (only when the person creates an account):
- Location › Precise location — App Functionality
- Location › Coarse location — App Functionality
- Contact Info › Email address — App Functionality (account)
- Contact Info › Name — App Functionality
- User Content › Photos or videos — App Functionality
- User Content › Other user content — App Functionality (notes, saved places, posts)
- Identifiers › User ID — App Functionality
- Health & Fitness › Fitness — App Functionality (a walk's step count, only if step counting is on)

**Data not linked to you:** none collected.
**Not collected:** Financial info (until
billing), Contacts, Browsing/Search history (searches go to the map provider, not to us),
Diagnostics, Usage data, Purchases (until billing).

## Questions to settle before submitting (👤)
1. Account deletion web page URL (Google requires one).
2. Privacy policy URL (both stores).
3. Final server region wording in the privacy policy (currently a placeholder).
4. Whether to add crash reporting before the beta (changes Diagnostics answers).
