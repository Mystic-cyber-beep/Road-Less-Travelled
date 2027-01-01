# Data safety (Google) and privacy label (Apple): draft answers

For the **first release** (no community, no live sharing, nothing on sale), checked against the code on
30 December 2026. Kara checks them before submitting; a short legal review is wise. Update them whenever crash
reports, payments, live sharing or the community change.

**Why some answers say "shared".** The app sends some locations straight to outside map services. Google doesn't count
it as sharing if the company works only on our instructions; these are public services with no contract with us, so the
careful answer is Yes. It isn't selling or advertising.

| What leaves the phone, account or not | To |
|---|---|
| Up to about 12 exact points along each finished trip, **including its start and end**, to get town names. True of 1.0.139 and earlier. *From the next build: rounded to about 1 km, and each area asked about once* | Nominatim (OpenStreetMap) |
| The point where a place is saved, and "where I am" searches. *From the next build: rounded to about 1 km* | Nominatim |
| The 5 km squares driven through or explored. *From the next build they are asked for in map order, and squares around you are chosen from your position rounded to about 1 km* | Road-data servers (Overpass) |
| For outing ideas ("near you"), a box around you. **In 1.0.139 and earlier its middle was your exact position**, wherever you asked from, home included. *From the next build: whole tenths of a degree (about 11 km), the same box for everyone in that area* | Overpass |
| Search words exactly as typed (a street address, if someone types one), with a position rounded to about 11 km to put nearby results first | Photon (komoot); Nominatim if Search is pressed and Photon has nothing |
| The map area being looked at, in map squares down to about 2 km. The map library fetches these itself | OpenFreeMap |
| A public place's id, to find its photo. No position | Wikidata, Wikimedia Commons |

With each goes the internet (IP) address and the time. No name, email, account or trip id goes. The phone's own location
service (Google's or Apple's) also works out positions; that is the phone's, not ours.

**How far this is proven.** `src/services/__tests__/networkPrivacy.test.ts` records, finishes and reopens a made-up trip,
saves a place, opens nearby and outings, and repeats it with no reception, "too many requests" and timeouts, reading every
request the app's own code makes. Not covered: map pictures, and a capture from a finished build on a phone.

**What a map service could still work out (next build).** For someone who uses the app from home: a square of about 1 km
(the town name, asked once and then remembered) and the 5 km road square, each with an IP address and a time. That is a
neighbourhood, not a house. In the country, 1 km can be a single farm. Only our own address and road data would remove it.

## Google Play › App content › Data safety
Collects or shares data: **Yes**. Encrypted in transit: **Yes**. People can ask for deletion: **Yes**, in the app
(Profile › Privacy and backup › Privacy and your data) and at `/rlt/delete-account/`.

| Data type | Collected | Shared | Optional? | Why |
|---|---|---|---|---|
| Precise location | Yes: simplified routes in the backup | **Yes**: trip points for town names | Optional: only if you record or save a place | App functionality |
| Approximate location | Yes: towns in the backup | **Yes**: map area and road squares | Required: the map can't draw without it | App functionality |
| Name | Yes | No | Optional | App functionality, account management |
| Email address | Yes | No | Optional | Account management |
| User IDs | Yes | No | Optional | Account management |
| Photos | Yes | No | Optional | App functionality |
| Other user-generated content (notes, saved places) | Yes | No | Optional | App functionality |
| In-app search history | No: we don't keep searches | No: sent only when the person searches. Check this reading | — | — |
| Fitness info (each day's steps) | **No.** Only on the phone, never in the backup | No | Optional | App functionality |
| Fitness info (steps on a walk) | **No today.** The live server can't store steps yet. **Yes** from the update that adds it | No | Optional | App functionality |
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
1. Done in code for the next build: trip, place and outing questions no longer carry an exact position. Once that build is
   the one submitted, **precise location "shared" can change to No**: only the backup, to our own server, has exact
   routes. Keep Yes for any version up to 1.0.139.
2. Whether "shared" is right (legal review).
3. Crash reports: yes or no.
