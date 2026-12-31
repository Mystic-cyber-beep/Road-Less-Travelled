# Launch checklist

Last updated 31 December 2026, checked against the code at 98d7544.
✅ done · ☑️ built, not proven on a real phone · 🟡 prepared, not finished or approved · ⬜ to do · 👤 Kara · 🤖 Claude

Kara's steps, in order: `docs/OWNER_DECISIONS.md` (A1, C3 and so on below).

## 1. Decide first: which new look the shops get (🤖 lead, then 👤)
The shop version already has the new colours, Journeys, Discover, My Pins, the planner and trips that light up. These
parts are **still switched off in it** (`src/config/release.ts`):

| Switch | What people would miss | Advice |
|---|---|---|
| `posterMaps` | Home as your own glowing roads, and the bold map. The shop version opens on the photo of the week, over the plain map | ⬜ Turn on once the practice phones pass it, **before** taking the pictures |
| `postcards` | The postcard after a trip | ⬜ Same |
| `today` | A day or a week as one picture (it has "Your week" instead) | Can wait |
| `trips`, `films` | Planning a trip, replaying it, saving a video | Can wait |
| Feed, live sharing, Come and get me, work report, in-app directions | — | Stay off. Each changes the forms |

The listing is true either way. If the first two go on, the Home and map pictures get better and no form changes.

## 2. Works on real phones
- ⬜ 👤 Samsung: finish and save, distance, time, steps, an update that keeps everything (A5). iPhone: the same (B).
- 🟡 Automatic recording worked for three real drives. Real reports of late starts, and of a walk recorded as a drive;
  ☑️ fixes built, simulated phones only.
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
- ⬜ 🤖 **They only publish from `main`** (`android.yml`), which also puts out a new family download. Either Kara says yes
  to that merge, or the four pages are published by themselves.

## 5. In the app
- ✅ Town names are asked for with a point rounded to about 1 km, never the exact start or end (automated test).
- ✅ Google's "collects location data… even when the app is closed" words come straight before the phone's own question.
- ✅ A trip started by hand needs only "While using the app". Automatic recording needs "all the time".
- ✅ "Part of the Wanderer membership" is off the outing picture.
- ⬜ 🤖 **Joining a family group starts with sharing on,** and a new place starts shared with family. Better to ask.
  The forms and policy say how it is today.
- ⬜ 🤖 **"Steps stay on your phone"** (iPhone's permission words and the switch) stops being true once the server update
  for walks is applied. Change the words first.
- ☑️ A Want to go place restored from the backup came back as *been there*. Mended, without a server change: tested with a pretend server, not yet on a phone.
- ⬜ 🤖 1 km squares are finer than Google's line between "precise" and "approximate" (3 square km), so the form says
  precise location is shared. Rounding to about 2 km would let that become No.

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
