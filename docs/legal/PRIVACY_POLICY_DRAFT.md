# Privacy Policy (DRAFT for review)

> **Draft only. This is not legal advice.**
> Before publishing, Kara should:
> - fill in `docs/legal/owner.json` (name, support email, server region, date);
> - consider a short review by a privacy lawyer, especially before launching outside Australia
>   (GDPR, UK GDPR, US state laws);
> - keep this document in step with the app's actual behaviour. `docs/ROADMAP.md` lists what
>   the app does.

**Last updated:** {{DATE}} · **Contact:** {{EMAIL}} · **Operator:** {{OPERATOR}}

## The short version

- Road Less Travelled records where you drive so it can colour in the roads you've explored. It
  does this **only when you start a recording, or when you've switched on automatic recording**.
- Your journeys, explored roads, places and photos are stored **on your phone**. If you sign in,
  they're also backed up to our server so you can restore them on a new phone.
- **We don't sell your data, show ads or use third-party advertising or tracking tools.**
- Family groups are by invitation. You control what your group sees, and it's **never where you are now**.
- Outside map services receive some locations so the app can draw maps and name towns. They don't get your name or
  account. Details are below.
- You can export everything, and you can delete journeys, places or your whole account, at any
  time from inside the app.

## What we collect and why

| Data | When | Why | Where it's kept |
|---|---|---|---|
| **Precise location (GPS)** | Only while recording a journey (manual, or automatic if you turn it on), or while checking whether a trip has begun | To work out which roads you drove, and the distance and duration | Your phone; your backup if you're signed in |
| **Journeys**: route, times, distance, towns passed through | After each recording | Your journey history, statistics and achievements | Your phone; your backup |
| **Explored roads** | After each journey | Your exploration map | Your phone; your backup; shared with your family group, if you join one, while "Share my exploration" is on |
| **Places and discoveries**: name, notes, category, location, date, photos | When you save one | Your saved places and memories | Your phone; your backup; shared with your family group, if you join one, when the place is marked as shared |
| **Photos you add** (resized before backup; we don't read a photo's location data) | When you attach them | Your memories | Your phone; private storage on our server if you're signed in |
| **Account**: email address, display name, map colour, emoji | When you sign up | Signing in, backup and restore, identifying you to your groups | Our server |
| **Group membership** and what you've chosen to share | When you join a group | Family sharing | Our server |
| **Steps**: each day's total, and the steps on a walk | Only if you turn on "Count my steps" | Showing your steps for a day and for a walk | Your phone |
| **Subscription status** (nothing is on sale yet) | If you subscribe, once Wanderer is on sale | Turning on Wanderer | Apple or Google, and RevenueCat, which checks purchases for us. RevenueCat gets a random account number and the purchase, never your name, email or location |

The app doesn't send us crash reports or usage statistics. Google and Apple may give us anonymous crash
figures if you've allowed that in your phone's own settings.

We don't collect contacts, phone numbers or advertising IDs. We don't record your location when you aren't recording.
The app may still use it on your phone, for example to show you on the map or find places nearby.

## Automatic recording

If you turn on automatic recording, the app uses your phone's motion and location services in
the background to notice when you start driving, then records that drive. You can:
- pause it for an hour or until tomorrow;
- delete any trip it recorded;
- turn it off completely.

It catches most trips, not every one. Android shows a notification while the app is recording or
checking whether a trip has begun. iPhone shows its own location indicator.

On Android, if you allow "Physical activity", the phone tells the app when you start moving in a
vehicle or on foot, so automatic recording can begin although
nothing of the app is running. If it says you are walking, the app takes one rough position to see whether you have left the place
where you stopped, and doesn't keep it. The app keeps only the kind of movement and the time (the last 30, on your phone); it never stores a
position with them and never sends them anywhere. Without this permission automatic recording
still works, but notices trips later and can miss short ones.

If you also turn on automatic walks, the phone's own step counter is read while a trip is being checked or
recorded, to tell a walk from a drive. Those readings stay in the phone's memory for half an hour. The steps that belong to a walk are saved with it, like the rest of the walk; the others are thrown away.
It is also read during an automatic drive, so the app can tell that you parked and walked away and end the drive at the car. On iPhone that happens only if you turned on step counting;
then the iPhone's own steps of the last ten minutes are also read when you leave a place, so a walk has its first steps.

If you turn on "Count my steps", the app also keeps how many steps you took each day. Your phone does the counting, also while the app is closed:
on Android, Google Play services keeps the count on the phone for up to ten days, without a Google account; an iPhone keeps its own for about a week
(so its last few days can appear as soon as you turn this on). The app writes down each day's total on your phone. It isn't in your backup, isn't shared with anyone and isn't on postcards.
It is in the file you can make of your own data, and "Delete everything" deletes it. Turn it off and no more is counted; the days already written down stay until you delete everything.

## Services that receive data to make the app work

The app asks these services directly for maps, roads and place names. **None of them receives your name, email or
account.** Some do receive locations, and your internet (IP) address goes with every request. We don't have contracts
with the public map services, and they have their own privacy rules.

| Service | What it receives | Purpose |
|---|---|---|
| OpenFreeMap (map pictures) | The map area you're viewing | Drawing the map |
| Overpass road-data servers (overpass.private.coffee, overpass-api.de) | The roughly 5 km squares you drive through or look at | Road data for colouring your drives, and places nearby |
| Nominatim (OpenStreetMap) | Up to about 12 points along each finished trip, **including where it starts and ends**; the spot where you save a place; and areas you look up. In newer versions the trip points are rounded to about 1 km | Town and street names |
| Photon (komoot) | The words you search for, and a position to put nearby results first | Place search |
| Supabase (our backup server, in {{SERVER_REGION}}) | Your account and backed-up data, encrypted in transit | Backup, restore, groups |
| Wikimedia (some place photos) | Which photo is shown | Place photos |
| Apple or Google, and RevenueCat | Purchase records, if you subscribe once Wanderer is on sale | Subscription billing |
| Google Maps, or another app you open from ours | The destination and stops, only when you tap to open directions | Directions |

## Sharing with family

- Groups are private and invitation-only.
- When you join a group, **"Share my exploration" is on** unless you turn it off in Profile. While it's on, members see
  the roads you've explored and the places marked as shared, with their notes and photos.
- A new place is marked as shared unless you turn that off as you save it.
- Turn "Share my exploration" off and members see only your name, colour and picture.
- Roads you've driven only on Work trips are kept private unless you change that.
- They can't see where you are now, your journey list or times, your private places, or your
  private photos.
- You can leave a group, or stop sharing, at any time.

## Your choices and rights

- **Export:** Profile → Privacy & your data → Export all my data. You get a JSON file
  with everything and a GPX file of your journeys.
- **Delete:** you can delete individual journeys and places, delete all journeys, or delete your
  account. Deleting your account removes your data from our server immediately. Encrypted safety copies of the
  server are deleted within 90 days.
- **Access or correction:** contact us at {{EMAIL}}.
- **Complaints:** contact us first. In Australia you can also contact the Office of the
  Australian Information Commissioner (oaic.gov.au).

## Keeping data safe

- Data is encrypted in transit (HTTPS).
- Access on the server is restricted per user by row-level security: each person can reach only
  their own data and what others have explicitly shared with them. Automated tests check this
  on every build.
- Photos are stored privately and shown only through short-lived links.

## Children

Road Less Travelled is not directed at children under 13. Anyone younger should use it only with a parent
or guardian, who sets up the account and the family group.
If you believe a child has given us personal information without consent, contact us and we will
delete it.

## How long we keep data

We keep your data while your account exists. If you delete your account, we delete your data as
described above. 

## Overseas storage

Our server is in {{SERVER_REGION}}. Backup is optional: if you don't sign in, your journeys stay on your phone.

## Changes

If we change this policy in a way that matters, we'll tell you in the app before the change takes
effect.
