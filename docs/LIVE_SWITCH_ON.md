# Switching live sharing on: the order, and when to stop

Rehearsed from start to finish on a made-up server on a computer (`bash supabase/livefamily/rehearse.sh`).
**Never done on the real server, and the part of `pilot.py` that writes to the real server has never been run.**

**The rule:** every command prints `ok` or `PASSED`. If it prints `STOP`, stop there. Nothing later is run. After "on", a `STOP` means `off` first.

## Before any of it

| Needed | Stop if |
| --- | --- |
| Both phones have a build made with `live_pilot` ticked, and it passed on the practice phones | Either phone has another build. The server refuses it, so it can't be used by mistake |
| Kara says yes **to this day**. Both are adults, both say yes, and start, meet and finish in public places away from home | Anyone is unsure |
| A Supabase key that may write to this one project, put in the work session's key store (never in a chat or a file) | The key reaches any other project |
| The two sign-in addresses, one a line, in a private file. The copy and its key in a private folder. **None of them inside the project:** the tools refuse that | |
| Kara at the keyboard for step 6: it asks her who each person is | Nobody can answer |

## The day before, or that morning

```
cd supabase/livefamily
export RLT_REAL_SERVER=<the project's reference>
B="<private folder>/rlt.enc <private folder>/rlt.key"
```

| # | Command | What it does | Stop if |
| --- | --- | --- | --- |
| 1 | `python3 backup.py take $B` | Encrypted copy of everything | Not `PASSED` |
| 2 | `python3 backup.py prove $B` | Puts the copy back, compares it, tries live sharing on it. Without this the next step refuses | Any difference |
| 3 | `python3 pilot.py add $B` | First tries, with one empty table, that the server does all of something or none of it. Then adds live sharing, switched off, nobody on the list | It says the server changed, or the copy is over 30 minutes old: do 1 and 2 again |
| 4 | `python3 backup.py compare $B` | Is everything that was there still the same? | A table, rule or function differs: `remove` |
| 5 | `python3 pilot.py check` | The harmless test again, then every promise with made-up people, all undone | Any promise not kept: `remove` |
| 6 | `python3 pilot.py allow <file>` | Shows each person on the screen, and asks: is it them, and are they 18 or over? | The name isn't the person meant, or it doesn't say `2 of 2` |
| 7 | On the phones: both choose a **new password**, then **sign out everywhere**, then sign in once, on their own phone only | No other phone or computer stays signed in as them | |
| 8 | Wait **an hour**, then `python3 pilot.py signins` | The server itself says: one sign-in each, more than an hour old. (A pass from before can last that long) | Anything else: do 7 again |

## The test

| # | Command | What it does | Stop if |
| --- | --- | --- | --- |
| 9 | `python3 pilot.py off` | The off switch, tried before it is needed. "On" refuses without it | It doesn't say `OFF` |
| 10 | `python3 pilot.py on` | Checks the sign-ins again, then on, **for three hours** | It doesn't say `for 2 named people` |
| | **The test:** `LIVE_TWO_PHONE_TEST.md` | | Someone still shows after Stop, the wrong person can see you, or a journey is lost: step 11 at once |
| 11 | `python3 pilot.py off`, **straight after** | Ends every share. Every position, name, status and time goes | It doesn't say `OFF`: run it again, then `remove` |
| 12 | `python3 backup.py compare $B` | Same as step 4. Rows may differ: new passwords, or a phone that backed up | A table, rule or function differs |
| 13 | The day after: `python3 pilot.py tidy`, then `status` | Nothing is left: `kept` is 0 | It isn't 0: `off` |

`python3 pilot.py remove $B` takes all of it out again. Only if something is wrong, or Kara asks. It must say `taken out`.

**No answer from the server?** It may or may not have been done. Run `python3 pilot.py status` first. Never just repeat the step.

**During the test:** `status` prints counts only, and how many minutes are left. `drop <file>` takes one person off, and off every map, at once.

**If nobody presses off:** after three hours it is off by itself, for everybody, without any key. The next phone that asks, or `tidy`, clears the rest away.

## More than two people: a separate yes

**Kara's yes of 30 December covers Kara and Savannah only.** More people need a new yes from Kara, **from a later day than the test of two**.
The command takes the date of that yes. The server refuses without it, and refuses one from the day of the test itself.

1. Kara says yes, in writing, to **how many** (15 at most) and **who**. Every one is an adult who has said yes themselves. No children.
2. Every one of them has the `live_pilot` build. If it comes from Google Play, the Data safety answers must say live location first:
   the draft in `docs/store/DATA_SAFETY_DRAFT.md` is for a version without it.
3. Steps 1 and 2 again, with sharing **off**, for a fresh copy that is proved. Then:

| Command | Stop if |
| --- | --- |
| `python3 pilot.py more <how many> <the date of the yes> $B` | It doesn't say `room for` that number. It wants the fresh, proved copy, and runs every check again first |
| `python3 pilot.py allow <file of the new people>` | A name isn't the person meant, or the count is not exactly who Kara named |
| Steps 7 and 8, for everybody | |
| Steps 9 to 13 | As above |

The same limits hold for everyone: two hours each, three hours in all, no trail, no web links, nobody seen near their own home or work.

## What it does not do

- There is no timer on the server. When time is up, people are hidden at once; what is stored is deleted at the next call from any phone, at `tidy`, or at `off`.
- Home is hidden by the phone. The server never knows where anyone lives, so it can't check it.
- A hidden area makes home hard to find. It can't make it impossible for somebody who watches every trip. So: only with people you trust, and not from home.
- If a phone loses reception on its way home, its last position stays, with its age, for up to 15 minutes.
- Leaving, stopping and blocking always work, even switched off or from another phone. They can only take away.
- Who blocked or reported whom is kept after "off". Nothing else about people is, except the list of who may use it.
