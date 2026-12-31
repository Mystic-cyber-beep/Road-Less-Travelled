# Launch checklist

Last updated 30 December 2026.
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

## 5. Fix in the app before submitting (🤖, found 30 December while checking the forms)
- ⬜ Trip starts and ends go, exactly, to a public service to get town names. Round them or skip them.
- ⬜ Show the "collects location data… even when closed" words when automatic recording is turned on from Profile.
- ⬜ Starting by hand is refused without "all the time" location. A likely question from both stores.
- ⬜ Joining a family group starts with sharing on. Ask instead.
- ⬜ Outing picture says "Part of the Wanderer membership" while nothing is for sale.
- ⬜ iPhone's step-counting words, before steps are ever backed up.

## 6. Selling Wanderer (not needed for a free first release)
- 🟡 🤖 Built in test mode; plan and business case in `docs/BILLING_PLAN.md`.
- ⬜ 👤 Prices, RevenueCat, payments profile, tax questions, agreements (9 to 13).
- ⬜ 🤖 Remove the road server that doesn't allow commercial apps (it is only the spare now).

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

## 9. For the release that adds the work report's calendar (test builds only today)
- ✅ 🤖 A store build has no calendar permission, and on iPhone no calendar library (`plugins/withWorkCalendar.js`; seen in a real prebuild of both).
- ⬜ 👤 Tried on a real Samsung and iPhone: choose a calendar, tick, check, put the times back.
- ⬜ 👤 Yes to the calendar going to the stores. Then 🤖 take the STORE line out of the plugin and `SHOW.workCalendar`.
- ⬜ Put in the words from `docs/store/PRIVACY_AND_LOCATION.md`, "The work report's calendar": the phone's question, both store forms, the privacy policy.
- ⬜ Add `READ_CALENDAR` and `WRITE_CALENDAR` to `scripts/play-permissions.txt`. Apple's rules and Google's developer pages were read on 31 December 2026 (in `PRIVACY_AND_LOCATION.md`). Google Play's own policy pages couldn't be opened, so read those three first, and look at all of them again that week.
- ⬜ If the work report is ever paid for, it must work in full without the calendar (Apple 5.1.1).
- ⬜ Legal look: people's calendars can hold clients' names and health. Nothing of theirs is kept by us, but the person's own employer may have rules about it.
