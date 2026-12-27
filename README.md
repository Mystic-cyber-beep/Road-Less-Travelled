# Road Less Travelled

A family road-exploration app for Android and iPhone, from one shared codebase. Record your drives, and every
stretch of road you actually travel is permanently coloured in your own colour. Untravelled
roads stay green. See how much of your town, region or South Australia you've explored, find
the roads you've never been down, and keep a journal of the places you discover along the way.

Built for Kara, Savannah and Dakota: each person has their own account, colour and history,
and the family can see each other's roads in one private group.

---

## Install on your Samsung (no app store needed)

1. On the phone, open the **Releases** page of this repository in Chrome or Samsung Internet:
   `https://github.com/mystic-cyber-beep/road-less-travelled/releases`
   (if the repository is private, sign in to GitHub in the browser first: private release files
   only download for signed-in owners).
2. Open the newest release and, under **Assets**, tap the `RoadLessTravelled-….apk` file to download it.
3. Open the downloaded file. Android will say the browser isn't allowed to install apps:
   tap **Settings → Allow from this source**, go back, and tap **Install**.
   (If Play Protect warns it doesn't recognise the developer, choose **Install anyway**. That
   appears for any app that isn't from the Play Store.)
4. Open the app and follow the three welcome steps. When asked for location, choose
   **While using the app** and then, on the next screen, **Allow all the time**. That is what lets
   it record with the screen locked or while Google Maps is navigating.
5. Allow notifications (the recording notification is how you know it's recording).
6. On the battery step, tap **Open battery settings** and set Road Less Travelled to
   **Unrestricted**. Samsung phones otherwise put background apps to sleep and can stop a recording.
   Also check *Settings → Battery → Background usage limits* and make sure the app is not in
   *Sleeping apps* or *Deep sleeping apps*.

To update later, download the newer APK and install it over the top (**Install** / **Update**,
don't uninstall first). Your profile, settings, journeys, discoveries and explored roads are kept:
every build uses the same app id and signing key, and the database is upgraded in place.

Do the same on Savannah's and Dakota's phones; each person signs in with their own account.

## Install on iPhone (private, no App Store)

The iPhone app is built from the same code as the Android one (the **iPhone app** workflow makes
an unsigned `RoadLessTravelled-….ipa` under **Releases**, tag `ios-latest`). Apple only allows
apps outside the App Store if they are signed with an Apple ID, so there are two routes:

**Free: SideStore (recommended to start), using each daughter's own free Apple ID**
1. One-time setup on a computer (Windows or Mac) with the iPhone plugged in by cable:
   follow the SideStore install guide at https://docs.sidestore.io (it installs SideStore itself,
   signed with the daughter's Apple ID, and pairs the phone).
2. On the iPhone, download `RoadLessTravelled-….ipa` from Releases and open it with SideStore
   (or in SideStore tap **+** and choose the file).
3. Turn on Developer Mode if iOS asks (Settings → Privacy & Security → Developer Mode).
4. Free Apple ID signing lasts **7 days**. SideStore refreshes it on the phone itself (open
   SideStore, tap **Refresh All**, or let its background refresh do it) — no computer needed after
   setup. If it lapses, the app won't open until refreshed; **no data is lost**, and backups are
   in the cloud anyway.
5. Limits: 3 sideloaded apps at once per free Apple ID (SideStore uses one), 10 new app ids per
   week. AltStore Classic works the same way but needs its computer app on the same Wi-Fi to refresh.

**Paid: Apple Developer Program, US$99 a year (≈ A$150)** — only if the weekly refresh gets
annoying. Then TestFlight works: the girls install Apple's TestFlight app, accept an invitation,
and get updates automatically; each build lasts 90 days. Nothing is bought without your say-so.

On iPhone: choose **Allow While Using App → Change to Always Allow** and keep **Precise Location**
on, and leave **Background App Refresh** on for the app. Family sharing, backups, invitations and
discoveries are the same server and code on both phones, so Android and iPhone family members see
each other's roads.

Invitation links on iPhone open the family web page, whose **Open the invitation in the app**
button opens the app (iPhone only allows the web page → app hand-off for privately installed apps;
the invite code is also shown there, as a fallback: Profile → Family → Join).

## Accounts, backup and family sharing

The app comes connected to the family's own free **Supabase** project (`Road-Less-Travelled`,
separate from any other project), so nobody types server details:

1. **Profile → Account & backup → Create account** (email + a password of 8+ characters).
   Anything already recorded on the phone is kept and becomes part of the account.
2. **Profile → Family → Create family**, then **Invite** and send the link to Savannah and Dakota.
   They install the app, create their own accounts, and open the link (or type the code).
3. Backups are automatic: a few seconds after a drive is processed or a discovery is saved, when
   the app is opened, and when reception returns. **Back up now** forces one.
4. On a new phone, just sign in: journeys, explored roads, discoveries and family come back.

Only people with the invite code can join, and you can remove members or make a new code at any
time. Each person chooses whether their roads are shared (Profile → *Share my roads*).

**One setting to check in the Supabase dashboard:** *Authentication → Sign In / Providers →
Email → Confirm email* should be **off**. Supabase's free email service only delivers to the
project owner's own address, so with it on, the girls would never receive their confirmation
email and couldn't sign in.

Supabase pauses free projects after a week with no activity at all. Using the app counts; a small
scheduled GitHub workflow (`supabase-keepalive.yml`) makes one tiny read a day once the
code is on the `main` branch. If it ever pauses, press *Restore* in the dashboard; nothing is lost,
and the app keeps working offline and catches up afterwards.

**Sign-up emails** link to the family web page (below) instead of `localhost`. In the dashboard:
*Authentication → URL Configuration*: set **Site URL** to `https://mystic-cyber-beep.github.io/rlt/auth`
and add `https://mystic-cyber-beep.github.io/rlt/**` under **Redirect URLs**.

### Inviting family

In the app: *Profile → Family → Send invite*. The message contains a normal https link
(`https://mystic-cyber-beep.github.io/rlt/join#code=…`) that is clickable in Messenger, SMS,
WhatsApp and email:

* app installed: tapping it opens the app straight at the invitation;
* not installed: it opens a short page with the invite code and simple install steps;
* not signed up yet: the app keeps the invitation and joins the family as soon as the account is
  created; typing the code in *Profile → Family → Join* always works too.

The code is after `#`, which browsers never send to a web server and link previews can't see.
The page holds no family data, loads nothing from other sites, and is not indexed by search engines.

The page is in `site/` and is served free by GitHub Pages from a separate public repository,
`Mystic-cyber-beep/mystic-cyber-beep.github.io` (so this repository can be private). Builds on
`main` update it and the download there when the `SITE_REPO_TOKEN` secret is set (a fine-grained
token with *Contents: read and write* on that one repository). Android only opens the links
directly in the app because `site/.well-known/assetlinks.json` names the app's signing certificate;
if the app is ever signed with a different key, update the fingerprint there.

**How the server was set up** (for reference, e.g. to set it up again): `supabase/schema.sql`
holds the tables, row-level security, family functions and private photo storage, and
`scripts/supabase-setup.mjs` installs it with a Supabase access token limited to that one project,
runs the 29 privacy checks on the real server inside a transaction that is rolled back, and builds
the project's public key into `src/config/server.ts`. The public ("anon") key is designed to ship
inside apps: on its own it grants nothing, and every row and photo is protected by the
row-level security rules.

## Using the app

**Explore** (the map)
- Green lines are roads you haven't driven yet; coloured lines are explored. The chips at the top
  switch between *Me*, *Family* (each person's colour as side-by-side stripes where you've
  shared a road), one family member, or *None*. *Unexplored* turns the green layer on/off.
- **Start drive**: choose who's driving and who's a passenger. While recording, the screen
  shows only big Pause / Resume / Finish buttons; detailed controls are hidden for the driver
  while moving.
- You can switch to Google Maps, lock the phone, or use other apps: the "Recording your drive"
  notification stays while it records. Tap it to come back.
- **Finish**: the app matches your GPS trace to the roads you actually drove and colours exactly
  those sections, not the whole street, and never the parallel road next to it. With no
  reception, the drive is saved and coloured automatically when you're back online.
- **Surprise me**: picks a nearby road you've never driven that is legal to drive (no private,
  no-access or closed roads). Settings let you include unsealed roads and 4WD tracks.
- **Search** (the bar at the top): find an address or place. You'll see the explored and
  unexplored roads around it, and can:
  - **Open in Google Maps** for normal navigation; or
  - **Explore route**: a route that deliberately uses roads you haven't driven yet, with its
    distance and time compared with the fastest route, then open it in Google Maps
    (the route is passed as waypoints).
- Tap any road to see its name and everyone in the family who has driven it.
- Long-press the map to add a discovery at that spot.

### Automatic recording (optional, off by default)
Profile → **Automatic recording**. When it's on, the app notices when you start driving and
records the drive by itself, then finishes it 5 minutes after you park, and colours the roads.
- **Battery**: no GPS runs between drives. The phone's own low-power location system watches a
  200 m circle around where you stopped; only when you leave it does the app wake and check for
  driving speeds for up to 6 minutes. Walks, bikes and short trips are deleted at once and never
  saved. If you keep walking around (shops, parks), the circle grows so it wakes less often.
- **Privacy pause**: pause for 1 hour or until tomorrow morning (also from the larger widget).
  While paused, nothing is recorded or checked. If a check starts when you're not driving, the
  map shows **Not driving** to delete it straight away.
- **Offline**: recording needs no reception; roads are coloured when you're back online.
- **Honest caveats**: the first few hundred metres of a drive may be missed while it confirms
  you're driving. Trains, buses and fast e-bikes can look like driving: delete those journeys
  (or pause). On Android, if the phone won't allow recording to start in the background, you get
  an "Are you driving?" notification — one tap starts it. On iPhone it needs location **Always**.

### Home screen widgets
Two widgets, Android and iPhone. Both adapt to whatever size you stretch them to:
- **Road badge (small)**: a little illustrated road badge and a Start / Stop button. On Android
  it starts at 2×1 and shrinks to 1×1 (badge only; tap to start/stop) or grows to 2×2.
- **Explorer map (large)**: mostly a mini map of the roads you've explored (yours bold in your
  colour, family thinner, unexplored roads faint), with a small km-explored card and compact
  Start / Stop and pause buttons. Android 4×2 by default (3×2 up to 4×4); on iPhone small,
  medium or large.
Add them like any widget (touch and hold the home screen → Widgets → Road Less Travelled). The
map is redrawn after each drive and every couple of minutes while recording. Tapping Start opens
the app for a moment (phones only let an app start GPS recording itself), then you can lock it.

**Journeys**: every drive with date, route map, distance driven, new km and repeat km. Rename,
share as GPX, or delete (deleting removes roads that only that journey explored).

**Discoveries**: beaches, waterfalls, lookouts, picnic spots, nature walks, places to revisit and
more, with photos, notes and dates. Each can be private or shared with the family. They appear on
the map.

**Statistics**: unique roads and km explored, total km driven, drives, regions and towns visited,
achievements, a family leaderboard, and exploration percentage for where you are now, your
council area, all of South Australia, or any suburb/town/region you search for. Percentages use
the total length of public mapped roads in that area. Driving the same road again adds to *km
driven* but never to *unique km*.

**Profile**: name, emoji, road colour, sharing on/off, light/dark/automatic theme,
account and backup, family, offline maps, and privacy and data.

### How road data loads
The green unexplored roads come straight from the map's vector tiles, so they appear as fast as
the map itself. The detailed road data used to colour your drives, Surprise Me and exploration
routes is downloaded from OpenStreetMap in tiles of about 5 km. That happens quietly in the
background for the area you're looking at (once the map stops moving, from street-level zoom),
around you when the app opens, and along your drive. Each tile is downloaded once and kept on
the phone. Loading never blocks the screen: Start drive and the tabs always work, and a
Cancel button sits beside the loading message.

### Offline maps
**Profile → Offline maps**: download your current view or a named region (up to about a
200 × 200 km area per download) before heading somewhere without reception. This saves both the
map and the road data, so drives there are coloured without signal.

## Privacy

- No live location sharing: family members only see journeys after they're finished, and only if
  that person has *Share my roads* turned on. Even then they see the roads, not the GPS trace,
  times or the journey list (journeys stay private to you).
- Data lives on your phone first. With an account, it's also stored in the family's own Supabase
  project, which only you control, behind row-level security rules (tested in `supabase/tests/`,
  on a local database in every build and on the real server during setup).
- **Profile → Privacy & data**:
  - **Export**: everything as JSON plus all drives as GPX.
  - **Delete all journeys**.
  - **Delete account**: removes your data from the phone and the server, including photos.
- Searches go to OpenStreetMap's free geocoders (Photon/Nominatim) without any account details.

## Free services used

| What | Service | Cost |
|---|---|---|
| Map display | OpenFreeMap vector tiles (OpenStreetMap data) | free, no key |
| Road data for matching, stats, routing | OpenStreetMap via the Overpass API | free |
| Address search | Photon (komoot) and Nominatim | free |
| Accounts, sync, photos | Supabase free tier (your own project) | free |
| App builds | GitHub Actions + Releases | free (see note below) |
| iPhone install | SideStore/AltStore with a free Apple ID | free (7-day refresh) |
| Navigation | Google Maps app (opened with the route) | free |

GitHub Actions note: while this repository is public, builds are unlimited. Once private, the free
plan gives 2,000 minutes a month, and iPhone (macOS) builds count ten times; one iPhone build is
roughly 25–40 minutes, so about 150–400 of the allowance. That's why the iPhone build only runs on
`main` or when started by hand. If the allowance runs out, builds just stop until next month:
nothing is charged unless you set a spending limit.

No paid services are used or required. Routing (fastest and exploration routes) is computed on
the phone from the OpenStreetMap roads, so there's no routing API to pay for. Coverage is all of
Australia: the app downloads road data for wherever you are, so interstate trips work without
changes.

## Limitations to know about

- Roads are coloured when you **finish** a drive (and the live trace is shown while driving),
  not segment-by-segment during the drive.
- Exploration routes are planned for destinations up to about 90 km away; further away, use
  Google Maps directly.
- Google Maps only takes a limited number of stops from another app, so the exploration route
  is handed over as up to 8 waypoints on its unexplored stretches. Google Maps then plans the
  roads between those stops itself, so its route can differ slightly from the one shown in
  this app.
- Each person records on their own phone. A passenger's phone records for them; there's no
  "credit everyone in the car" from a single phone.
- Accuracy depends on GPS. Very short side-trips under about 40 m may not be counted, so that
  nearby roads aren't falsely coloured.
- Map and road data come from OpenStreetMap. A track that isn't mapped there can't be counted
  (you can add it at openstreetmap.org and it will appear after the next refresh).

## Signing (optional)

Release APKs are built by GitHub Actions. Until you add your own signing key they're signed
with a development key, which works fine for installing. To sign with your own key, create one
(`keytool -genkeypair -v -keystore rlt.jks -alias rlt -keyalg RSA -keysize 2048 -validity 10000`)
and add these repository secrets under *Settings → Secrets and variables → Actions*:
`ANDROID_KEYSTORE_BASE64` (the `.jks` file, base64-encoded), `ANDROID_KEYSTORE_PASSWORD`,
`ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. Note: switching keys means uninstalling once
(export your data first, or sign in so it restores).

## Development

Expo (React Native, TypeScript) with MapLibre, expo-location's foreground service, and SQLite.

```bash
npm ci
npm run typecheck
npm test                     # map matching, routing, stats, achievements, record→process→delete
bash supabase/tests/run.sh   # privacy (RLS) tests against a local PostgreSQL, if installed
RLT_PG_HOST=localhost npx jest cloud liveSharing   # live sharing between several phones, accounts, backup & family sharing (and backup in trouble) against a local stand-in for Supabase
bash supabase/tests/load.sh  # thousands of made-up people at once on a throwaway local database
npx expo prebuild --platform android && cd android && ./gradlew assembleRelease
```

Every push builds an APK in GitHub Actions (`.github/workflows/android.yml`) and publishes it to
Releases: `android-latest` for `main`, `android-next-<branch>` for other branches (a build picked for the phone check
keeps its own `android-latest-<branch>` link).

Layout: `src/core` (pure logic: road model, HMM map matcher, router, stats), `src/services`
(GPS recording, processing, OSM data, sync, export), `src/app` (screens), `supabase/` (server
schema and tests).
