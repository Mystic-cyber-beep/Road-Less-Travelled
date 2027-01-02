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

- Road Less Travelled records where you drive and walk so it can keep your trips and colour in the roads you've driven. It
  does this **only when you start a recording, or when you've switched on automatic recording**.
- Your journeys, explored roads, places and photos are stored **on your phone**. If you sign in,
  most of it is also backed up to our server so you can restore it on a new phone. What isn't is listed below.
- **We don't sell your data, show ads or use third-party advertising or tracking tools.**
- Family groups are by invitation. You control what your group sees, and it's **never where you are now**.
- Outside map services receive some locations so the app can draw maps and name towns. They don't get your name or
  account. Details are below.
- You can export everything, and you can delete journeys, places or your whole account, at any
  time from inside the app.

## What we collect and why

| Data | When | Why | Where it's kept |
|---|---|---|---|
| **Precise location (GPS)** | While recording a journey (started by you, or automatic if you turn it on). With automatic recording on, also for a few minutes after your phone wakes the app, to check whether a trip has begun | To work out which roads you drove, and the distance and duration; and to notice a trip beginning | The exact points of a trip stay on your phone. Only a simplified route goes in the backup. If no trip had begun, what was checked is deleted |
| **Drives**: route, times, distance, towns passed through | After each recording | Your journey history, statistics and achievements | Your phone; your backup, with a simplified route |
| **Walks, trip notes, what a trip was for, photos on trips** | After each walk, or when you add them | Your journal | Your phone |
| **My Pins and boards** | When you save one | Your lists and boards | Your phone |
| **Explored roads** | After each journey | Your exploration map | Your phone; your backup; shared with your family group, if you join one, while "Share my exploration" is on |
| **Places and discoveries**: name, notes, category, location, date, photos | When you save one | Your saved places and memories | Your phone; your backup; shared with your family group, if you join one, when the place is marked as shared |
| **Photos you add** (where a photo was taken is removed before it is sent anywhere) | When you attach them | Your memories | Your phone; private storage on our server if you're signed in |
| **Account**: email address, display name, map colour, emoji | When you sign up | Signing in, backup and restore, identifying you to your groups | Our server |
| **Group membership** and what you've chosen to share | When you join a group | Family sharing | Our server |
| **Steps**: each day's total, and the steps on a walk | Only if you turn on "Count my steps" | Showing your steps for a day and for a walk | Your phone. The steps of a walk will also be in your backup once our server can keep walks; each day's total never is |
| **Subscription status** (nothing is on sale yet) | If you subscribe, once Wanderer is on sale | Turning on Wanderer | Apple or Google, and RevenueCat, which checks purchases for us. RevenueCat gets a random account number and the purchase, never your name, email or location |

The app doesn't send us crash reports or usage statistics. Google and Apple may give us anonymous crash
figures if you've allowed that in your phone's own settings.

We don't collect contacts, phone numbers or advertising IDs. We keep a record of where you
went only while a trip is being recorded. At other times the app may use your location on your phone, for example to show
you on the map, find places nearby or, with automatic recording on, notice a trip beginning.

## Automatic recording

If you turn on automatic recording, the app uses your phone's motion and location services in
the background to notice when you start driving, then records that drive. Between trips nothing of the app runs. Your phone
wakes it when you leave the area where you last stopped or, on Android, when it reports that you're in a vehicle or walking.
The app then checks for a few minutes, with GPS if needed. If no trip has begun, it stops and those positions are deleted.
You can:
- pause it for an hour or until tomorrow;
- delete any trip it recorded;
- turn it off completely.

It can miss the first kilometre or so of a trip, and miss a very short trip altogether. If a trip matters, press Start
yourself. Starting a trip yourself needs location only while you're using the app; automatic
recording needs it all the time, and the app explains why before your phone asks. Android shows a notification while the app is recording or
checking whether a trip has begun. iPhone shows its own location indicator.

On Android, if you allow "Physical activity", the phone tells the app when you start moving in a
vehicle or on foot, so automatic recording can begin although
nothing of the app is running. If it says you are walking, the app takes one rough position to see whether you have left the place
where you stopped, and doesn't keep it. The app keeps only the kind of movement and the time (the last 30, on your phone); it never stores a
position with them and never sends them anywhere. Without this permission automatic recording
still works, but notices trips later and can miss short ones.

Automatic walks go on together with automatic drives, and have their own switch. While they are on, the phone's own step counter is read while a trip is being checked or
recorded, to tell a walk from a drive. Those readings stay in the phone's memory for half an hour. The steps that belong to a walk are saved with it, like the rest of the walk; the others are thrown away.
It is also read during an automatic drive, so the app can tell that you parked and walked away and end the drive at the car. On iPhone that happens only if you turned on step counting;
then the iPhone's own steps of the last ten minutes are also read when you leave a place, so a walk has its first steps.

If you turn on "Count my steps", the app also keeps how many steps you took each day. Your phone does the counting, also while the app is closed:
on Android, Google Play services keeps the count on the phone for up to ten days, without a Google account; an iPhone keeps its own for about a week
(so its last few days can appear as soon as you turn this on). The app writes down each day's total on your phone. It isn't in your backup, isn't shared with anyone and isn't on postcards.
It is in the file you can make of your own data, and "Delete everything" deletes it. Turn it off and no more is counted; the days already written down stay until you delete everything.

## What the backup doesn't hold yet

Walks and steps (each day's total too), trip notes, what a trip was for, photos on trips, My Pins and boards, and the exact GPS points of any trip stay on your phone. "Export all my data" gives you these in a file you keep yourself.

Your phone's own backup (Google's or Apple's), if you use one, may keep a copy of what's in the app.

## Services that receive data to make the app work

The app asks these services directly for maps, roads and place names. **None of them receives your name, email or
account.** Some do receive locations, and your internet (IP) address goes with every request. We don't have contracts
with the public map services, and they have their own privacy rules.

| Service | What it receives | Purpose |
|---|---|---|
| OpenFreeMap (map pictures) | The map area you're viewing | Drawing the map |
| Overpass road-data server (overpass.private.coffee; test versions of the app also use overpass-api.de) | The roughly 5 km squares you drive through or look at | Road data for colouring your drives, and places nearby |
| Nominatim (OpenStreetMap) | Areas you pass through, and the area where you save a place, rounded to about 1 km; and names you look up | Town and street names |
| Photon (komoot) | The words you search for, and a position rounded to about 11 km to put nearby results first | Place search |
| Supabase (our backup server, in {{SERVER_REGION}}) | Your account and backed-up data, encrypted in transit | Backup, restore, groups |
| Wikimedia and Wikidata (some place photos) | Which place or photo is shown | Place photos |
| Apple or Google, and RevenueCat | Purchase records, if you subscribe once Wanderer is on sale | Subscription billing |
| Google Maps, or another app you open from ours | The destination and stops, and for some trips where it starts or ends, only when you tap to open directions | Directions |

## Sharing with family

- Groups are private and invitation-only.
- When you join or start a group, **the app asks whether to share** what you've explored, and shares nothing unless you
  say yes. If you do, members see the roads you've explored and the places marked as shared, with their notes and photos.
  Older versions of the app started with this on: check "Share my exploration" in Profile → Family and sharing.
- A new place is marked as shared unless you turn that off as you save it.
- Turn "Share my exploration" off and members see only your name, colour and picture.
- Roads you've driven only on Work trips are kept private unless you change that.
- They can't see where you are now, your journey list or times, your private places, or your
  private photos.
- You can leave a group, or stop sharing, at any time.

## Your choices and rights

- **Export:** Profile → Privacy and backup → Privacy and your data → Export all my data. You get one file with your
  journeys and saved places, and your own photos if you choose them.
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
