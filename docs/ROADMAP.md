# Road Less Travelled — Audit, Roadmap, Business Model and Risks

> Companion to `docs/PRODUCT_VISION.md`. Progress is tracked in `docs/PROGRESS.md`.
> Prices and costs are estimates as of December 2026, at about US$1 = A$1.55.
> Check them again before committing money.

---

## 1. Audit: what exists today (December 2026)

✅ done · 🟡 partly done · ❌ not started

### Personal map
| Feature | State | Notes |
|---|---|---|
| Explored vs unexplored roads, coloured automatically | ✅ | Explored pieces are 50 m road sections matched to OSM; unexplored roads come from vector tiles |
| Accurate matching; repeats never add unique km | ✅ | Matcher plus tests (parallel roads, repeats) |
| Your own colour; family colours | ✅ | Colour per person; Me / Family / person / None filters |
| Zoom from streets to the world | 🟡 | Map tiles are worldwide and explored roads are stored locally. No zoomed-out summary layer yet (countries or states explored) |
| Filter by date, date range, place or trip | ❌ | |
| Nudges to explore (Surprise me, exploration routes) | ✅ | Routing runs on the phone |

### Recording
| Feature | State | Notes |
|---|---|---|
| Manual Start/Stop, screen locked, offline | ✅ | Android foreground service, iOS background location |
| Automatic detection, privacy pause | 🟡 | Built and tested in CI. Not yet proven on real phones |
| Widgets, Android and iPhone | 🟡 | Being redesigned in this branch |
| Rename and delete journeys; GPX export | ✅ | |
| Notes on journeys; trim or correct a recording | ❌ | |
| Trips (group journeys) | ❌ | Needs a data model change; worth doing before launch |
| "What did I do on this date?" | 🟡 | Journeys are listed by month, with no calendar or date search |

### Discoveries and places
| Feature | State | Notes |
|---|---|---|
| Save from map (long-press) or current position | ✅ | Title, category, notes, date, photos, private/shared |
| Save from a past journey | ❌ | |
| Favourite, rating, custom categories | ❌ | |
| Collections; wishlist (not yet visited) | ❌ | |
| Links to journeys and trips | ❌ | |
| Persist across devices and reinstalls | ✅ | Backed up to Supabase; restore tested |

### Photos and memories
| Feature | State | Notes |
|---|---|---|
| Camera and gallery photos on discoveries, private cloud backup | ✅ | Private bucket, signed URLs, row-level security |
| Compression, thumbnails | 🟡 | JPEG quality 0.7 but full resolution, no thumbnails: a storage cost risk |
| Gallery by time or place, albums, captions, "on this day" | ❌ | |
| Use photo GPS and date (with consent) | ❌ | Photo metadata is currently switched off |

### Challenges and achievements
| Feature | State | Notes |
|---|---|---|
| Achievements, calculated from stats | ✅ | About 20; icons, no illustrated badges. One is South Australia-specific ("outback") |
| Area completion % (suburb, town, region) | 🟡 | Uses Nominatim boundaries and Overpass roads. Works, but relies on public servers (see risks) |
| Choose-your-own challenges, badge art, seasonal challenges | ❌ | |

### Family and friends
| Feature | State | Notes |
|---|---|---|
| Private family group with https invite links | ✅ | One group per person |
| Combined map, colour per person, leaderboard | ✅ | |
| Share or stop sharing roads | ✅ | One switch for everything |
| Several groups (friends, couples); per-group permissions | ❌ | Needs a schema change; plan it before launch |
| Shared trips, bucket lists, meetup spots, shared albums | ❌ | |
| Safeguards for younger users | ❌ | Needs an age gate and defaults |

### Statistics and recaps
| Feature | State | Notes |
|---|---|---|
| Unique vs total km, roads, places, states, journeys, area % | ✅ | |
| Progress over time, monthly and yearly recaps, share cards | ❌ | |

### Worldwide readiness
| Feature | State | Notes |
|---|---|---|
| Maps and road data anywhere | ✅ | |
| Search | 🟡 | Being changed in this branch: it was limited to Australia |
| Miles / kilometres | 🟡 | Being added in this branch |
| Locale-aware dates and numbers | 🟡 | Being changed in this branch: they were hard-coded to Australian English |
| Australia-specific shortcuts | 🟡 | The "South Australia" stats shortcut, the outback achievement and Adelaide as the default map centre |

### Commercial, security and operations
| Feature | State | Notes |
|---|---|---|
| Row-level security | ✅ | 29 automated privacy tests in CI |
| Data export and account deletion | ✅ | |
| Verified email sign-up | ❌ | Confirm-email was switched off for family testing. It must be on before launch |
| Production signing keys | ❌ | Android uses the public Expo debug key. iOS needs the Apple account |
| Private source repository | ❌ | Waiting for the public family-site repository |
| Subscriptions, paywall, entitlements | ❌ | |
| Crash reporting and analytics | ❌ | Choose privacy-respecting options |
| Production backend | ❌ | Supabase Free pauses after a week of inactivity and has no backups. Pro is needed at launch |
| Privacy policy, terms, store listings | ❌ | |
| iPhone build | 🟡 | Unsigned build works in CI. TestFlight needs the Apple account |

---

## 2. Phases: the fastest responsible route to launch

Kara's six phases are kept, with two changes:
1. **Data-model changes that are painful after launch** (trips, multiple groups with
   per-group sharing, place collections, photo thumbnails) move into Phases 1–2, so live user
   data never has to be migrated.
2. **Store accounts and closed testing start early.** Google requires new *personal* developer
   accounts to run a closed test with at least 12 testers for 14 days before production
   access, and identity verification takes days. Starting early runs that clock alongside
   development instead of after it. A business account avoids the rule but needs a D-U-N-S
   number. Check Google's current terms when signing up.

### Phase 1 — Secure foundations (now, about 3–4 weeks)
- Worldwide basics:
  - global search;
  - km/miles;
  - locale-aware dates and numbers;
  - no Australia-only defaults.
- Production Android signing key, stored as a GitHub secret. Set up as an **update** of the
  current app, so the family's data is kept: they install once more, then sign in and restore
  from backup. Test the restore first.
- Verified email sign-up, Supabase custom SMTP on a free tier, and password reset.
- Photo pipeline: resize to at most 2048 px, about 200 KB thumbnails, and backup quotas.
- Road and place data fit for commercial use (see Risks R1–R2): static road tiles built from
  OSM extracts, and a geocoder with a commercial-use plan.
- Crash reporting (Sentry's free tier, with location data scrubbed).
- Schema versioning and migrations for the local SQLite and server databases.
- Privacy policy and terms (drafts for review); age gate.

### Phase 2 — Journeys, places and memories (about 4–6 weeks)
- Trips, journey notes and trimming, and a timeline and calendar ("on this day").
- Places: favourites, ratings, custom categories, collections, wishlist, link to journeys and
  trips, and save from a past journey.
- Photo gallery (by time, place and trip), albums, captions, and tap a photo to see it on the
  map. Photo GPS and date import, opt-in.
- **Groups v2:** several private groups (family, friends, couples) with per-group sharing
  settings. The existing family becomes the first group, with its data kept.

### Phase 3 — Challenges, recaps and the premium redesign (about 4–6 weeks)
- Challenge framework: pick-your-own challenges; area completion over eligible public roads
  only; 100 km of new roads, waterfalls, beaches, every state, new countries; family challenges.
- Illustrated collectible badges in the vintage outdoor-patch style.
- Monthly and yearly recap cards (shareable, with sensitive places excluded).
- Full visual redesign: typography, navigation, photo-led cards, galleries, group screens,
  onboarding, transitions, light and dark modes. Map styling and colours.

### Phase 4 — Commercial readiness and private beta (about 3–4 weeks, overlapping Phase 3)
- RevenueCat with Apple and Google subscriptions in **sandbox only**: Wanderer monthly and
  annual, free trial, restore purchases, cancellation, and complimentary access for test
  accounts.
- Paywall and plan comparison screen; feature gating that never locks existing data.
- Store listings, screenshots and promo art; privacy labels and data-safety forms; background
  location justifications and demo video.
- Supabase Pro, a production project and backups (cost approval needed).
- TestFlight and the Google closed test with friends and family (12+ testers).

### Phase 5 — Public launch
- Australia first; the app is built for worldwide release.
- Watch crashes, costs and reviews; ship quick fixes.

### Phase 6 — Growth
- Shared trips, bucket lists and meetup spots that someone chooses to share (opening in any
  navigation app). Shared albums, achievement celebrations, and seasonal and community
  challenges.
- Advanced recaps, offline map packs, more widgets, and international marketing.
- Work report v1: optional shift start and end; the worker reviews and saves their own file
  (`docs/WORK_PILOT_CRITERIA.md`). Employer sharing only after real-phone accuracy, legal advice and Kara's yes.
- Travel modes after hand-entered flights: public transport labels, separate passenger totals (`docs/TRAVEL_MODES.md`).
  Adult sharing abroad only after the two-phone test passes.

### The smallest worthwhile commercial version (v1.0)
- Map plus manual and automatic recording, offline, and widgets.
- Journeys with trips, notes and a timeline.
- Places with favourites, collections, wishlist and photo galleries.
- About 10 starter challenges with illustrated badges, plus area completion.
- Private groups with invitation links and per-group sharing.
- Stats plus a yearly recap card.
- Wanderer subscription with a trial.
- Worldwide support; export and deletion; verified accounts.

Shared bucket lists and meetups, community challenges and advanced recaps come after launch
(1.1+).

---

## 3. Recommended free / premium split

Principles:
- Free must be a complete, lovable explorer's app. That is what gets it recommended.
- Premium adds depth, memories and togetherness.
- Nothing a user has created is ever locked: if Wanderer lapses, everything stays visible,
  exportable and backed up. Only *new* premium-only items, and space beyond the free limits,
  pause.

| | **Explorer (free)** | **Wanderer (A$4.99/mo or A$39.99/yr, 7-day trial)** |
|---|---|---|
| Personal map, explored roads, unlimited journeys and history | ✅ forever | ✅ |
| Manual recording, offline | ✅ | ✅ |
| Automatic recording | ✅ (the habit loop: keep it free) | ✅ plus extras: trip auto-grouping, per-vehicle/passenger rules |
| Discoveries / places | ✅ unlimited | ✅ |
| Photo backup | 100 photos (≈40 MB) | Generous fair use (e.g. 10,000 photos / 5 GB) |
| Galleries | ✅ basic (per place, per journey) | ✅ albums, trip stories, "on this day" |
| Collections, wishlist | 3 collections | Unlimited |
| Statistics | ✅ core totals | ✅ progress over time, area breakdowns, heatmaps |
| Recaps | Yearly recap card | Monthly and yearly recaps, custom share cards |
| Challenges and badges | ✅ starter set plus 1 active custom challenge | ✅ full catalogue, seasonal, unlimited custom, group challenges |
| Groups | 1 group, up to 6 people | Unlimited groups and members; shared trips, bucket lists and albums |
| Widgets | Small widget | Map widget and future widgets |
| Map customisation | Your road colour | Map themes, per-trip colours |
| Explore routes / Surprise me | A few per week | Unlimited |
| Offline map downloads | 1 area | Unlimited areas |
| Data export and account deletion | ✅ always free | ✅ |

Rough unit economics per paid subscriber:
- A$4.99 a month is about A$4.54 after Australian GST, and about **A$3.86** after Apple's or
  Google's 15% small-business commission.
- The annual plan works out to about A$2.57 a month net.
- RevenueCat is free up to US$2,500 a month in tracked revenue, then 1%.

---

## 4. Major risks

| # | Risk | Impact | Mitigation | Cost |
|---|---|---|---|---|
| R1 | **Road data from the public Overpass API.** It's a volunteer-run community service, not meant for commercial app traffic | Blocking or throttling at scale breaks road matching and unexplored roads | Pre-build compact road tiles from OSM extracts (Geofabrik, free) on a scheduled GitHub Action. Host them as static files on Cloudflare R2 (free egress) or Supabase Storage. The app already caches by 0.05° tile, so only the download source changes | Australia under A$5/month; world later about A$10–30/month |
| R2 | **Place search via public Nominatim.** Its policy allows only moderate, user-triggered use, at most 1 request/second in total | Blocks once there are many users | Use Photon/Nominatim on a free-tier commercial host (e.g. Geoapify or LocationIQ free tiers), or self-host Photon later. Cache results | A$0 to start, up to about A$50/month |
| R3 | **OSM licence (ODbL).** Explored roads are derived from OSM | Non-compliance | Keep "© OpenStreetMap contributors" visible (already in the map and profile) and in the store listing. Per-user explored data is private use. Get a short licence review before publishing any public datasets | Free |
| R4 | **Map tiles from OpenFreeMap.** Free and allows commercial use, but has no SLA | Outage means blank maps | Keep a fallback style: self-host a Protomaps PMTiles extract on R2 | About A$2–5/month if needed |
| R5 | **Store review of background location** (Google's declaration plus demo video; Apple guideline 5.1.1 and its "Always" justification) | Rejection or delay | Clear in-app explanation before asking; recording only while driving; automatic mode opt-in; a short demo video | Free |
| R6 | **Signing key.** Android uses the public debug key | Anyone could sign a lookalike update; Play requires a proper key | Generate a production key (stored in GitHub secrets plus Kara's offline backup) and enrol in Play App Signing. Switching needs one reinstall, after backup | Free |
| R7 | **Supabase Free** pauses after 7 idle days and has no backups | Data-loss risk at launch | Move to Pro (daily backups) at the start of the beta | About A$39/month |
| R8 | **Storage costs from photos and GPS** | Costs grow faster than income | Resize and make thumbnails; simplify and encode routes compactly; quotas by tier; serve images through a CDN with signed URLs | |
| R9 | **Younger users and privacy law** (Australian Privacy Act and the Children's Online Privacy Code being developed by the OAIC; GDPR or UK GDPR if launching there) | Legal exposure | Age gate (16+, or a parent-managed family member); strict defaults; no live location; a privacy policy reviewed before launch; data stored in a known region | Possibly a one-off legal review |
| R10 | **Name and trademark.** "Road less travelled" is a common phrase (Frost's poem; existing marks such as US "THE ROAD LESS TRAVELED"; Lonely Planet's "Roads Less Travelled" series). No Australian Class 9 mark for it was found in a quick search, and no app-store app of that name | A weak, hard-to-protect brand; possible store-name clash | Search IP Australia (Classes 9, 39 and 42) and the app stores before buying assets. Consider a distinctive store name, e.g. "Road Less Travelled: Explore Map", or a coined brand with this as the tagline. Domain availability isn't verified yet (lookup service not reachable from the build environment) | A$250–400 per class if registering |
| R11 | **Free iPhone sideloading during beta** (7-day expiry) | Friction for testers | Use TestFlight once the Apple account exists | Included in the US$99 |
| R12 | **Battery and reliability on Samsung, and on iOS for automatic mode** | Bad reviews | Real-device beta; battery tuning; honest settings guidance | |

---

## 5. Running cost estimates (monthly, AUD)

Assumptions:
- An active user stores about 10 MB of journey and explored-road data a year (before route
  compression).
- Free users back up about 40 MB of photos and premium users about 400 MB.
- 5% of users pay.
- Photos are delivered through thumbnails and caching.

These are rough, for planning only.

| Users | Backend (Supabase) | Road/map/search hosting | Email | Other | **Total / month** | Paying (5%) → net income |
|---|---|---|---|---|---|---|
| 100 | Pro A$39 | ~A$0–5 | A$0 (free tier) | — | **≈ A$45** | 5 → ≈ A$15 |
| 1,000 | Pro A$39 (fits within the included 8 GB database and 100 GB storage) | ~A$5 | A$0 | — | **≈ A$50** | 50 → ≈ A$150 |
| 10,000 | Pro + small compute + extra storage ≈ A$120 | ~A$20 | ~A$30 | search ~A$50 | **≈ A$250–350** | 500 → ≈ A$1,500 |
| 50,000 | Pro + medium compute + ~5 TB photos ≈ A$450–700 | ~A$40 | ~A$50 | search ~A$150, RevenueCat 1% ≈ A$75 | **≈ A$800–1,100** | 2,500 → ≈ A$7,500 |

Fixed costs:
- Apple Developer Program US$99/year (≈ A$155/year).
- Google Play US$25 once (≈ A$40).
- A domain ≈ A$20–30/year.
- GitHub: A$0 while the build minutes fit. iPhone builds are the expensive part on a private
  repository, so run them only on `main` or by hand.

**The break-even point is about 15–20 paying subscribers** at the Supabase Pro level.

Most expensive operations to watch:
- full-resolution photo storage and egress (solved by thumbnails and CDN delivery);
- raw GPS points kept forever (simplify and compress after processing);
- server-side geographic calculations (do matching on the phone, as now);
- public API overuse (R1, R2).

---

## 6. What Kara needs to do (summary; details in `docs/LAUNCH_CHECKLIST.md`)

1. Create the Google Play developer account (US$25). Personal or organisation account; start
   identity verification early.
2. Create the Apple Developer Program account (US$99/year). Enrol as an individual (fastest)
   or as a company (needs a D-U-N-S number).
3. Approve Supabase Pro (≈ A$39/month) when beta testing starts.
4. Check the name with IP Australia and the app stores; register a domain.
5. Recruit 12+ beta testers for the Google closed test (14 days) and for TestFlight.
6. Review the privacy policy and terms drafts; consider a short legal review.
