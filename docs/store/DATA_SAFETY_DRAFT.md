# Data safety (Google) and privacy label (Apple): draft answers

For the **first release** (no community, no live sharing, nothing on sale), checked against the code on
31 December 2026 (98d7544). Kara checks them before submitting; a short legal review is wise. Update them whenever crash
reports, payments, live sharing or the community change.

**Rules used:** Google's [Data safety help](https://support.google.com/googleplay/android-developer/answer/10787469), through search,
and Apple's [privacy details](https://developer.apple.com/app-store/app-privacy-details/), read directly, both 31 December 2026.

**Why some answers say "shared".** The app sends some locations straight to outside map services. Google doesn't count
it as sharing if the company works only on our instructions; these are public services with no contract with us, so the
careful answer is Yes. It isn't selling or advertising.

| What leaves the phone, account or not | To |
|---|---|
| To name the towns on a trip, or where a place was saved: points **rounded to about 1 km**. Each area is asked about once, then remembered on the phone | Nominatim (OpenStreetMap) |
| The 5 km squares driven through or explored, in map order; squares around you are chosen from a position rounded to about 1 km | Road-data servers (Overpass) |
| For places and outing ideas "near you": a box in whole tenths of a degree (about 11 km), the same for everyone in that area | Overpass |
| Search words exactly as typed (a street address, if someone types one), with a position rounded to about 11 km | Photon (komoot); Nominatim if Search is pressed and Photon has nothing |
| The map area being looked at, in map squares down to about 2 km. The map library fetches these itself | OpenFreeMap |
| A public place's id or photo. No position | Wikidata, Wikimedia Commons |
| Where someone asks to be taken, any stops, and where the trip starts or ends, only when they press the button | The maps app they choose |

With each goes the internet (IP) address and the time. No name, email, account or trip id goes. The phone's own location
service (Google's or Apple's) also works out positions; that is the phone's, not ours.

**How far this is proven.** `src/services/__tests__/networkPrivacy.test.ts` records, finishes and reopens a made-up trip,
saves a place, opens nearby and outings, and repeats it with no reception, "too many requests" and timeouts, reading every
request the app's own code makes. Not covered: map pictures, and a capture from a finished build on a phone.

**What a map service could still work out.** For someone who uses the app from home: a square of about 1 km
(the town name, asked once and then remembered) and the 5 km road square, each with an IP address and a time. That is a
neighbourhood, not a house. In the country, 1 km can be a single farm. Only our own address and road data would remove it.

## Google Play › App content › Data safety
Collects or shares data: **Yes**. Encrypted in transit: **Yes**. People can ask for deletion: **Yes**, in the app
(Profile › Privacy and backup › Privacy and your data) and at `/rlt/delete-account/`.

| Data type | Collected | Shared | Optional? | Why |
|---|---|---|---|---|
| Precise location | Yes: simplified routes in the backup | **Yes**: the 1 km squares. Google calls anything under 3 square km precise | Optional: only if you record or save a place | App functionality |
| Approximate location | Yes: towns in the backup | **Yes**: map area and road squares | Required: the map can't draw without it | App functionality |
| Name | Yes | No | Optional | App functionality, account management |
| Email address | Yes | No | Optional | Account management |
| User IDs | Yes | No | Optional | Account management |
| Photos | Yes | No | Optional | App functionality |
| Other user-generated content (notes, saved places) | Yes | No | Optional | App functionality |
| In-app search history | No: we don't keep searches | No: sent only when the person searches. Check this reading | — | — |
| Fitness info (each day's steps) | **No.** Only on the phone, never in the backup | No | Optional | App functionality |
| Fitness info (steps on a walk) | **No.** Steps, and the walks themselves, stay on the phone. **Yes** from the server update that backs them up | No | Optional | App functionality |
| Purchase history | **No today.** Yes from the first version with a store key | No | — | App functionality |
| Crash logs, diagnostics, device IDs, contacts, messages, calendar, audio, files, browsing | No | No | — | — |

Independent security review: not claimed. Families policy: not applicable.

## Apple › App Privacy
**Tracking:** none.

**Linked to the person** (with an account), all for App Functionality: precise location, coarse location, email address,
name, photos or videos, other user content, user ID.

**Not linked:** nothing extra to list, as Apple asks once per data type. If the outside services keep trip points in
their logs, that is the same "precise location" answer.

**Not collected today:** fitness, purchases, search history, diagnostics, usage data, contacts, browsing. Add fitness
and purchases when the two notes above change.

## To settle before submitting
1. **"Shared" for precise location stays Yes** while town names use 1 km squares. Rounding to about 2 km would allow No.
   (Apple draws its line elsewhere: two decimal places, as we send, is *coarse*.)
2. Whether "shared" is the right word at all for public map services (legal review, if there is one).
3. Crash reports: yes or no.
4. Check every row again on the day, against the version being sent.
