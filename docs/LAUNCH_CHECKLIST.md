# Launch checklist

Last updated 31 December 2026, checked against the code on `team/launch-store`.
✅ done · ☑️ built, not proven on a real phone · 🟡 prepared, not finished or approved · ⬜ to do · 👤 Kara · 🤖 Claude

Kara's steps, in order: `docs/OWNER_DECISIONS.md` (A1, C3 and so on below).

## 1. The shop version is the new look (decided 31 December 2026)
☑️ Now **on** in it (`src/config/release.ts`), and looked at page by page in a browser, light and dark. ⬜ 👤 Final release still
waits for Kara's phone.

| Switch | What it is |
|---|---|
| `posterMaps` | Home as your own glowing roads, and the bold maps |
| `postcards` | A trip's own postcard, made on the phone and sent by its owner. Posting it to a Feed isn't there |
| `today` | A day, week, month or year as one picture, in place of the older "My life mapped" |
| My Pins | The new My Pins (`src/config/feedLook.ts`) |

Any of the first three can be left out of a build by name: `EXPO_PUBLIC_LEAVE_OUT="postcards"`.
**Still off:** the Feed, live sharing, Come and get me, planning and replaying trips, trip videos, the work report and in-app
directions. No answer on any form changed.

## 2. Works on real phones
- ⬜ 👤 Samsung: finish and save, distance, time, steps, an update that keeps everything (A5). iPhone: the same (B).
- 🟡 Automatic recording worked for three real drives. Real reports of late starts, and of a walk recorded as a drive;
  ☑️ fixes built, simulated phones only.
- ⬜ How late automatic recording notices a trip in the shop version. No phone has measured it, so we promise nothing: it can
  miss the first kilometre or so, and very short trips altogether.
- ⬜ 👤 Export and restore on a real phone.

## 3. Google closed test
- ✅ 👤 Play Console account (personal). ⬜ 👤 Shows as verified, trader question answered (A2).
- 🟡 🤖 Kit, messages, questions, days: `docs/store/CLOSED_TEST_KIT.md`. ⬜ 👤 People (A1).
- 🟡 🤖 Play package passes our checks (Android 16 target, 16 KB pages, permission list), signed with a throwaway key.
  ⬜ 👤 Real key (A3).
- ⬜ Internal test on one phone, then day 0.

## 4. Shop pages and forms (no Feed, no live sharing, nothing for sale)
- 🟡 Words, within every limit (tested). ⬜ New pictures: `docs/store/SCREENSHOT_SHOTLIST.md`. ⬜ 👤 Yes (A6).
- 🟡 Data safety, privacy label, age ratings, location and health forms: `docs/store/`. ⬜ 👤 Two videos (A7).
- 🟡 Policy pages. ⬜ 👤 Details (A4). ⬜ Short legal review, if Kara wants one.
- ⬜ 🤖 **After `team/store-watch` is joined:** run `node scripts/build-legal.mjs`, because the policy, terms and support words are
  newer than the pages in `site/rlt/`. That only builds them; publishing needs Kara's yes. The app's own words about "between
  trips" in `auto-recording.tsx`, `privacy.tsx` and `tracking-help.tsx` must then say that nothing runs between trips in the
  shop version. The forms and listing already do, so none of them is sent before that.
- ⬜ The exact wording of the Play forms is still to be checked in Play Console.
- ⬜ 🤖 **The policy pages only publish from `main`** (`android.yml`), which also puts out a new family download. Either Kara says yes
  to that merge, or the four pages are published by themselves.

## 5. In the app
- ✅ Town names are asked for with a point rounded to about 1 km, never the exact start or end (automated test).
- ✅ Google's "collects location data… even when the app is closed" words come straight before the phone's own question.
- ✅ A trip started by hand needs only "While using the app". Automatic recording needs "all the time".
- ✅ "Part of the Wanderer membership" is off the outing picture.
- 🟡 🤖 **Joining a family group starts with sharing on.** Being mended on `team/launch-app`: it asks each time somebody starts
  or joins a group, naming roads and places both. When that is joined, change the policy, `PRIVACY_AND_LOCATION.md` and this line.
- ⬜ 🤖 **"Steps stay on your phone"** (iPhone's permission words and the switch) stops being true once the server update
  for walks is applied. Change the words first.
- ☑️ A Want to go place restored from the backup came back as *been there*. Mended, without a server change: tested with a pretend server, not yet on a phone.
- ⬜ 🤖 1 km squares are finer than Google's line between "precise" and "approximate" (3 square km), so the form says
  precise location is shared. Rounding to about 2 km would let that become No.

- ☑️ Walks, notes, trip photos and pins the backup doesn't hold are named before anybody signs up, in Privacy, and counted
  under Account and backup. **Change those words when the server update is applied** (`src/core/backupWords.ts`).
- ☑️ Trips backed up before that update are sent once more afterwards, with their notes and purposes. Without this they would
  have stayed behind.
- ☑️ Every page of the shop version looked at in a browser, light and dark, with trips; and light, brand new. Mended: the older
  "My life mapped" and My Pins, a passport full of noughts, a "2027 recap" with nothing in it, two plain empty pages.

## 6. Dates set by others
| Date | What |
|---|---|
| From 27 January 2027 | Google wants a declaration from every app that uses exact location. Answer ready in `PRIVACY_AND_LOCATION.md` |
| 1 February 2027 | Google's trader question must be answered; updates can be blocked after that |
| 1 February 2027 | Google blocks updates that aren't ready for 16 KB pages. Ours pass |
| April 2027 | Apple wants uploads made with Xcode 27 (from our earlier notes; not on Apple's list on 31 December) |

Google's dates were read through search, as its help site is blocked here. Play Console has the last word.

## 7. Selling Wanderer (not part of the first release)
- 🟡 🤖 Built in test mode: `docs/BILLING_PLAN.md`. ⬜ 👤 C1 to C6.
- ⬜ 🤖 Remove the roads server that doesn't allow commercial apps (it is only the spare now).

## 8. Before everyone can download it
- ⬜ 👤 Section D. ⬜ 👤 Final yes for each shop. Australia first; more countries is a setting.
- ⬜ For two weeks after: read reviews, fix fast.

## 9. For a later release that adds the Feed or live sharing
- Feed: `docs/store/COMMUNITY_POLICY.md`. Live sharing: `docs/LIVE_TWO_PHONE_TEST.md`.
- Both change the listing, ratings, data safety, privacy policy and terms. Apple rates an app with a social feed 13+.
- ⬜ The terms and the privacy page must cover sharing a member's postcard on our own social pages: what is shown, that it
  is a separate yes for each postcard, adults only, how to take it back, and that copies other people made can't be
  pulled back. The words people agree to are in `src/core/socialShare.ts` (change them, change their version). Server
  side prepared, not applied: `supabase/migrations/20261231_social_share.sql`.

### "Come and get me": decide before real people use it
It works with made-up people only, for adults. Needed first: a yes to the server change in
`supabase/migrations/20261230_come_and_get_me.sql`, and a test with two phones (at night, beside tall buildings, under
cover, and with poor signal). It is not an emergency service, and should never be sold as one.

**Under-18s.** Decide first:
- who can say yes for them, how that is checked, and how it is taken back
- that only people a parent or guardian has approved can be asked, or see them; never an invitation link
- whether a parent or guardian is told when it is used and when it ends
- the youngest age, and the rules in each country (privacy law, and both shops' rules for children)

**Clients of a business.** Decide first:
- consent in a form the person understands, with help to decide if they need it, and an easy no
- only the worker on that booking, only for that pick-up, never a manager watching all the time
- who checks the workers, and who answers when something goes wrong
- what record is kept, for how long, and who may see it
- what happens when nobody comes: a phone number that a person answers, not only the app
- advice from a lawyer and the insurer, in each country

## 10. For the release that adds the work report's calendar (test builds only today)
- ✅ 🤖 A store build has no calendar permission, and on iPhone no calendar library (`plugins/withWorkCalendar.js`; seen in a real prebuild of both).
- ⬜ 👤 Tried on a real Samsung and iPhone: choose a calendar, tick, check, put the times back.
- ⬜ 👤 Yes to the calendar going to the stores. Then 🤖 take the STORE line out of the plugin and `SHOW.workCalendar`.
- ⬜ Put in the words from `docs/store/PRIVACY_AND_LOCATION.md`, "The work report's calendar": the phone's question, both store forms, the privacy policy.
- ⬜ Add `READ_CALENDAR` and `WRITE_CALENDAR` to `scripts/play-permissions.txt`. Apple's rules and Google's developer pages were read on 31 December 2026 (in `PRIVACY_AND_LOCATION.md`). Google Play's own policy pages couldn't be opened, so read those three first, and look at all of them again that week.
- ⬜ If the work report is ever paid for, it must work in full without the calendar (Apple 5.1.1).
- ⬜ Legal look: people's calendars can hold clients' names and health. Nothing of theirs is kept by us, but the person's own employer may have rules about it.
