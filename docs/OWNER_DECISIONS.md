# Owner decisions: the exact list

Everything that needs Kara (identity, payment, a live change or a policy call). Nothing here has
been bought, opened, published or applied. Each line says what to decide, what it needs first,
the cost, and what happens next. Details are in the linked docs.

Last updated: 25 December 2026.

## Start these first (they have waiting times)

| # | Decide / do | Needs first | Cost | Then |
|---|---|---|---|---|
| 1 | **Google Play developer account**: personal or organisation. Sign up at https://play.google.com/console with the Google account that will own the app long-term. Identity verification (photo ID, phone) | Choice of account type. Organisation needs an ABN and a D-U-N-S number (free, 1–4 weeks) | US$25 once | 🤖 creates the app record (`app.roadlesstravelled`) and an internal test track |
| 2 | **Closed test, 12 testers for 14 days** (personal accounts created after Nov 2023 must run this before applying for production: https://support.google.com/googleplay/android-developer/answer/14151465). Pick at least 12 people (aim for 15–20 in case some drop out) with Android phones and their Google account emails; they must stay opted in for 14 continuous days | #1, and #4 (a properly signed build) | Free | 🤖 sets up the closed track and tester list, writes the tester instructions; the 14-day clock starts when 12 are opted in |
| 3 | **Apple Developer Program**: individual or organisation, at https://developer.apple.com/programs/enroll/ | Apple ID with two-factor; organisation needs D-U-N-S | US$99 a year | 🤖 adds the signed TestFlight job (`docs/IOS_TEST_PATH.md`) |

## Before the closed beta

| # | Decide / do | Needs first | Cost | Then |
|---|---|---|---|---|
| 4 | **Production signing key** (Android). Approve creating it; keep two offline copies; choose "use our own key" in Play App Signing so testers move from the GitHub APK to Play without reinstalling (`docs/RELEASE_SIGNING.md`) | Testers export their data first (Profile › Privacy & your data) | Free | 🤖 adds the GitHub secrets with you, proves key rotation on the emulator, then ships one rotated build |
| 5 | **Apply the prepared server migrations** to the live Supabase project: `20261223_journal_privacy.sql` (journal fields, work-road privacy), `20261224_hidden_gems.sql`, `20261225_community_posts.sql`, plus the community comments and region additions from the regional-feed work (once they're in `supabase/migrations/`). All additive and re-runnable | Read the summaries at the top of each file. Optional: a free second Supabase project as staging first (needs your OK to create it) | Free on the current plan | 🤖 runs them in order, runs the row-level-security tests against the live schema, and turns off the on-phone test community |
| 6 | **Private storage bucket for post photos** (Supabase Storage, private, read only through short-lived signed links) | #5 | Free tier | 🤖 creates it with the policies in the migration |
| 7 | **Moderators and response times**: who reviews posts and reports, and the promise (proposed: new posts and serious reports within 24 h, others within 72 h, appeals within 7 days) (`docs/store/COMMUNITY_POLICY.md`) | — | Time | 🤖 adds them as moderators, puts the times in the terms |
| 8 | **Age wording for hidden gems**: the prepared `20261224_hidden_gems.sql` asks submitters to confirm they're 18 or over, but you chose no 18+ gate for the app. Keep the 18+ confirmation for gem submissions only, or remove it from the migration before applying | — | — | 🤖 edits the migration accordingly before #5 |
| 9 | **Supabase Pro** for daily backups and no pausing during the beta | — | about US$25 (A$39) a month | Optional but recommended once real testers depend on it |

## Before the public listing

| # | Decide / do | Needs first | Cost | Then |
|---|---|---|---|---|
| 10 | **Privacy policy and terms**: review the drafts (`docs/legal/`), decide on a short legal review, and **where to host** them (the existing GitHub Pages site is fine to start). Google also needs an **account-deletion web page** | Final server region wording | Free (legal review optional) | 🤖 publishes the pages after your approval and puts the URLs in both listings |
| 11 | **Name and domain check**: search IP Australia (https://search.ipaustralia.gov.au) for "Road Less Travelled" in classes 9, 39 and 42, and check the store names are free; choose a domain | — | Domain about A$20–30 a year; trade mark optional (about A$250–400 a class) | 🤖 updates the listing name if needed (fallbacks in `docs/store/GOOGLE_PLAY_LISTING.md`) |
| 12 | **Support email** shown on both listings (a dedicated address) | Domain (#11) is nicest, any address works | Free | 🤖 adds it to the listings and the app's Help |
| 13 | **Store copy and screenshots**: approve or edit `docs/store/*` | Next build's screenshots | Free | 🤖 exports the final images and fills in both consoles |
| 14 | **Data safety / privacy label answers** (`docs/store/DATA_SAFETY_DRAFT.md`): confirm, especially how the map services count | #10 | Free | 🤖 enters them |
| 15 | **Billing provider**: RevenueCat (recommended) or native; final prices and trial; who gets complimentary access; when to start sandbox testing (`docs/BILLING_PLAN.md`). Live payments stay off until a separate yes | #1 with a payments profile, #3 with the Paid Apps agreement | RevenueCat free to US$2.5k monthly revenue; stores take 15% | 🤖 sandbox build with test accounts only |
| 16 | **Crash reporting** before the beta (Sentry free tier, location stripped)? Changes the privacy answers | — | Free tier | 🤖 adds it if yes |
| 17 | **Production launch**: Australia first, then worldwide; when to request production access (after #2's 14 days) | #2 complete, recording proven on real phones (`docs/RECORDING_TEST_MATRIX.md`) | — | 🤖 prepares the production release for your final tap |

## Not needed from you right now
- Recording fixes, export/restore, upgrade safety, store drafts and the billing plan are done in
  code and docs and tested on the emulator/jest level. Physical-phone checks are listed in
  `docs/RECORDING_TEST_MATRIX.md` › "Still needed on a real phone".
