# Before Kara is offered the next build

Checked 30 Dec 2026, 18:10 UTC, for the morning version, 25a8bf5. ✅ passed on code close to this, with the run named · ❌ failing · ⏳ not tried on this code.
A pass on an older commit is only marked ✅ if it says which commit; every ⏳ must be ✅ on the exact commit that is built.

| # | Must pass | State | Evidence, or what is missing |
|---|---|---|---|
| 1 | GitHub: all automated tests and type check, on the commit that is built | ✅ | 25a8bf5: tests, type check and privacy passed (52783003574) |
| 2 | GitHub: Android app and Play package build | ✅ | 25a8bf5: Samsung file 1.0.152, Play package (52783003574) and iPhone build 1.0.147 (52783003610) |
| 3 | Updating keeps everything: 1.0.119, 1.0.129 and 1.0.135, also when switched off part-way | ✅ in tests | `upgradeFromOld.test` (10 tests, databases made by those versions' own code, a trip in progress in each). On a simulated phone the update from the first version passed on 2bce1f6 (52707536262) |
| 4 | The same update on a simulated phone, on this code | ✅ | 25a8bf5: three updates, each keeping all 120 trips and 36,000 points (52783003571) |
| 5 | "Ready for your next drive" stays away once swiped; trips still record | ✅ simulated | Same app code as 25a8bf5: 28 of 28 (52796454965). It stays away once Android is told it was dismissed; the test's own finger never managed the swipe, so that part needs a real phone |
| 6 | Android walkthrough, every part | 🟡 | Same app code as 25a8bf5 (52797429633): no crash, bold map replay passed, updates kept everything. Stopped: 16-home (the full list opens halfway down; fixed for the next version), 20-recording-busy (whole recording, but an old first position added about 300 m; in every version so far, fixed for the next), 21-speed (memory 904 MB against a guessed 900). 22-directions isn't in this version |
| 7 | iPhone walkthrough, every part | ⏳ | 16-home and 19-trips failed on 2bce1f6. Causes found and fixed (c6d0357, e176520); not run again since |
| 8 | Trip videos, TV view and the saved video file on a simulated phone | ⏳ | Left out of the Samsung file (`leave_out`) |
| 9 | Store version walkthrough with the new first minute | ✅ | 25a8bf5: 18-store and 19-store-closed (52783003571) |
| 10 | Picture tour of every screen, then looked at by a person | 🟡 | 25a8bf5 (52783003574): all 206 pictures looked at, no crash, no broken screen. 80 of its taps look for old wording, so some screens weren't reached. Two small faults: "Not ready to record" just after switching automatic recording on (fixed for the next version), and a card on Journeys with unreadable words once, just after the phone went dark |
| 11 | Same signing certificate as Kara's 1.0.119, and a higher build number | ✅ | The file itself, 1.0.157 (52811229725, app code of 25a8bf5): same certificate and app id as 1.0.135 and 1.0.119, build 157, same permissions, Samsung only (arm64), trip videos and Come and get me off, bold map on, directions, store and live pilot off |

Only a real Samsung can show these, so they come after the install, not before the offer:

| Check on Kara's Samsung | State |
|---|---|
| Installing over 1.0.119 keeps their trips, pins, boards, photos and settings | ⏳ |
| A drive starts and stops by itself, and its kilometres and minutes match the car | 🟡 three drives started and stopped on 1.0.119 (29 Dec); distance and time never measured |
| The waiting notice stays away once swiped, overnight too | ⏳ |
| Finish and Save answer at once, well past 8 minutes into a drive with the app open and Wandering on | ❌ on 1.0.157; fixed in code for the next version, not proven |
| A walk records, and the screen can be off | 🟡 on 1.0.157 or earlier one started and stopped by itself, but began late; fixed for the next version, not proven |
| Next version: a walk from the front door begins within about a minute, and its steps match Samsung Health | ⏳ |
