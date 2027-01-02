# Live sharing on two real phones: the private test

**Status, 2 January 2027: built and rehearsed on a computer, and not switched on.** Nobody can share live with a real person yet.

| | |
| --- | --- |
| The app's screens, the server part, the switch-on and the switch-off | ☑️ Pass on a computer, with made-up people |
| The practice phones, with today's version | 🟡 **Android: 11 of 13 parts pass, iPhone 10 of 13** (run 126). The others (`51`, `54`; iPhone `05`, `51`, `52`) are mended and to be run again. One was a real fault: somebody standing still was told they could be seen before they could (`[live]` in a commit message). A pretend Android (a Pixel, not a Samsung) and a pretend iPhone, each with one made-up person, Sam. What it can and can't show: below |
| Two real phones | **Never tried.** A computer can't show battery, reception or a locked phone |
| The real server | Untouched. Live sharing isn't on it |
| An independent check, 2 January | Said no to the first version, then **yes** to the mended one: joined with the app, switched off, and later tried by two people once every step is passed. Six more points from it are done since |

**What only Kara can do**
1. Say yes to the two builds with sharing in them: one for the Samsung, one iPhone upload for Savannah.
2. Make a Supabase key that may write to this one project, when asked, in the secure form. Never in a chat.
3. Pick the day, with Savannah, in a public place. Both say yes that day.
4. Beforehand, each: a new password, sign out everywhere, sign in on your own phone only. At least an hour before.
5. Be at the keyboard once, to confirm who the two people are.
6. **For twelve people:** on a later day than that test, a separate yes with how many and who. All adults. Your yes of 30 December was for the two of you only.

Everything else is done by the lead: `LIVE_SWITCH_ON.md`.

**Who:** Kara (Samsung) and Savannah (iPhone), both adults, both saying yes on the day. Later, Kara and Connor.
No children in this test.

**Where:** a public place, such as a beach car park, **at least 3 km from home and work, both of you, and not somewhere either of you often goes.**
Nearer than that the app may refuse to start, or end it. That is meant to happen.

**The rule:** whoever is driving never touches the phone. Start, stop and look only while parked, or a passenger does it.

## How it stays safe

- It is your normal app and your normal sign-in. Live sharing is a separate part of the same server, for the two people named and nobody else.
- Journeys, your account and your backup stay as they are.
- The server keeps one latest position per person, and no trail of where you've been.
  It goes when you stop, leave or run out of time. Nothing can run longer than two hours, and all of it is off by itself after three.
- Only this version of the app, only the two people named, and only the phone each of you started on. Any other phone sees nothing.
- The app asks where home is first and shows it on a map to check. Near it, or somewhere you often stop, sharing won't start, and it ends before you get there. It doesn't come back by itself. Home stays on your phone.
- The other person is never told why it ended.
- It makes home hard to find, not impossible. Share only with people you trust.

## The practice phones (`[live]`, about two to three hours, nobody needed)

The version of the app Kara and Savannah would get, on a server that exists only for the run, with the trial's own rules. Everybody and everywhere is made up.

| It shows, on both | It can't show |
| --- | --- |
| Agreeing, starting, both on one map (pictures `51-2` to `51-4`), a move and a Stop with how long each took | Two real phones with each other: Sam is played by the computer |
| A spot getting old, and gone after the real five minutes; standing still for longer than that | Battery, a locked phone in a pocket, real reception on a road |
| Stop and on again, the other person stopping, leaving, or going quiet; no reception and back | Samsung's and Apple's own habits of closing apps. The closing here is done by the computer |
| The app closed in the middle; near home; running out of time; the lead's off; a third person seeing nothing | The real server, and the real switching on |

Two things are shortened or stand in: the two hours are cut to under a minute (two and three hours are tested on the database), and **there is no pause button: Stop, then Share my location, is the pause.**
The times are in `results.txt`. Sam looks twice a second and an app every five seconds, so add up to five seconds.

## Before you go (5 minutes, at the table)

1. Both: Profile → Account & backup, and check the last backup worked.
2. Install the test version over the app. Check your journeys are all there. **If any are missing, stop.**
3. Profile → My people → Share my journey. Say where home is, and check it on the map. Then go back: don't start yet.

## Test 1: Meet Up, standing still (15 minutes)

Do the whole table, then swap phones' roles (Savannah starts, Kara joins) and do it again.

| # | Do this | It passes when | ✓ |
| --- | --- | --- | --- |
| 1 | Kara: Meet up, choose a clear public spot, send the code | Savannah can open it, and sees no location yet | |
| 2 | Both switch on sharing, standing apart | Each sees the other within 10 seconds, in the right place | |
| 3 | Try the same code on a third phone, if there is one | It is refused | |
| 4 | Kara walks 5 minutes, phone locked in her pocket | Savannah sees her move, as a walker | |
| 5 | Kara turns on aeroplane mode for 3 minutes, then off (after 5 she is meant to disappear) | Her marker fades and shows its age. It never pretends to move, and it comes back by itself | |
| 6 | Tap **Drive there** or **Walk there** | Your own maps app opens at the meeting spot. On foot it is never Waze | |
| 7 | Go back to Road Less Travelled | Still recording | |
| 8 | Kara presses **Stop sharing** | She disappears from Savannah's phone within 15 seconds | |
| 9 | Both share again and stand still for 7 minutes, phones locked | Each still sees the other, in the right place. (After 5 minutes without news a marker goes) | |
| 10 | **Share my journey** for 30 minutes, locked, and let it run out | It ends by itself on both phones | |

## Test 2: two cars (30 minutes, only if Test 1 passed)

| # | Do this | It passes when | ✓ |
| --- | --- | --- | --- |
| 1 | Parked: Kara starts a Convoy, lets Savannah in, both share | Both see two vehicles | |
| 2 | Drive an ordinary, familiar road and stop at an agreed car park | Nobody touches a phone. A passenger, if there is one, checks that the right vehicle moves and faces the right way | |
| 3 | Parked: look at both phones | Position and age are right, including after any patch with no reception | |
| 4 | Savannah leaves the convoy | She disappears. Kara's sharing carries on | |
| 5 | Kara stops, and both finish their journey | Both journeys saved whole, with the right distance | |
| 6 | Swap who starts, and drive back | The same again | |
| 7 | Optional, only if Savannah wants to: she leaves sharing on towards home, a passenger watching | It ends by itself well before home, and her phone says why. Kara's phone shows only that it ended. **Must be done before more than two people ever use it**, near a made-up “home” in a public place, so nobody shows where they live | |

**Afterwards, straight away:** both press Stop, then the lead switches it off.

**Stop the whole test if** someone still shows after Stop, the wrong person can see you, or a journey is lost.

## Where the server could live: one decision (30 December, evening)

*(Decided: A. Kept for the reasons.)* The free Supabase account already has its two active projects, so the separate empty one can't be made for $0.

| Option | Cost | Works on a drive? | Risk |
| --- | --- | --- | --- |
| **A. Add-on inside the app's own server (recommended)** | $0 | Yes | It sits beside the family's backup. Everything below is about making that safe |
| B. A server on a computer at home | $0, plus that computer left on | Only with a private network on every phone | Most to set up, most to go wrong, opens a way into a home computer |
| C. A paid third project | A monthly fee: check the price before choosing | Yes | Cleanest separation. Costs money |

**Why A:** it is what the finished app needs anyway, so the test tries the real thing. Proven on a computer with made-up people
(`supabase/livefamily/prove.sh`): adding it left every existing table, rule and row exactly as it was; it arrives switched off;
**only people named one by one can use it, so no child can, even with a link**; two hours at most; one off switch; and taking it out left the
database identical to the start.

**Kara said yes to A at 20:16 on 30 December,** after a verified backup and checks, for Kara and Savannah only.

| Gate (30 December, about 21:35, `supabase/livefamily/backup.py`) | Result |
| --- | --- |
| Live server is the one tested here | ✅ Every table, rule, function and permission matches. PostgreSQL 17 adds one housekeeping permission the app can't use |
| Complete copy, encrypted | ✅ 44 tables, 16,998 rows, 883 columns, rules and functions, from one unchanged moment. No photo files or vault secrets exist, so none are missing |
| Put back, and compared | ✅ In a throwaway database in memory: every row and rule identical. Each person sees exactly their own journeys through the app's rules; a stranger none |
| Privacy checks on that real copy | ✅ 68 live-sharing and 29 existing checks, with made-up people |
| Rehearsal on that copy | ✅ Live sharing goes in switched off with nobody allowed, changes nothing, and comes out leaving it identical |
| Live server changed? | **No. Nothing has been written to it.** The key in use can only read |

Not in the copy: Supabase's own settings (sign-up switches, email), which the test doesn't touch. The encrypted copy is in this work
session's private folder, which doesn't last, so `take` and `prove` are run again right before anything is added. The other safety net is
each phone's own data and its export.

**Order from here:** `LIVE_SWITCH_ON.md`. In the trial the server also refuses web links and never stores a trail.
`schema.sql` must not be re-run after it without checking who can call the helpers.

## What Kara has said yes to, and what is left

| Question | Answer | Cost and risk |
| --- | --- | --- |
| A free, separate test server? | **Yes, 14:10.** | $0. Supabase says a person gets two active free projects. If it asks for money, stop. Risk: two adults' latest positions sit there during the test. |
| A test version for the Samsung? | **Yes, 14:10.** | $0. We suggest it goes **over your normal app**, not beside it (why: below). Risk: a fault could affect your real app, so back up first. |
| One extra iPhone upload to private TestFlight? | **Yes, 14:10**, for testing. | No extra fee, and no new Apple registration. Risk: it needs Apple's beta review, and it becomes the newest version offered to every tester in the group it is given to. |
| ~~Make one empty Supabase project~~ | Not possible for $0: both free places are taken | See the decision above |

---

# Technical appendix

This part is about the **other** way, a separate test server, which wasn't chosen. Kept in case it is wanted again.

## Why one app and not a second one
A second connection inside the real app already keeps the two apart, and tests prove it, so a separate Android package
adds little safety. It would cost more than it saves: the widgets, the share menu and the `roadlesstravelled://` links are fixed
to one app, so with two installed a widget or link could open the wrong one; two apps would both record; and it wouldn't test the
real app. On iPhone a second app would need a new bundle ID (two with widgets, plus an app group) and a new App Store Connect
entry. Using the same app needs none of that.

## Setting up the server (the lead does this, once)
1. `bash supabase/livetest/order.sh > livetest.sql`, then run that file once in the **new, empty** project. One transaction, in this order:
   `1_guard.sql` (refuses a project with any person or table) → `20261228_live_sharing.sql` → its privacy checks with made-up people,
   rolled back → `4_switch_on.sql` (two-hour limit, clean-up every minute, on) → `5_check.sql`.
   **Never** `schema.sql`, the other migrations or `scripts/supabase-setup.mjs`: this server must have nowhere to put a journey.
2. Authentication: email provider on; new sign-ups **off**; anonymous and every other provider off; access token 3600 s.
3. Then add three users by hand, auto-confirmed: `tester-one@example.com`, `tester-two@example.com`, `tester-three@example.com`,
   each with its own long random password, given to that person privately. No email is ever sent.
4. Check that `/auth/v1/settings` says `disable_signup: true`, and that `select jobname, active from cron.job` lists `livetest-purge`.

## Making the builds
Same steps as the normal private builds, with three values set for the **whole job** (both `expo prebuild` and the bundling read them):

```
RLT_LIVE_TEST=1
EXPO_PUBLIC_LIVE_TEST_URL=https://<test project>.supabase.co
EXPO_PUBLIC_LIVE_TEST_KEY=<its publishable or anon key, never a secret key>
```

`app.config.js` stops the build if one is missing, the address is the family's server, the key is secret or belongs to another
project, or sample data is on. With none set, the app config is identical to before. Android must be signed with the key of the app
already on Kara's phone, with a higher build number, or it won't install over it. **Never uninstall to get around that: uninstalling
deletes journeys that aren't backed up.** Never offer a build made this way as the public or family download.

## What is proven, and where
| Checked on a computer | By |
| --- | --- |
| Non-empty project refused; second run refused; who sees what; used, old and made-up links; stop, leave, expiry; two-hour limit; removal | `supabase/livetest/prove.sh` (local throwaway database) |
| Only sharing calls reach the test server; no journey, account, real name or token does; no sharing call reaches the family's; switching the test off keeps every journey, the sign-in and the backup | `src/services/__tests__/liveTestServer.test.ts` |
| Wrong or half settings stop the build; normal builds unchanged | `src/__tests__/liveTestBuild.test.ts` |
| Maps links, remembered choice, missing app, walking, stop order | `src/services/__tests__/navigation.test.ts` |

**Not proven:** anything on a real phone; the minute-by-minute clean-up (the local database has no scheduler); the set-up on a real
Supabase project. If the clean-up isn't running, a position whose time is up is no longer shown, but is only deleted at the next
call from any phone. A chosen meeting place can stay up to a day after a session that simply ran out.

## Maps app links
Google: `google.com/maps/dir`. Waze: `waze.com/ul`, one place, driving only. Apple: `maps.apple.com/directions` on iOS 18.4 and later,
and the older `maps.apple.com/?daddr=` before that. Apple's page was read directly on 30 December 2026. This session's network
blocked Google's two pages, so those forms were checked only against search summaries of them:
[Apple](https://developer.apple.com/documentation/mapkit/unified-map-urls),
[Waze](https://developers.google.com/waze/deeplinks),
[Google](https://developers.google.com/maps/documentation/urls/get-started).
Google documents at most three stops in a link opened by a phone's **browser**, and nine otherwise.
Free project limit: [Supabase billing](https://supabase.com/docs/guides/platform/billing-faq) (also from a search summary).

## Afterwards
1. Both: Stop sharing, then Sign out on the Share live screen.
2. Delete the whole test project in Supabase (check its name twice). To keep it empty for another day instead, run
   `supabase/livetest/9_remove.sql`, which refuses to run on any other project.
3. The next normal build forgets the test by itself. Journeys stay.
