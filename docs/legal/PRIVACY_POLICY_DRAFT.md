# Road Less Travelled — Privacy Policy (DRAFT for review)

> **Draft only. This is not legal advice.**
> Before publishing, Kara should:
> - fill in the [bracketed] details;
> - consider a short review by a privacy lawyer, especially before launching outside Australia
>   (GDPR, UK GDPR, US state laws);
> - keep this document in step with the app's actual behaviour. `docs/ROADMAP.md` lists what
>   the app does.

**Last updated:** [date] · **Contact:** [support email] · **Operator:** [legal name / business
name, ABN]

## The short version

- Road Less Travelled records where you drive so it can colour in the roads you've explored. It
  does this **only when you start a recording, or when you've switched on automatic recording**.
- Your journeys, explored roads, places and photos are stored **on your phone**. If you sign in,
  they're also backed up to our server so you can restore them on a new phone.
- **We don't sell your data, show ads or use third-party advertising or tracking tools.**
- Family and friends only see what you choose to share with them, and **never where you
  are now**, unless you start a live share with them yourself.
- You can export everything, and you can delete journeys, places or your whole account, at any
  time from inside the app.

## What we collect and why

| Data | When | Why | Where it's kept |
|---|---|---|---|
| **Precise location (GPS)** | Only while recording a journey (manual, or automatic if you turn it on) | To work out which roads you drove, and the distance and duration | Your phone; your backup if you're signed in |
| **Journeys**: route, times, distance, towns passed through | After each recording | Your journey history, statistics and achievements | Your phone; your backup |
| **Explored roads** | After each journey | Your exploration map | Your phone; your backup; shared with your groups only if you turn sharing on |
| **Places and discoveries**: name, notes, category, location, date, photos | When you save one | Your saved places and memories | Your phone; your backup; shared with groups only if you mark a place as shared |
| **Photos you add** (resized before backup; we don't read photo location data unless you allow it) | When you attach them | Your memories | Your phone; private storage on our server if you're signed in |
| **Account**: email address, display name, map colour, emoji | When you sign up | Signing in, backup and restore, identifying you to your groups | Our server |
| **Group membership** and what you've chosen to share | When you join a group | Family and friends features | Our server |
| **Subscription status** (in future) | If you subscribe | Unlocking Wanderer features | Apple or Google, our subscription provider [RevenueCat], our server |
| **Crash reports** (in future, if added) | If the app crashes | Fixing bugs. Location and personal data are removed | [Sentry], [region] |

We don't collect contacts, phone numbers, advertising IDs, or your location when you aren't
recording.

## Automatic recording

If you turn on automatic recording, the app uses your phone's motion and location services in
the background to notice when you start driving, then records that drive. You can:
- pause it at any time (1 hour, until tomorrow, or indefinitely);
- mark a drive as "not driving";
- turn it off completely.

Your phone shows a notification while recording is active.

On Android, if you allow "Physical activity", the phone tells the app when you start moving in a
vehicle or on foot, so automatic recording can restart if Android has closed the app. The app
keeps only the kind of movement and the time (the last 30, on your phone); it never stores a
position with them and never sends them anywhere. Without this permission automatic recording
still works while its background notification is running.

## Services that receive data to make the app work

These services receive limited data to show maps and road information. **They never receive your
account or journey history.**

| Service | What it receives | Purpose |
|---|---|---|
| OpenFreeMap (map tiles) | Your IP address and the map area you're viewing | Drawing the map |
| OpenStreetMap services: Overpass (road data), Nominatim / Photon (search and place names) | Your IP address and the area or search text requested. This can reveal the approximate area you're in or driving through | Road data for matching your drives, place search, suburb and town names |
| Supabase (our backup server; data centre in [Ireland, EU]) | Your account and backed-up data, encrypted in transit | Backup, restore, groups |
| Apple / Google | Purchase records, if you subscribe | Subscription billing |

[Before launch: list any replacements for the public OpenStreetMap services. See ROADMAP risks
R1 and R2.]

## Sharing with family and friends

- Groups are private and invitation-only.
- Sharing is off for anything you haven't chosen to share.
- Other members can see only the roads you've explored (if you've turned sharing on), places
  you've marked as shared, and your name, colour and achievements.
- They can't see where you are now, your journey list or times, your private places, or your
  private photos.
- You can leave a group, or stop sharing, at any time.

## Live sharing (Share my journey, Meet Up, Convoy)

[Built and tested, but switched off until launch approval. Keep this section only once it is on.]

- Live sharing is off unless you start it, each time. It is for people aged 18 or over.
- Only people you invite with a private link, and who accept, can see you. Nobody, including your
  family, can switch it on for you or ask your phone where it is.
- They see your name, colour, marker, latest position, direction, how accurate and how old it is.
  They see your last 1.5 km only if you choose that. Never your history, home, work or private pins:
  nothing is sent within 250 metres of places where your trips often start or finish.
- Our server keeps only your latest position, replaced by the next one. It is deleted when you stop,
  finish or run out of time. A record that a session took place, without any location, is deleted a
  day after it ends. Reports of unwanted contact are kept without any location.
- It always ends by itself, after 12 hours at most. It is not an emergency service.

## Your choices and rights

- **Export:** Profile → Privacy & your data → Export, which downloads all your data as files
  (GPX and JSON).
- **Delete:** you can delete individual journeys and places, delete all journeys, or delete your
  account. Deleting your account removes your data from our server immediately and from backups
  within [30] days.
- **Access or correction:** contact us at [email].
- **Complaints:** contact us first. In Australia you can also contact the Office of the
  Australian Information Commissioner (oaic.gov.au).

## Keeping data safe

- Data is encrypted in transit (HTTPS).
- Access on the server is restricted per user by row-level security: each person can reach only
  their own data and what others have explicitly shared with them. Automated tests check this
  on every build.
- Photos are stored privately and shown only through short-lived links.

## Children

Road Less Travelled is not directed at children under [13/16]. Younger family members can use it
only as part of a family group set up by a parent or guardian [age safeguards: see the roadmap].
If you believe a child has given us personal information without consent, contact us and we will
delete it.

## How long we keep data

We keep your data while your account exists. If you delete your account, we delete your data as
described above. If an account is inactive for [3] years, we will email you before deleting it.

## Overseas storage

Our server is in [Ireland (EU)]. By using backup you consent to your data being stored there.
[Confirm the APP 8 cross-border wording with an adviser.]

## Changes

If we change this policy in a way that matters, we'll tell you in the app before the change takes
effect.
