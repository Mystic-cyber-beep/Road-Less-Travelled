# Launch checklist

Last updated 31 December 2026.
✅ done · 🟡 prepared, not finished or approved · ⬜ to do · 👤 Kara · 🤖 Claude

**Proof for each part:** the scorecard in `ROAD_LESS_TRAVELLED_HANDOVER.md`. **Kara's steps, costs and order:**
`docs/OWNER_DECISIONS.md` (numbers below).

## 1. Works on real phones
- ⬜ 👤 Samsung: start and finish, distance, time, steps, update keeps data (step 1). iPhone: the same.
- 🟡 Automatic recording worked for three real drives; a drive right after Android closes the app is still missed.
- ⬜ 👤 Export and restore on a real phone.

## 2. Accounts
- ✅ 👤 Google Play Console (personal); ✅ Apple Developer (individual).
- ⬜ 👤 Google shows as verified (2).

## 3. Google closed test
- 🟡 🤖 Kit, messages, questions, timeline: `docs/store/CLOSED_TEST_KIT.md`.
- 🟡 🤖 Play package passes our checks, signed with a throwaway key. ⬜ 👤 Real key (3).
- ⬜ 👤 20 people (5). ⬜ Internal test, then day 0.

## 4. Store pages and forms (first release: no community, no live sharing, nothing for sale)
- 🟡 Words, within every character limit. 🟡 Pictures; two need retaking. ⬜ 👤 Yes (6).
- 🟡 Data safety, privacy label, age ratings, location forms: `docs/store/`. ⬜ 👤 Two videos (7).
- 🟡 Privacy, terms, support, delete-account pages. They can't publish until the details are in (4). ⬜ Legal review.

## 5. Fix in the app before submitting (🤖). ☑️ = done in code and tests, not yet looked at on a phone
- ☑️ Trip starts and ends: town names are asked for by the nearest kilometre or so, once per area.
- ☑️ "Collects location data… even when closed" is said before the phone asks, and stays beside the switch until automatic recording is on.
- ☑️ Starting by hand works with "while using the app".
- ☑️ Joining or starting a family group asks whether to share. Only a yes shares, and the answer is on the server first. People already in a group keep what they had.
- ☑️ Nothing for sale: the shops' version doesn't name Wanderer, and the outing picture has lost that line. ⬜ Make the pictures again.
- ☑️ Step-counting words, true with a backup or without one.
- ☑️ Deleting an account takes every photo off our server first, or stops, says so and can be tried again. Before, a failed try could leave photos behind.
- ☑️ The road server that doesn't allow commercial apps is out of the shops' version. That leaves **one** public server and no spare (14).

### Could still get us refused (rules read 31 December; Google's own pages couldn't be opened, only found by search)
- 🟡 🤖 **Google, 27 January 2027: waiting for a drive.** A location service may no longer be used for geofencing. Ours, between trips,
  compares rough places with the last stop. Being changed in `team/store-watch`; then change `docs/store/PRIVACY_AND_LOCATION.md`.
- ⬜ 👤 **Google, 27 January 2027: a form for exact location.** In Play Console › App content. Reason: colouring in the right road
  needs the exact one. From Android 17 as the target, one-off uses must use Google's location button; we target 36, so not yet.
- ⬜ 👤 **Apple 2.1: a sign-in for the reviewer.** Backup and family need one: a made-up account with made-up trips, given in App Store Connect only.
- ⬜ 👤 **Both: the privacy page must open.** The app links to it, and it isn't published yet (4). Without an email sender (16),
  "Forgot password" won't work, and a reviewer may try it.
- ⬜ 👤 Apple: the updated age questions (`docs/store/CONTENT_RATING.md`) and trader status before selling in the EU.
- ⬜ 🤖 iPhone: "background fetch" is declared and nothing in the app uses it. Take it out with the next iPhone build we can check.

## 6. Selling Wanderer (not needed for a free first release)
- 🟡 🤖 Built in test mode; plan and business case in `docs/BILLING_PLAN.md`.
- ⬜ 👤 Prices, RevenueCat, payments profile, tax questions, agreements (9 to 13).

## 7. Before everyone can download it
- ⬜ 👤 Road-data server, backups, email sender, name check, crash reports (14 to 18).
- ⬜ 👤 Final yes (19). Australia first; more countries is a store setting.
- ⬜ For two weeks after: read reviews and crash figures, fix fast.

## 8. For the release that adds community or live sharing
- Community: `docs/store/COMMUNITY_POLICY.md`. Live sharing: `docs/LIVE_TWO_PHONE_TEST.md`.
- Both change the listing, ratings, data safety, privacy policy and terms.
- ⬜ Before launch, the terms and the privacy page must cover sharing a member's postcard on our own social pages: what is shown, that it is a separate
  yes for each postcard, adults only, how to take it back, and that copies other people made can't be pulled back. The words people agree to are in
  `src/core/socialShare.ts` (change them, change their version). Server side prepared, not applied: `supabase/migrations/20261231_social_share.sql`.
