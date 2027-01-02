# Launch checklist

Last updated 2 January 2027, checked against the code on `team/twelve`.
✅ done · ☑️ built, not proven on a real phone · 🟡 prepared, not finished or approved · ⬜ to do · 👤 Kara · 🤖 Claude

## Only Kara can do these, in this order
To get 12 people started on Google's test. Times are your own time, not waiting. All of it is free.

| | What | Your time | Is anything about you shown? |
|---|---|---|---|
| **1** | **Ask about 20 people you trust who have Android phones.** Copy message 1 from `store/CLOSED_TEST_KIT.md`, one person at a time. Today is fine | 30 min | Testers will see your **legal name** and the app's email on its page in the Play Store. Ask only people you're happy to have see that |
| **2** | **Make an email address just for the app,** and tell us that and the name to show as its maker | 10 min | Both are public. Not your own email, and no phone number |
| **3** | **Say yes or no to three things:** making the app's permanent key (you keep two copies, offline), putting the privacy pages online, and the words and pictures for the shop | 20 min | No |
| **4** | **Open Play Console and look, without changing anything.** Is anything still waiting to be checked, and what does your public developer page show? | 10 min | **If it shows your address or phone, stop there and tell us.** Press nothing to fix it |
| **5** | **One drive and one walk** with the version we send you, on a trip you're making anyway | 10 min | No |
| **6** | **Copy our answers into Play Console, then press send.** We'll give you each page in order. Country: Australia only | 90 min; stop and start as you like | Leave **phone** and **website** empty under contact details. They aren't needed |
| **7** | **Send the joining link** when Google says yes | 20 min, then 2 min a day | No |

The 14 days start when the **twelfth** person has joined. 1 to 4 can be done now, in any order. Before 5 and 6, ours must be done (section 3).

**Leave these alone, so your address stays private:**
- **If Google asks whether you're a "trader", or make money:** press nothing. Send us the exact words first. Google's date for it is
  **1 February 2027**, and updates may be held back after that, so send the words when you first see them.
- **Don't open a payments profile** and don't set a price. Nothing in this test is for sale.
- **Don't change your account to a company.**

More about each: `docs/OWNER_DECISIONS.md`.

## 1. The shop version is the new look (decided 31 December 2026)
☑️ Now **on** in it (`src/config/release.ts`), and looked at page by page in a browser, light and dark. ⬜ 👤 Final release still
waits for Kara's phone.

| Switch | What it is |
|---|---|
| `posterMaps` | The bold maps, lit after dark, and the playback that follows the car |
| `postcards` | A trip's own postcard, made on the phone and sent by its owner. Posting it to a Feed isn't there |
| `today` | A day, week, month or year as one picture, in place of the older "My life mapped" |
| My Pins | The new My Pins (`src/config/feedLook.ts`) |

Any of the first three can be left out of a build by name: `EXPO_PUBLIC_LEAVE_OUT="postcards"`.
**Still off:** the Feed, live sharing, Come and get me, planning and replaying trips, trip videos, passing on a drive, the work report and its
calendar, and in-app directions. No answer on any form changed.

## 2. Works on real phones
- ⬜ 👤 Samsung: finish and save, distance, time, steps, an update that keeps everything. iPhone: the same.
- 🟡 Automatic recording worked for real drives in the founder's version, which keeps a quiet watch. **The shop version wakes differently**
  (nothing of it runs between trips) and no real phone has done that yet; the practice phone has, in part (run 118).
- ⬜ 👤 One drive that shows that leaving the stopping place alone wakes the shop version: `docs/PHONE_TEST.md`. The practice phone can't show it.
- ☑️ That part's tests pass, and its own Android code passes on a pretend phone (`tools/native-test/run.sh`). It hasn't been built with
  Android's own tools since it was joined with today's app.
- ⬜ 🤖 **Run again: `[android store]`** in a commit message. It builds the store version, walks through it (`flows/store/18-store.yaml`), then checks that
  drives begin by themselves and nothing of the app runs in between (`tools/live-test/store-auto.sh`, run 118: all passed but the zone alone; its check is now in two parts, docs/PROGRESS.md).
- ⬜ How late automatic recording notices a trip in the shop version. No phone has measured it, so we promise nothing: it can
  miss the first kilometre or so, and very short trips altogether.
- ⬜ 👤 Export and restore on a real phone.

## 3. Google closed test
- ✅ 👤 Play Console account (personal). ⬜ 👤 Nothing in it still waiting to be checked (4 above).
- 🟡 🤖 Kit, messages, questions, days: `docs/store/CLOSED_TEST_KIT.md`. ⬜ 👤 People (1).
- 🟡 🤖 A Play package passed our checks before today's join (Android 16 target, 16 KB pages, permission list), signed with a throwaway key.
  ⬜ 🤖 Build it again from this branch and read what `scripts/check-play.sh` says. The step counter from Google is new in it: no new permission is
  expected, and the script stops if there is one.
- ⬜ 👤 Yes to the real key (3). ⬜ 🤖 Then make it with Kara there, both copies saved.
- ⬜ Internal test on one phone **without** an older copy of the app, then the closed test.

## 4. Shop pages and forms (no Feed, no live sharing, nothing for sale)
- 🟡 Words, within every limit (tested). ⬜ New pictures: `docs/store/SCREENSHOT_SHOTLIST.md`. ⬜ 👤 Yes (A6).
- 🟡 Data safety, privacy label, age ratings, location and health forms: `docs/store/`. All read against today's code on 2 January.
- ⬜ 🤖 The two short videos Google wants, filmed on the practice phone with made-up trips, so Kara's home and roads are never in them
  (`PRIVACY_AND_LOCATION.md`). If Google turns down a practice phone, Kara films them away from home, on a phone with no trips in it.
- 🟡 Policy pages: built from today's words. ⬜ 👤 Email and name (2), yes to publish (3). ⬜ Short legal review, if Kara wants one.
- ⬜ The exact wording of the Play forms is still to be checked in Play Console.
- ⬜ 🤖 **The policy pages only publish from `main`** (`android.yml`), which also puts out a new family download. Either Kara says yes
  to that merge, or the four pages are published by themselves.

## 5. In the app
Looked at again in today's code on 2 January. Each has a test. People who already use the app keep every setting they have.
- ✅ Town names are asked for with a point rounded to about 1 km, never the exact start or end (`networkPrivacy.test`).
- ✅ Google's "collects location data… even when the app is closed" words come straight before the phone's own question, and stand beside the
  switch in Profile for a phone that isn't asked again (`permissionsAndPlaces.test`, `launchApp.test`).
- ✅ A trip started by hand needs only "While using the app". Automatic recording needs "all the time" (`permissionsAndPlaces.test`).
- ☑️ Starting or joining a family group **asks** whether to share. Only a yes shares, and the answer is on our server before they join. People
  already in a group keep what they had (`launchApp.test`, `latestChoice.test`).
- ✅ Nothing for sale and no membership named, in the app or on the outing picture (`launchApp.test`).
- ✅ What is said about steps is true now and after the server update (`launchApp.test`).
- ☑️ Every page that explains it says the same about what runs between trips: in the shop version on Android, nothing (`between.test`).
- ☑️ Deleting an account takes every photo off our server first, or stops and says so. It can then be tried again (`deleteAccount.test`).
- ☑️ The road server that doesn't allow commercial apps is out of the shop version. That leaves one public server and no spare. When it is busy,
  the app waits as asked and lights the trip later by itself (`roadsResting.test`).
- ☑️ A Want to go place restored from the backup no longer comes back as *been there* (`journalSync.test`).
- ☑️ Walks, notes, trip photos and pins the backup doesn't hold are named before anybody signs up, in Privacy, and counted under Account and
  backup. **Change those words when the server update is applied** (`src/core/backupWords.ts`).
- Can wait: 1 km squares are finer than Google's line between "precise" and "approximate" (3 square km), so the form says precise location is
  shared. Rounding to about 2 km would let that become No.

## 6. Dates set by others
| Date | What | Us |
|---|---|---|
| 31 August 2026 | New apps and updates must target Android 16 (API 36). No exception for closed tests | ✅ 36 |
| 27 January 2027 | A service that shows a notice may no longer be used to wait for somebody to leave a place | ☑️ The shop version doesn't |
| 27 January 2027 | Apps that target Android 17 must use Google's location button for one-off exact positions, or say why not | We target 16, so not yet. Answer ready in `PRIVACY_AND_LOCATION.md` in case Play Console asks |
| 1 February 2027 | Google's trader question must have an answer, or updates may be held back | 👤 Exact words to us first |
| 1 February 2027 | Updates must be ready for 16 KB pages | ✅ |
| 15 February 2027 | Apps with more than 10 MB of Java and Kotlin code must have at least a quarter of it shrunk. Not doing it may mean fewer people see the app, and may hold up publishing | ⬜ 🤖 Shrinking is **off** in ours. `check-play.sh` now measures it. If it is over, turning it on needs care and a practice-phone run, because parts of the app find each other by name |
| April 2027 | Apple wants uploads made with Xcode 27 (from our earlier notes; not on Apple's list on 31 December) | |

Read directly on 2 January 2027: [Google's policy dates](https://developer.android.com/distribute/play-policies) and
[target API page](https://developer.android.com/google/play/requirements/target-sdk). Google's help site (support.google.com) can't be opened from
here, so the 12-person rule, the forms and the trader date were read through search. Play Console has the last word.

## 7. Selling Wanderer (not part of the first release)
- 🟡 🤖 Built in test mode: `docs/BILLING_PLAN.md`. ⬜ 👤 C1 to C6.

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
