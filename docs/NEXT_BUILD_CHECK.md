# Before Kara is offered the next build: the fixes-first Samsung version

Written 31 Dec 2026 for the work branch (`claude/hopeful-carson-w8t3ch`), from 3811048. The bolder new look is on `team/newlook` and stays out.
✅ passed, with the run named · 🟡 partly · ❌ failing · ⏳ not tried on this code. A pass on an older commit says which.
**Frozen for the build: 742c3ef** (later commits on the branch are checks and notes only).
**Every "must pass" row has to be ✅ on the exact commit that is built.** The commit is frozen first; anything joined after that means running the affected rows again.

What it is for: Finish and Save that answer, walks from the front door, the widget, the replay, and colours that stay put.
**It isn't only fixes.** Everything joined since 1.0.157 (25a8bf5) comes with it, such as the My Pins wall of prints, the new day plans, directions that give up after a minute, and drives that begin nearer their start. Rows 6 and 7 are for those.
Leave out, as in 1.0.157, what isn't proven: `leave_out` "films come", directions switch off, store and live pilot off.

## Must pass before the offer

| # | Must pass | State | What it proves, and what it doesn't |
|---|---|---|---|
| 1 | All automated tests, type check and privacy, on the frozen commit | ✅ on 7d6163c with the database: 2,496 passed, 0 failed, 12 skipped; type check clean. 742c3ef changes only the practice week, with its own tests passed | The logic. Nothing about how a phone feels |
| 2 | **An update over 1.0.157 keeps the drive being recorded or saved** (`upgradeFromOld.test`) | ✅ in tests | Phone storage made by 1.0.157's own code, in three states: mid-drive; parked with a Finish that never answered; just after Save. All positions kept in each, also when the phone is switched off at any write along the way. Also from 1.0.119, 1.0.129 and 1.0.135. It doesn't run Android's own installer |
| 3 | The same on a simulated phone: `13-update`, in the full walkthrough | ✅ 52922468534 on 742c3ef: 120 trips, 36,000 positions, 6,000 roads, 6 discoveries and the drive being recorded all kept, with the old and the new signing key | A real install over old storage with 120 trips and, new, a drive being recorded. The storage is the first version's, not 1.0.157's |
| 4 | **Finish and Save**: `25-finish-busy` (`[android only] [finish]`) | ✅ twice, 52918904495 on aaf1bfd (app code of 7d6163c), Android: seven drives, day, dark, no reception, slow roads, one huge road answer, opened again, opened and finished. Finish 209 to 585 ms, Save 486 to 1,256 ms, longest pause 645 ms, opening again at most 2.4 s. iPhone half ended before Finish (the check looked too early, and a sheet stayed over a page a link opened: fixed in the new look), so Finish on an iPhone is not proven | A phone filled with a made-up busy week. Seven drives with Wandering on; Finish must answer within 1 s and Save within 2 s: by day, dark, with slow roads, no reception, one huge road answer, and twice as in Kara's report: many places near, a long drive still waiting for its roads, another app in front for minutes, opened again, then Finish a minute later and at once. About an hour. A simulated phone isn't as slow as a real one |
| 5 | **Walks from the front door, and trips by themselves**: the notice check (`notices`) | ✅ 52919756038 on 82c9382 (app code of 7d6163c), 0 failed: drives noticed after 10, 10 and 11 s, a walk after 15 s, each ended by itself and was saved once. With no sensor it can take 69 s (52907190570) | The step counter code builds and runs; a pretend walk began 14 s after setting off and ended once; steps about the house start nothing; drives still start; a swiped notice stays away. The steps are pretend, so not the Samsung's own delay |
| 6 | Android walkthrough, every part (`[android only]`) | 🟡 52922468534 on 742c3ef: no crash, 24 parts passed. Three did not: `19-trips` (the check pressed behind the status bar; passed twice in 52918904495); `25-finish-busy` stopped at one pause of 1,440 ms 19 s after opening, before that drive began, with a deliberately huge road answer (Finish 215 to 439 ms and Save 426 to 738 ms in the five drives it did); run again alone (52918904495, second attempt) all seven drives passed: Finish 232 to 668 ms, Save 318 to 1,124 ms, longest pause 759 ms; `21-speed`: memory 961 MB (limit 900) and Feed 350 ms (limit 300), about as before. Offered with these known | No crash; every main page works; `20-recording-busy` keeps a whole drive while the app is used; `21-speed` for memory. Read every FAIL and say whether the app or the test was wrong |
| 7 | Picture tour, all pictures looked at by a person | 🟡 52922468461 on 742c3ef: 202 pictures looked at one by one, no crash, nothing cut off, clock readable, the same with the phone light and dark. 80 taps used old wording, so those pages are only seen elsewhere or not at all. Known: Home still has writing over the photo of the week with dark edges (gone in the new look); Mount Lofty says both "last checked" and "not verified" | **Colours**: the same look with the phone light and dark, photos not darkened, the clock readable on every page, and "Always light, Always dark or Follow my phone". Also My Pins, day plans, no cut-off words. About 80 of its taps used old wording on 25a8bf5: mend those first, or say which pages weren't seen |
| 8 | **Replay**: `19-trips` (runs with row 4) | ✅ on Android, 52918904495 (`19-trips` passed); the iPhone half did not get that far | Plays to the end at 50x, controls stay after a touch, a stop takes a photo and carries on. It can't say whether a long drive feels right |
| 9 | **Widget** during a trip (`widgetDuringTrip.test`) and the widget picture check | ✅ in tests, and ✅ pictures 52927264604 on d9a96a6: Recording in every size, 0.1 then 1.1 miles with the app left, its own Stop saved the drive. Known: on the wide one "Recording · this drive" runs under Stop | Distance about once a minute, Recording or Paused, and Stop, with the app left or closed; no maps drawn during a trip. No test presses Stop on a real home screen in this version |
| 10 | The finished file: certificate, app id, build number above 157, permissions, what is left out | ✅ 1.0.169, run 52949802918: same certificate, app id and 20 permissions as 1.0.157, arm64, version 169, films and "come and get me" left out. sha256 2b740129…977d58 | It installs over 1.0.157. Compare with 1.0.157 (52811229725) line by line; physical activity permission is worded for steps |
| 11 | The public privacy page that explains step readings is up | Not needed for Kara's own phone; before anybody else is offered it | It must be up before, or with, this version |

## Order that wastes the least time

1. Join the huge road answer fix; freeze the commit. 2. Rows 1, 4 and 8 (one short run) and row 5, side by side. 3. Rows 3 and 6. 4. Row 7. 5. Build the file, then row 10. A fix after the freeze repeats row 1 and the rows it touches.

## Updating with a drive open: what to tell Kara

- Save the drive first if Save answers. If it doesn't, **install over the top anyway: the drive is kept. Never uninstall, and never clear the app's storage: that would delete it.**
- Open the app straight after installing. Recording stops while it installs and until it is opened, so that stretch is missing if they are moving.
- Opened within half an hour of the last position: the drive is still open, and Finish and Save work. Later than that, it is already saved, ending where its last positions are. A drive somebody paused stays paused until they finish it.
- A drive parked for five minutes or more saves itself, on 1.0.157 too, so it may already be in Journeys.

## Only Kara's phone can show these (after the install, one at a time)

| Check on Kara's Samsung | State |
|---|---|
| The update keeps their trips, pins, boards, photos and settings, and the drive that was open | ✅ trips, 1.0.157 (Kara, 31 Dec); the rest ⏳ |
| **Finish and Save answer at once**, more than 10 minutes into a drive, app open, Wandering on, dark map. Parked when pressing | ❌ on 1.0.157 |
| If it is ever slow again: Profile, Help, "A trip didn’t record", then Problem report. It now says how long the app was held up during the drive, and by what | ⏳ |
| **A walk from the front door**, phone in the hand, app closed: begins within about a minute; steps close to Samsung Health's | ❌ on 1.0.157 (began about halfway) |
| A day about the house makes no walks; battery is no worse than usual | ⏳ |
| A drive starts and stops by itself; kilometres and minutes match the car | 🟡 three started and stopped on 1.0.119; never measured |
| **Widget**: on the home screen during a drive the kilometres move and Stop works; after saving it says Start | ⏳ |
| **Replay**: a long drive at the starting speed and at 50x; add a photo at a long stop | ⏳ 30x was too slow |
| **Colours**: phone in dark mode, the app still looks like itself. They had the pink Golden Hour colours: the new look is offered once and can be turned down | ❌ on 1.0.157 |
| The waiting notice stays away once swiped, overnight too | ⏳ |

## After that: the new look (Kara said yes on 31 Dec, after the Samsung fix)

Joined into this branch at team/newlook 766ccf9 (2,770 tests passed, 0 failed, on de3e7bc; then one widget label). The Samsung fix is still built from 742c3ef.
| Must pass | State | What it proves |
|---|---|---|
| `[new look]` on both practice phones: trips, Finish and Save, the unlit road, lamps, the replay and its video | ⏳ | The new pages and recording together, and Finish on an iPhone |
| The whole Android walkthrough, picture tour and widget pictures on it | ⏳ | Nothing else broke |
| Start from the widget with the app fully closed | ⏳ no test covers it | The page it opens may not be ready to clear the press |
| A saved pin is there after closing the app, and opens the same place | ⏳ being written | Kara's old trouble with pins |
| Replay | ⏳ | **Replay, new look**: “Watch it again” starts by itself (with less movement asked for, it waits for Play). At 50x small places beside the road are still named and the rest are not; lamps come on behind the car. In dark mode the panel under the map is dark |
| **Work report** (test builds only): make a day and a month report, share it, and open the real PDF from the share sheet, on both practice phones | ⏳ | The PDF opens in another app, every page is there, and nothing marked private is in it |
