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
| The 5 km squares driven through or explored | Road-data servers (Overpass) |
| Search words, with a rough position to put nearby results first | Photon (komoot) |
| The map area being looked at | OpenFreeMap |

With each goes the internet (IP) address. No name, email or account goes.

## Google Play › App content › Data safety
Collects or shares data: **Yes**. Encrypted in transit: **Yes**. People can ask for deletion: **Yes**, in the app
(Profile › Privacy & your data) and at `/rlt/delete-account/`.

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
1. **Best fix, in code:** round trip points to about 1 km before asking for town names, or skip the start and end. Homes
   would stop leaving the phone and the wording gets simpler.
2. Whether "shared" is right (legal review).
3. Crash reports: yes or no.
