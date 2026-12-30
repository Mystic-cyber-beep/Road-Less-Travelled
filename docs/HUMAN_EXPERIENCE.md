# Human experience review

30 December 2026, commit 22ab859. **This is a review of the code and wording. Nobody was watched using the app** and
nothing here was tried on a phone. Suggestions are for the lead and Kara to decide. Paths are under `src/`.

## A. What already works
| For | What the app does | Where |
|---|---|---|
| Kara's mum, first use | Two setup steps; location can be skipped. One photo and one big Explore button. Finish asks before saving | `app/onboarding.tsx`, `components/AdventureHome.tsx`, `app/(tabs)/index.tsx` 992 |
| Kara's dad, truck and caravan | Separate Work, Everyday and Adventure totals. Work is never guessed; work-only roads stay off family maps | `core/purpose.ts`, `app/purposes.tsx` |
| Savannah, on the spur | 1 hour, 2 hours or half a day, for the whole trip. Checked places, three at a time | `app/gem-nearby.tsx` |
| Map and memories | New road counts once. Stamps are "never a ranking". Trip photos and notes are private | `app/stats.tsx` 129, 219; `app/journey/[id].tsx` |
| Quiet by default | Automatic recording starts off. Besides Android's recording notice, the only alert says recording couldn't start. No "come back" messages | `state/store.ts` 145, `services/autoTrack.ts` 452 |
| Fair selling | No countdowns or guilt. Renewal terms are by the buy button; nothing saved is locked if Wanderer ends | `app/wanderer.tsx`, `core/entitlement.ts` |

The loop (go out → recorded → map grows → next outing) exists. Its weak spots are leaving from Nearby (item 3) and the end
of a trip (item 4).

## B. Five small refinements, in order
S = wording or a few lines. M = under a day, with tests.

**1. Make family sharing match its promise (M).** `app/family.tsx`, `state/store.ts` 122, `services/cloud.ts`, `app/(tabs)/index.tsx` 729
- Now: the app says "each person chooses", but sharing starts **on** and the join screen doesn't show it. It also says family never see when you went, yet tapping a road shows each person's **first date and number of trips** on it.
- Change: every way of joining or starting a family shows a switch, off to begin: **"Share the roads I've explored with this family"** / **"They see coloured roads, never when you went or where you are now. Roads near home can show too. Change it any time in Profile."** Save the choice before the first family sync; existing members keep their setting. When a road is tapped, show dates and counts for yourself only, and just names for others. (Those dates are also downloaded to family phones, `services/sync.ts` 448; the lead should decide how to stop that.)
- Helps everyone. Can't manipulate: off is the start, and joining works either way.

**2. Take the streak out of Insights (S).** `app/insights.tsx` 15, 53, 87; `core/insights.ts` 32 and its test
- Now: "weeks adventure streak", "Keep it going this week", "No adventure yet this week". This breaks Kara's no-streak rule.
- Change: remove all three, and "adventure streaks" from the introduction. Put nothing in their place.
- Helps Dad in a work week, and anyone ill or busy. Can't manipulate: it only removes pressure.

**3. Offer to record when leaving from Nearby (S).** `app/gem-nearby.tsx` 155
- Now: Navigate opens Maps and, without automatic recording, the outing never reaches the map. Scenic routes already ask (`app/route/[id].tsx` 48).
- Change: only if nothing is recording and automatic recording is off or paused, ask **"Record this trip?"** / **"It adds this trip to your map. Your journey stays private to you."** Buttons **"Not now"** and **"Record it"**; both then open Maps.
- Helps Savannah. Can't manipulate: two equal answers, and it never starts by itself.

**4. End each trip with a plain fact (S).** `services/processing.ts` 119, `app/_layout.tsx` ToastHost, `app/journey/[id].tsx` 91
- Now: a usual drive ends with "all familiar roads this time", a small letdown. A truck run on new roads can be guessed as Adventure.
- Change: **"Drive saved: 42 km, 3.2 km new to your map."** or just **"Drive saved: 42 km."**, announced to screen readers. On the trip: **"Our guess. Tap to change it, for example to Work."**
- Helps Dad and screen-reader users. Can't manipulate: measured facts, no score or surprise reward.

**5. Say what is Wanderer before the tap (S).** `components/DiscoverChoices.tsx` 40, `app/wanderer.tsx` 50, 54
- Now: once Wanderer is on sale, "Plan an outing" would open a sales page without warning.
- Change: for people without it, the line reads **"A whole day with stops · part of Wanderer"**. On the Wanderer page: **"Free finds a place that fits your time. Wanderer plans the whole day around it."** While it isn't on sale, add **"If it goes on sale later, it's your choice. The Always free list stays free."** (Kara to confirm that promise.)
- Helps anyone deciding if it's worth paying. Can't manipulate: it's upfront and puts the free choice first.

**Is Wanderer worth it?** The free/paid split is clear on its own page. The planner looks the strongest reason to pay;
insights and custom challenges the weakest. That's a judgement, so ask testers.

### Guard check: also found
- **Stamps (Kara decides):** "Long Haul" rewards 300 km in one journey and "Night Owl" driving after 8 pm (`core/achievements.ts`); the passport can suggest either as "Next". Better never to suggest them. Earned stamps stay.
- **Mild time pressure:** challenges say "days left" and "ran out of time" (`app/adventures.tsx`). They're optional and nothing is lost, so leave them unless testers mind.
- **iPhone mistake:** setup offers "Stop Samsung pausing the app" on every phone (`app/onboarding.tsx` 153). Android only, please.
- **Privacy wording:** "Tags stay on this phone" (`components/PurposeSheet.tsx`) stops being true once backup includes tags (`services/sync.ts` 260). The privacy page mentions recording drives, not walks (`app/privacy.tsx` 37).
- **Accessibility:** colours are read out as codes ("Colour #FF5A5F"); setup's icons have no spoken name.
- **My own five:** no new alerts, screens, rewards or data collection. Item 3 adds a question; drop it if testers find it a nuisance.

## C. Trying it with 3 to 5 people
Consenting adults Kara invites: ideally her mum, dad, Savannah and one or two others. About 25 minutes, at home or
parked with the engine off. Say "We're testing the app, not you." Read out the task, stay quiet, help after two minutes.

| | Task | Watch for |
|---|---|---|
| 1 | "What is this app for? Find the map." | First words; do they see Explore? |
| 2 | "Record a two-minute walk outside, finish it, then find it." | Start and Finish found; do they trust it saved? |
| 3 | "You have an hour. Find somewhere you'd really go." | Time choice; do they believe it? |
| 4 | "Save that place, then find it again." | My Pins or Discover? |
| 5 | "Say that walk was for work, then get back to Home." | Tag noticed; lost anywhere? |
| 6 | "What's free, what does Wanderer add, and who can see your roads?" | Can they say it in their own words? |

**Five questions:** What was confusing? What didn't you trust? When would you use it, if at all? Is anything in Wanderer
worth paying for? Would you use the app again: yes, maybe or no, and why?

**What counts as good** (proposed; with so few people it's a guide, not proof)

- Task completion: all of 3, or all but one of 4 or 5, finish tasks 1 to 4 without help.
- Confidence: "How sure were you?" 1 to 5 after each task; mostly 4 or 5.
- Voluntary second outing: two weeks later ask **once**, "Did you use it for another outing without being asked?" Yes or no, never where. No reminders in between.
- Would use it again: count the answers; a clear "no" is useful. Never measure screen time or how often they open it.

**Paper only:** one sheet each, headed A, B, C: build number, large text or not, each task (alone / helped / stopped),
confidence, and their words. No names, places, routes, screenshots, recordings or analytics. They can delete the practice
walk; Kara shreds the sheets once the lessons are written up. If two people trip on the same thing, fix that first.
Recording accuracy is a separate test (`docs/PHONE_TEST.md`).
