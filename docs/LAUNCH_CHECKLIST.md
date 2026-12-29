# Launch checklist

> ✅ done · ⬜ to do · 👤 Kara must do it · 🤖 Claude can do it alone · 🟡 prepared, not finished or approved.
> **Where things stand:** the scorecard at the top of `ROAD_LESS_TRAVELLED_HANDOVER.md`.
> **Everything Kara needs to do, with costs:** `docs/OWNER_DECISIONS.md`.

## A. Developer accounts
- ✅ 👤 Google Play Console, personal account (28 Dec). ⬜ 👤 check it shows as verified.
- ✅ 👤 Apple Developer Program, individual. ✅ upload key in GitHub secrets, app created, builds reach TestFlight.
- ⬜ 👤 Google payments profile; Apple Paid Apps agreement (needs ABN and GST registration).
- ⬜ 👤 Name check (IP Australia classes 9, 39, 42) and a domain.

## B. Before beta (🤖 unless marked)
- 🟡 🤖 Production Android signing key, plus Play App Signing enrolment (👤 approves). Plan
  written (`docs/RELEASE_SIGNING.md`): own key, key rotation so testers update without an
  uninstall (to prove on the emulator first), export/restore as the fallback, Play App Signing
  with our own key. Key not created.
- ✅ 🤖 Backup you can restore without the cloud: Profile › Privacy & your data › **Restore from
  an export file** (additive, never deletes; jest-tested; Android and iPhone).
- ✅ 🤖 Database upgrades from the oldest shipped schema keep every row; each upgrade step is
  atomic and safe to re-run (fixed 25 Dec; `src/data/__tests__/upgrade.test.ts`).
- ✅ 🤖 iOS signing and TestFlight upload.
- ⬜ 👤🤖 Turn email confirmation back on and set up custom SMTP (Resend or Brevo free tier,
  needs your domain).
- ⬜ 🤖 Road tiles and search moved off public OSM servers (see ROADMAP R1/R2).
- ⬜ 👤 Supabase Pro (about A$39 a month) for backups and no pausing, at the start of the beta.
- ⬜ 🤖 Crash reporting (Sentry free tier, with location data stripped).
- 🟡 🤖 Privacy, terms, support and account-deletion pages written (`docs/legal/`, `site/rlt/`); they can't be
  published until `docs/legal/owner.json` is filled in → 👤 details and approval.
- ⬜ 🤖 Age gate and younger-user defaults.
- ⬜ 👤 Make the source repository private (after the family site has its own public
  repository).

- ☑️ 🤖 Recording after Android closes the app: movement-sensing wake-up (activity transitions)
  built 26 Dec; emulator regression with a simulated transition; 👤 a real Samsung drive is the
  final proof. Play declaration text in `docs/store/PRIVACY_AND_LOCATION.md`.
- ☑️ 🤖 Backup restore now brings back My Pins (boards, pins, days, source links, covers); before
  26 Dec it silently left them out. 5 round-trip tests.

## C. Subscriptions (test mode only until approved)
- ☑️ 🤖 Paywall, prices, trial, buy, decline, restore, manage, cancel, expiry, one shared check for every Wanderer
  feature: built against a practice store (`docs/BILLING_PLAN.md`).
- ⬜ 👤 RevenueCat account, payments profile, price. ⬜ 🤖 then products and store test purchases.

## D. Store listings (🤖 drafts, 👤 approves)
Drafts for all of this section are in `docs/store/` (25 Dec).
- 🟡 App name (30 chars), subtitle or short description (30 / 80 chars), full description,
  keywords: drafted (`GOOGLE_PLAY_LISTING.md`, `APP_STORE_LISTING.md`).
- 🟡 Screenshots: phone 6.9" / 6.5" iPhone and Android phone (5–8 each), captioned, in the
  brand style. Optional feature graphic (1024×500) and promo video. Shot list by walkthrough
  name (`SCREENSHOT_SHOTLIST.md`); images not exported yet.
- 🟡 Privacy "nutrition" labels (Apple) and Data Safety form (Google): draft answers
  (`DATA_SAFETY_DRAFT.md`) → 👤 confirm.
- 🟡 Background location declaration (Google) with a demo video; Apple "Always" location
  purpose strings: declaration text drafted (`PRIVACY_AND_LOCATION.md`); purpose strings are in
  `app.json`; 👤 demo video on a real phone.
- 🟡 Content rating questionnaires; target audience (not designed for children under 13):
  draft answers (`CONTENT_RATING.md`).
- ⬜ Support URL, privacy policy URL, marketing URL.

## E. Testing
- ⬜ 👤 Recruit 12+ testers (friends and family) for the Google closed test (14 days) and
  TestFlight.
- 🟡 🤖 Test plan: recording (locked, offline, Samsung battery settings), automatic mode,
  widgets, restore on a new phone, invites, subscriptions in sandbox, deletion and export.
  Recording, upgrade and export/restore: `docs/RECORDING_TEST_MATRIX.md` (jest, emulator and
  real-phone results kept apart; real-phone list at the end). Sandbox subscriptions:
  `docs/BILLING_PLAN.md`. Widgets and invites: still to write.

## F. Launch (👤 approves each)
- ⬜ Australia first; the worldwide rollout is a store setting.
- ⬜ Monitor crashes, costs and reviews for 2 weeks; fast follow-up releases.

> **Not in the first release** (`src/config/release.ts`). Kept for the release that adds it.

## G. Community feed and catalogue: what the stores require (added 24 December 2026)
Apple (App Review Guideline 1.2, user-generated content) and Google Play (User Generated Content
policy) both require the items below before an app with member posts is approved.
- ✅ 🤖 Report a post (in the app, one tap from the post) and block an author: built and tested
  (on the phone and in the prepared server rules).
- ✅ 🤖 Moderation before anything is shown to others (pending → approved), and authors can
  withdraw at any time: built and tested in the test community.
- ✅ 🤖 No contact details, links or exact times in posts; only verified public places can be
  tagged; photos are re-encoded without location.
- 🟡 🤖 Terms of use for posts (what's allowed, removal, consequences) shown and accepted before
  the first post: guidelines, removals and consequences drafted in
  `docs/store/COMMUNITY_POLICY.md`; still to copy into docs/legal/TERMS_DRAFT.md and show before
  the first post → 👤 review.
- ⬜ 👤 Age rating: Kara chose no 18+ gate (adventure app, moderated posts). Both stores' content
  questionnaires must still declare user-generated content and photo sharing, which usually means
  a teen-or-older rating; children's (Kids / Designed for Families) categories are out of scope.
- ⬜ 👤 A published way to contact the developer about content (support email on the listing).
- ⬜ 👤 Who moderates, and how fast (stores expect timely action on reports): decide the
  moderators and a response time (e.g. within 24 hours). Proposed times in
  `docs/store/COMMUNITY_POLICY.md`.
- ⬜ 👤 Approve applying `supabase/migrations/20261224_hidden_gems.sql` and
  `20261225_community_posts.sql` to the live project, plus a private storage bucket for post
  photos. Until then the feed runs as an on-phone test community. A free second Supabase
  project could serve as staging first (creating it needs 👤 approval).
- ✅ 🤖 Map data attribution (OpenStreetMap ODbL) and photo credits (Commons licences) shown in
  the app; the catalogue records each photo's licence and author.
- 🟡 🤖 Store listing copy and screenshots for the feed, themed days and catalogue (after the
  next build's screenshots are approved): copy drafted in `docs/store/`; images to follow.
