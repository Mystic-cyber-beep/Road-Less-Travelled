# Switching live sharing on: the order, and when to stop

Rehearsed from start to finish on a made-up server on a computer (`bash supabase/livefamily/rehearse.sh`).
**Never done on the real server, and the part of `pilot.py` that writes to the real server has never been run.**

**The rule:** every command prints `ok` or `PASSED`. If it prints `STOP`, stop there. Nothing later is run. After "on", a `STOP` means `off` first.

## Before any of it

| Needed | Stop if |
| --- | --- |
| Both phones have a build made with `live_pilot` ticked, and it passed on the practice phones | Either phone has an older build: that one doesn't ask where home is |
| Kara says yes **to this day**. Both are adults, both say yes, and meet in a public place | Anyone is unsure |
| A Supabase key that may write to this one project, put in the work session's key store (never in a chat or a file) | The key reaches any other project |
| The two sign-in addresses, one a line, in a private file **outside** the project | The file is inside the project |

## On the day

```
cd supabase/livefamily
export RLT_REAL_SERVER=<the project's reference>
B="<private folder>/rlt.enc <private folder>/rlt.key"
```

| # | Command | What it does | Stop if |
| --- | --- | --- | --- |
| 1 | `python3 backup.py take $B` | Encrypted copy of everything | Not `PASSED` |
| 2 | `python3 backup.py prove $B` | Puts the copy back, compares it, tries live sharing on it | Any difference |
| 3 | `python3 pilot.py add $B` | Adds it, switched off, nobody on the list | It says the server changed, or the copy is over 30 minutes old: do 1 and 2 again |
| 4 | `python3 backup.py compare $B` | Is everything that was there still the same? | A table, rule or function differs: step 10 |
| 5 | `python3 pilot.py check` | Every promise, with made-up people, then undone | Any promise not kept: step 10 |
| 6 | `python3 pilot.py allow <file>` | Names the two | It doesn't say `2 of 2` |
| 7 | `python3 pilot.py on` | On | It doesn't say `for 2 named people` |
| | **The test:** `LIVE_TWO_PHONE_TEST.md` | | Someone still shows after Stop, the wrong person can see you, or a journey is lost: step 8 at once |
| 8 | `python3 pilot.py off` | Ends every share and deletes every position | It doesn't say `OFF`: run it again, then step 10 |
| 9 | `python3 backup.py compare $B` | Same as step 4. Rows may differ if a phone backed up meanwhile | A table, rule or function differs |
| 10 | `python3 pilot.py remove $B` | Takes all of it out again. Only if something is wrong, or Kara asks | It doesn't say `taken out` |

**No answer from the server?** It may or may not have been done. Run `python3 pilot.py status` first. Never just repeat the step.

**During the test:** `python3 pilot.py status` prints counts only. `python3 pilot.py tidy` deletes positions whose time is up.
`python3 pilot.py drop <file>` takes one person off, and off every map, at once.

## More than two people: a separate yes

**Kara's yes of 30 December covers Kara and Savannah only.** More people need a new yes from Kara, on its own day, after the two-phone test has passed.
The command takes the date of that yes, and the server refuses without it.

1. Kara says yes, in writing, to **how many** (15 at most) and **who**. Every one is an adult who has said yes themselves. No children.
2. Every one of them has the `live_pilot` build. If it comes from Google Play, the Data safety answers must say live location first:
   the draft in `docs/store/DATA_SAFETY_DRAFT.md` is for a version without it.
3. Steps 1 and 2 again, for a fresh copy. Then, with sharing **off**:

| Command | Stop if |
| --- | --- |
| `python3 pilot.py more <how many> <the date of the yes>` | It doesn't say `room for` that number |
| `python3 pilot.py check` | Any promise not kept |
| `python3 pilot.py allow <file of the new people>` | The count is not exactly who Kara named |
| `python3 pilot.py on`, and afterwards `off` | As above |

The same limits hold for everyone: two hours, no trail, no web links, nobody seen within 500 m of their own home or work.

## What it does not do

- There is no timer on the server. When someone's time is up they are hidden at once, and their last position is deleted at the next call
  from any phone, at `tidy`, or at `off`. So `off` is always run when the test ends.
- Home is hidden by the phone, not the server: the server never knows where anyone lives.
- If a phone loses reception just outside the 500 m, its last position stays, with its age, until they stop or time runs out.
