# Before Kara is offered the next build

Checked 30 Dec 2026, 12:46 UTC, for team/rec2 (main line up to f2ce950 joined). ✅ passed on code close to this, with the run named · ❌ failing · ⏳ not tried on this code.
A pass on an older commit is only marked ✅ if it says which commit; every ⏳ must be ✅ on the exact commit that is built.

| # | Must pass | State | Evidence, or what is missing |
|---|---|---|---|
| 1 | GitHub: all automated tests and type check, on the commit that is built | ⏳ | ✅ on c3a9b8e (52751734821). Failed on 55edade (52748874225): place names waited on the phone's clock; fixed in c3a9b8e. The commits since have not been run there |
| 2 | GitHub: Android app and Play package build | ⏳ | ✅ on b577a94 (52744374681). Not on the new Home, Feed, videos or first minute |
| 3 | Updating keeps everything: 1.0.119, 1.0.129 and 1.0.135, also when switched off part-way | ✅ in tests | `upgradeFromOld.test` (10 tests, databases made by those versions' own code, a trip in progress in each). On a simulated phone the update from the first version passed on 2bce1f6 (52707536262) |
| 4 | The same update on a simulated phone, on this code | ⏳ | Part of the full Android walkthrough (17-update) |
| 5 | "Ready for your next drive" stays away once swiped; trips still record | ⏳ | Running now on c3a9b8e (52751734821, notice-check). It has never finished before |
| 6 | Android walkthrough, every part | ⏳ | Last full run 2bce1f6 (52707536262): all but 19-trips, which passed alone on 6fbf7dd (52725887242). The walkthroughs now press by id; none has run on a phone that way |
| 7 | iPhone walkthrough, every part | ⏳ | 16-home and 19-trips failed on 2bce1f6. Causes found and fixed (c6d0357, e176520); not run again since |
| 8 | Trip videos, TV view and the saved video file on a simulated phone | ⏳ | New steps in 19-trips; not in the runs above |
| 9 | Store version walkthrough with the new first minute | ⏳ | Passed before the first minute was rebuilt (a0d0685, 52700053722) |
| 10 | Picture tour of every screen, then looked at by a person | ⏳ | 52744374681 still going after 48 minutes, on b577a94 (before the new Home). Needs a run on the built commit |
| 11 | Same signing certificate as Kara's 1.0.119, and a higher build number | ⏳ | Check on the built file. 1.0.135 had it |

Only a real Samsung can show these, so they come after the install, not before the offer:

| Check on Kara's Samsung | State |
|---|---|
| Installing over 1.0.119 keeps her trips, pins, boards, photos and settings | ⏳ |
| A drive starts and stops by itself, and its kilometres and minutes match the car | 🟡 three drives started and stopped on 1.0.119 (29 Dec); distance and time never measured |
| The waiting notice stays away once swiped, overnight too | ⏳ |
| A walk records, and the screen can be off | ⏳ |
