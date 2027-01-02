# Saving walks, notes, trip photos and pins online: switching it on

Kara said yes to it on 2 January 2027, and is asked **once more right before anything here is done on the real server**.
Everything below was tried on a server on a computer only. **Nothing has been done on the real one.**

**The rule:** every command says `ok`, `PASSED` or what it should. Anything else: stop there.

## What it is

- **Server:** one new file, `supabase/migrations/20270102_kept_online.sql`. It adds one table, one private photo store and what guards them. It arrives **closed**: nothing goes in until it is opened. No table that is there changes, but `journeys` gets one new trigger, for deleted drives (see "Opening is for everybody at once").
- **App:** the switch `KEEP_ONLINE` (`src/config/release.ts`), off in every build. Off, nothing is asked of the server and no page says another word. On, with a server that isn't ready or is closed, it carries on as today.
- **Who can read it:** only the person it belongs to. Not family, not groups, not somebody with a link. (Whoever runs the server can, as with drives today.)
- **Older versions of the app** don't know the new table, so they can't empty a note in it. A drive deleted on one of them takes its note along, and the work roads no other drive has.
- **Don't apply** `20261223_journal_privacy.sql` for this. It put notes in the table older versions do write to. This takes its place. None of the other waiting files is needed either.

## What goes, and what doesn't

| Saved online | Only on the phone |
| --- | --- |
| Walks: kind, line, times, and the steps of that walk | Each day's total of steps, and what somebody can eat |
| Notes, what a trip was for, trip photos | Videos, and the profile photo |
| My Pins: pins, boards, days, notes, links, your own photo of a pin | The exact GPS points of any trip |
| Trips: stops, legs, stays, friends' names, photos | Settings, challenges, work hours, practice and test things |
| Roads driven only for work, where family can't see them | |

Photos go on **Wi-Fi only**, one at a time, never while a trip is recorded or on a low battery. "Photos on mobile data too" is on the backup page.
They go as they are on the phone, to the last dot, without where they were taken. One over 1.5 MB is drawn a little smaller, and the page says how many.
(The app already makes a photo 2048 dots at most when it is added, as today. The one in the phone's own gallery isn't touched.)

## How much fits on Supabase's free plan

| | Free | One keen person | Room for |
| --- | --- | --- | --- |
| Words (database) | 500 MB | 1 MB, measured: 300 drives, 150 walks, 300 pins, 260 trip entries | About 200. We stop at about 215 MB, so the drives always have room |
| Work-only roads (the same database) | | 1,500 km: 4.8 MB, measured | 1,800 km a person, apart from the rest: they never keep a walk or a note out |
| Photos (store) | 1 GB | 200 photos at 0.6 MB: 120 MB | **About 1,300 photos in all**: 6 people with 200 each, or 26 with 50 |
| Fetching (a month) | 5 GB | 120 MB, on a new phone only | About 40 new phones a month |

- The server itself stops at 200 photos a person and 800 MB for everybody, photos of saved places counted too. Past that, photos stay on the phone and the page says so. Nothing is lost and nothing is charged.
- What somebody deletes makes room again. Past a limit, what fits still goes, changes still go, and the page says what stays on the phone.
- The limits are one row in the database (`private.kept_settings`), changed without a new version of the app.
- A free project that nobody uses for 7 days is paused. Ask whether other projects share the same free 1 GB: look under Usage.
- The plan's numbers are from other people's pages (January 2027): Supabase's own couldn't be opened from here. **Look at Usage in the dashboard before step 1.** 0.6 MB a photo is the middle of what the app's own notes say (0.4 to 0.8), not measured on a phone.

## What Kara has to do or agree to

1. Say yes, **that day**.
2. Agree to **200 photos a person** for now, or say another number.
3. Agree to the new words on the privacy page, the support page and in Google's and Apple's forms (step 1). They must be true **before** anybody's real things go online (step 9).
4. Put **one key**, that may write to this one project, in the work session's key store (never in a chat or a file), and take it away afterwards. Nothing here needs the database's address or password.
5. **Wait for the test phones first** (steps 6 to 8). Nothing of Kara's goes online before all nine steps there are as they should be. Three test phones, two Android and an iPhone, that are nobody's own phone.
6. Then a second yes, and try it on their own phone, before family or testers get it.

## The order

Three parts, and **a full stop after each**: the server (1 to 5), the test phones (6 to 8), Kara (9 to 12).

Steps 1 and 2 are done from the top folder of the project. From step 3 on:

```
cd supabase/livefamily
export RLT_REAL_SERVER=<the project's reference>
B="<private folder>/first.enc <private folder>/rlt.key"   # the first copy. Keep it to the end: it is what everything is compared with
```

`kept.py` and `backup.py` name the one server they may speak to and refuse any other, do all of a step or none of it, and never print a key, an address or what anybody has. **No answer?** They say `STOP: no answer`, and that it may or may not have been done: `python3 kept.py status` first, never just the step again. (`close` is the exception: run it again until it says `CLOSED`.) On the day it runs for the first time on the real server: so far only on a computer.

**The server**

| # | What | Stop if |
| --- | --- | --- |
| 1 | Write, **don't publish yet**, the words that say these stay on the phone: `docs/legal/PRIVACY_POLICY_DRAFT.md` ("What the backup doesn't hold yet", the table, Steps), `docs/legal/SUPPORT.md`, `docs/legal/DELETE_ACCOUNT.md`, `site/rlt/`, `docs/store/DATA_SAFETY_DRAFT.md` (photos, notes, fitness: collected), `docs/store/PRIVACY_AND_LOCATION.md`, `APP_STORE_LISTING.md`, `TESTER_WELCOME.md`, `CLOSED_TEST_KIT.md` | Any page would still say walks or pins never leave the phone |
| 2 | On a computer: `bash supabase/tests/run.sh`, `bash supabase/livefamily/kept.sh` (the server's steps, and all that must stop them: about 15 minutes, as root) and `npx jest keepOnline` (README for the local database). The last ends with two phones through a long random mix; `KEEP_SEEDS=100` tries a hundred new ones | Anything fails |
| 3 | **Look first:** `python3 kept.py status` says which PostgreSQL the server has. 16 or 17 is fine. Then, at a quiet moment, nobody using the app, **a copy:** `python3 backup.py take $B`, then `python3 backup.py prove $B` | Another version: these tools haven't been tried with it, and `prove` refuses. Not `PASSED`. If it says there are photo files: see below |
| 4 | Straight after: `python3 kept.py apply $B`. It looks once more whether the server is as in the copy, adds the one file, closed, and does step 5 by itself | It says `STOP`. `python3 kept.py status` says whether it is there |
| 5 | Again, by hand: `python3 backup.py compare $B kept`. It runs this step's own file on a copy in memory, and what is on the server must be **exactly that**: rules, rights, functions, limits, row protection, closed and empty, and `kept_trip_gone` switched on. All the rest must be as it was, every row too | It says `STOP`. Each difference is listed by name, never what is in it: see below |

**Full stop.** The server is ready and closed. No phone has anything new.

**The test phones: no real person's account, things or phone**

| # | What | Stop if |
| --- | --- | --- |
| 6 | Make the test phones' own build: the "Android APK" job by hand with `app_commit` (the checked commit) and `keep_online`, and "iPhone" with `testflight` and `keep_online`. How it stays off Kara's phone: below | Its page isn't called "TEST PHONES ONLY", or anybody else is offered it |
| 7 | **First write down whose things are test things:** make the two test accounts (one for A and B, one for F), copy the User UID of each from the dashboard (Authentication, Users) into a private file, one a line, and run `python3 kept.py made <that file>` before anything is put in them. Then the nine steps of "To prove on the test phones" (below), in order. **Opening the server is in the second one** (`python3 kept.py open`, `OPEN`) | Anything isn't as it should be: `python3 kept.py close`. Mend it, and begin again at 6. **Kara's phone waits** |
| 8 | In this order. **Close:** `python3 kept.py close`, again until it says `CLOSED`, and `python3 kept.py status` a minute later: `"open": false`. **Accounts:** in the app (Delete my account), on F first, then on A, and sign out on B. The app takes that account's own photos out of both stores first. **Look:** `python3 kept.py cleared <that file>`. It only counts: what the two test accounts left, and how many photos are anybody else's. **Compare with the first copy:** `python3 backup.py compare $B kept used`. Days have passed, so rows may differ: for each table it says how many of the copy's rows are gone and how many changed. Nothing else may, nor how the photo stores are set. **Then a new copy under a new name:** see "The second copy". **Last**, take the test page off GitHub: `gh release delete android-test-phones-<branch> --cleanup-tag` | It doesn't say `CLOSED`, or `ok: nothing of the test accounts is left`, or `PASSED`. Or rows of the family's are gone or changed and nobody knows why |

**Full stop.** Show Kara what the nine steps showed. Go on only with **a second yes, for their own account**.

**Kara**

| # | What | Stop if |
| --- | --- | --- |
| 9 | Publish the words of step 1. Make the build again from **the same commit** (its number is then higher), and put it on Kara's phone, the server still closed: everything must be as before. Then take its page off again | It isn't as before: put an ordinary build on top, made after it so that its number is higher. **Never delete the app to do it** |
| 10 | Open it: `python3 kept.py open` | It doesn't say `OPEN` |
| 11 | On Kara's phone: "Back up now" on Wi-Fi. The backup page must say all of it is saved, apart from videos. Then sign in on a **second phone** and look: walks, notes, photos, pins and a trip | Anything is missing or different: `python3 kept.py close` |
| 12 | After a few days without trouble, and with a yes for it: the switch in the builds everybody gets | |

**Never empty a store.** `photos` is everybody's everyday store: by then a real photo may be in it, and no copy can bring it back. If `cleared` says a test account left something, delete in the dashboard **only the folder whose name is that account's number in your file**, in the store it names, and run `cleared` again. Any other folder stays, whoever's it is. (A command can't do it: with this key only the list would go, and the file would stay.) If somebody else has something in `kept`, leave it, and ask: only a build with the switch can have sent it.

**The second copy (step 8), and step 3 if it says there are photo files.** `take` refuses while there is any photo file, as it can't hold those.
- No photo is there: `B2="<private folder>/second.enc <private folder>/rlt.key"`, then `take $B2` and `prove $B2`.
- A real photo is there: `B2="<private folder>/second-without-photos.enc <private folder>/rlt.key"`, then `take $B2 without-photos` and `prove $B2`. It has every table, account and rule, **and not the photo files**. Its name says so, and it says how many are missing each time it is used. These steps don't touch those files, and each is on the phone that sent it as well, unless that phone is gone. If a real copy of the photo files is wanted, stop here and ask: there is none yet.
- A copy is never written over.
**If step 4 or 5 stops:** don't go on, and don't explain it away. If only rows of a table changed, somebody's phone may have backed up in between, or something may be wrong: the list can't tell which. Nothing is online yet, so take it out (`python3 kept.py remove $B`) and begin again at 3, at a quieter moment, with a new name for the copy. Anything else in the list (a rule, right, function, column, trigger, role or job): leave it as it is, closed, and have somebody look.
**If `prove` or `compare` is killed half-way** (the computer stops, the window closes), a readable copy may stay in the computer's memory. The next `prove` or `compare` deletes what an earlier run of its own left, once that run is over, and says so. To be sure: `ls -d /dev/shm/rlt-restore-*` must find nothing when none is running. If it does, run `prove` again. One it can't tell the owner of it names and leaves alone: look whether anything still uses it, then delete it. Restarting the computer clears them too.
**What the compare can't see:** the database's links to other servers, operators and casts, comments, statistics, security labels, the right to do upkeep (MAINTAIN), the other schemas Supabase keeps for itself (only that they are there, whose they are and who may use them), and everything outside the database: sign-in settings, keys, what the dashboard has. So `PASSED` means "what it looks at is the same", not "everything is".
**From step 10 on there will be photo files**, so live sharing's steps, which want a whole copy, stop. Do those first, or ask. Trip photos online then have no second copy but the phone's. (Live sharing's own `compare $B`, without `kept`, still stops at anything new that isn't live sharing's. After this step use `compare <copy> kept`, or `kept used`, with a copy that has it in it only while it is closed and nobody has anything there.)

### Keeping the build off Kara's phone until step 9

- Only the ticked box `keep_online`, in a job started by hand, puts the switch in. No push does, no build for the stores does, and it never goes to the family web page.
- **Android:** it gets a page of its own, `android-test-phones-…`, called "TEST PHONES ONLY", so it can't take the place of one Kara has the link to. Send nobody that link. The list of releases does show it, and it would go on top of the normal app, so tell Kara in words: not that one.
- **iPhone:** the build is marked for good, in itself and in the name of its run ("TEST PHONES ONLY"). Beta review and signing an earlier archive again both refuse a marked one, and one from now on that doesn't say, so Family Testers never see it. Every *internal* tester does, and a phone may update by itself, so look first in App Store Connect that only the test iPhone is one. If it isn't, don't upload it. **Start beta review only from a branch that has `tools/ios/keep-mark.mjs`:** an older branch's job doesn't ask. After step 8 end its testing there (TestFlight, the build, Expire).
- Before step 7, write down the version on Kara's phone (App info). It must not be the test build's number, then or after.
- If it gets there all the same: `python3 kept.py close` at once, then an ordinary build with a higher number on top. Don't delete the app. Nothing on the phone is lost. What already went online is private to Kara, and stays there until they say.

### Opening is for everybody at once

There is one switch on the server, not one a person. Opening it for the test accounts opens it for every account. That does no harm to anybody else, because:
- A build without the switch never asks for any of it and never sends anything to it, open or closed. That is every build anybody has (`switched off: nothing is asked of the server`, in `keepOnline.test.ts`).
- Each person can only see, add, change and delete their own, whichever build they have. So what the test accounts do stays with them.
- What can be shared is room: the test accounts' photos count towards the 800 MB for everybody, until step 8 clears them.

**One thing does act for everybody, and from step 4 on, open or not:** when anybody deletes a drive, also with an older version, the server remembers that drive's number and whether its roads are to stay theirs alone. That is so that it doesn't come back from another phone. It remembers nothing else of it, and it goes with the account. It happens in the same moment as the deletion, so if it ever failed the deletion would fail too: nothing would be lost, but that is the thing to look at if somebody can't delete a drive. `python3 kept.py remove` takes it away.

## To prove on the test phones (step 7)

All of it so far ran on a computer. These are done on real phones **before Kara's own phone or account has any of it**. **Only with test accounts and made-up trips**: never Kara's own account or anybody's real places. Two phones are signed in to the same test account (**A** and **B**), a third to another test account in the same test family (**F**). Write down what each step showed. Anything else than it should be: `python3 kept.py close`, and stop.

| # | Do | It should |
| --- | --- | --- |
| 1 | Put the test phones' build on A and B with the server still **paused** (closed). F keeps an ordinary one. Add a walk, a note, a photo and a pin. Back up | Work as before. The page says those are only on this phone |
| 2 | Open it (`python3 kept.py open`). On A, on Wi-Fi, "Back up now". Sign in on B | The page says all is saved, apart from videos. B has the walk, the note, the photo and the pin |
| 3 | A and B both have an ordinary drive, and F sees its roads. On A call it **Work**, back up, delete it, back up. On B give it another name, back up. Look on F | F doesn't see its roads, not even after opening the app again. B says "The roads of 1 trip are only for you until you say what it was for" |
| 4 | On B tap the button, and say it was an adventure. Back up. Look on F | The trip opens with the question. Afterwards the sentence is gone, and F sees the roads |
| 5 | Start a backup on A with new things in it, and switch on **flight mode** half-way. Again, and close the app half-way. Then reception back, app open | Nothing is missing or there twice, on A or on B |
| 6 | Put the **older version** on B (back up, delete the app there, put the older one on, sign in again). Write a note on a drive on A. On B rename that drive, back up; then delete another one there, back up | A keeps its note. The deleted one is gone online, and A says it is only on this phone now |
| 7 | On A: Export all my data, delete a drive, back up, and bring the file back. Once with an ordinary drive, once with one called Work | F sees the ordinary one's roads again, never the one for work. The page says all is saved |
| 8 | Pause (`python3 kept.py close`), add a note and a pin on A, back up. Open again, back up | Paused, the page says they are only on this phone, and nothing is lost. Opened, they go by themselves |
| 9 | The newest build on B again. Steps 2 and 5 with **an Android phone and an iPhone**, ten real photos taken for this, and "Photos on mobile data too" on, without Wi-Fi | All ten come to the other phone, and look the same. With it off, none goes without Wi-Fi |

## Undoing it

| How much | Do | What happens |
| --- | --- | --- |
| **Pause** | `python3 kept.py close`, again until it says `CLOSED`. `python3 kept.py status` a minute later | At once, in every app. Nothing new goes in. What is there stays, still comes to a new phone, and can still be deleted |
| **The app** | A build without the switch | As before this. What is online stays there until somebody deletes it or their account |
| **All of it** | `python3 kept.py close`. Empty the store `kept` in the dashboard (**never `photos`**), then `python3 kept.py remove $B everybody`, then delete the empty store. Without that last word it stops while anything of anybody is online | **Everybody's online copies go.** Every phone keeps its own. The server is as it was: the test compares it. Ask Kara first, and have people bring their things to a phone before |

## Known, and left so

- Like drives, things come to a phone when it is new or somebody signs in, not all the time. Two phones send both their changes, and each sees the other's with the next sign-in.
- Something deleted on one phone is gone online. Another phone that still has it keeps its own, and its backup page says it is **only on that phone now**. It goes online again only if it is changed there. (The page says the same of drives and places, with the switch off too.) A drive or place changed there goes back with its note and photos. The phone that deletes a drive tells the server whether it was for work, or not known, in the same moment. If it wasn't, a drive that goes back is family's again and nobody is asked. If it was, or an older version deleted it, its roads stay theirs alone until somebody says what it was for, **after that phone has heard of the deletion**. No phone's clock is used for it. The server remembers a deleted drive's number and that one yes or no, nothing else of it, and that goes with the account.
- While roads are held for that, the backup page says "The roads of 1 trip are only for you until you say what it was for", with a button that opens the trip, and never that all is backed up. It says so with the switch off too.
- The same goes for a drive deleted and brought back from **Export all my data**. A copy made by a phone that didn't know what a drive was for says so, and then it is asked. That is the one thing about roads that is different with the switch off.
- What a trip was for, its note and its photos are also caught up with before each backup sends a road, as they decide who sees it. A drive that came from another phone, and isn't known yet to be for work or not, keeps its roads from family until that is known. A road that is for work on one phone and not on another stays with family while one drive on it wasn't for work: the server says so, as no phone knows all the drives.
- A photo goes only once the trip or pin that shows it is online. Which photos may be cleared is said by what is online, never by one phone
- Two people's notes on one trip (the same account, two phones) are put one under the other, not chosen between.
- Before the first sign-in on a new phone the page still has the old words, because only the server can say it is ready.
- An account deleted with an **older** version: its photos can't be reached by anybody from that moment, but the files may still take up room in the store until somebody clears them.
