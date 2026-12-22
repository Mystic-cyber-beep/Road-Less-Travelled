# Integrated test build: everything from the 23 December milestone (Samsung)

**Build:** Road Less Travelled **1.0.45 or later**, from the test branch's Android release
(`android-latest-claude-hopeful-carson-w8t3ch`). It installs over the top: **don't uninstall**.
Your journeys, roads, places, photos, patches and family stay. The update only *adds* to the
phone's database (walks, steps, trip photos, adventures, places a trip stopped at). Nothing is
changed or removed. The live backup server is **not** changed: the two prepared server updates
are waiting for your approval.

Do sections A–H parked, as a passenger or on foot. Section I needs real driving. Mark each step
pass or fail, and add a note when something looks or feels wrong.

## A. Purpose-coloured map and work privacy
| # | Do this | Pass if | ✓ / ✗ |
|---|---|---|---|
| A1 | **Profile › Family & backup › Trip purposes** | Colour choices for Adventure, Everyday and Work; "New trips start as" options; **Keep work roads private** is on | |
| A2 | Change Work to another colour, then **Show my roads by purpose** | The map colours your roads by purpose (Adventure beats Everyday beats Work where they overlap). Untagged roads are grey | |
| A3 | **Explore › Layers** | "Colour by trip purpose" chips; switching them off one by one hides those roads. Your total explored stays the same | |
| A4 | Tag one trip **Work**. On a daughter's phone (after a sync), look at the family map | Roads driven *only* on that work trip don't appear for her. Roads you've also driven for other reasons still do | |

## B. Walking
| # | Do this | Pass if | ✓ / ✗ |
|---|---|---|---|
| B1 | **Start adventure** | Three choices: I'm driving, Passenger, **Walking** | |
| B2 | Choose **Walking** and walk 5–10 minutes, then **Finish** | The notification said "Recording your walk". The walk is in Journeys with a green dashed line, the distance and "WALK". It coloured **no** roads and didn't change your km explored | |
| B3 | **Profile › Recording › Count steps on walks**, allow it, walk again | The walk shows a step count. With it off, it says "steps not counted" (never a guess) | |
| B4 | **Journeys** › the **Walks** filter; **Passport** | Walks are listed apart; the Passport's "On foot" section shows walks and distance; driving totals didn't change | |
| B5 | **Layers › My walks** off and on | The dashed walk lines hide and show on the map | |

## C. Trip photos, Memories and recaps
| # | Do this | Pass if | ✓ / ✗ |
|---|---|---|---|
| C1 | Open a trip › **Trip photos › Add photos** | Pick a few; they appear on the trip. Tap one to view it, hold to remove it | |
| C2 | **Journeys › Memories** | Month cards with a seasonal illustration, new road, drives, walks, your photos, places and patches | |
| C3 | Tap **Recap** on a month, or the year's recap (turn on the Wanderer test preview if asked) | Swipeable illustrated pages: new road, why you drove, the big trip, moments, patches. **Share a summary** shares numbers only | |

## D. Adventures and challenges
| # | Do this | Pass if | ✓ / ✗ |
|---|---|---|---|
| D1 | **Passport › Adventures** | Five starter adventures with checklists | |
| D2 | Start **Backyard Explorer**, then drive some streets you've never driven and save a place | Steps tick off from what you actually did after starting; at 100% a toast says it's complete and a stamp appears | |
| D3 | **Start a family challenge** | Your bar, and each family member's, from roads already shared: totals only | |
| D4 | **Make your own** (Wanderer preview) | Name it, choose steps and a time limit, start it; it appears under In progress | |

## E. Hidden Gems (test mode: nothing is published)
| # | Do this | Pass if | ✓ / ✗ |
|---|---|---|---|
| E1 | Open one of your **Been there** places › **Suggest as a Hidden Gem** | It asks once if you're 18 or over. "No" explains why you can't share | |
| E2 | Try a place near home (or a work stop) | "This spot can't be shared" | |
| E3 | Put a phone number in the description | Refused with "Leave out phone numbers…" | |
| E4 | Fill it in properly, tick the confirmations, **Send for review** | Under **Hidden Gems › Your suggestions**: "Waiting for review" | |
| E5 | **Review queue**: tick the four checks, **Approve** | It now shows in **Discoveries › Nearby** with "HIDDEN GEM · CHECKED BY A PERSON" | |
| E6 | **Report this place** on it | It disappears straight away and goes back to the queue. **Withdraw** removes it completely | |

## F. Real destination photos
| # | Do this | Pass if | ✓ / ✗ |
|---|---|---|---|
| F1 | **Discoveries › Nearby** around the Adelaide Hills (e.g. near Morialta) | Some places show a real photo with a credit like "Photo: Peripitus, CC BY-SA 4.0, via Wikimedia Commons". Places without a verified photo show an illustration marked ILLUSTRATION | |
| F2 | Tap a credit | The photo's Wikimedia Commons page opens, with the author and licence | |
| F3 | Save a place that has a photo for later | **Want to go** shows the same photo | |
| F4 | Aeroplane mode, reopen Nearby | Photos you've already seen still show; others fall back to illustrations | |

## G. The large widget
| # | Do this | Pass if | ✓ / ✗ |
|---|---|---|---|
| G1 | Look at the large widget (resize it taller if needed) | The map on top with "… explored" and the auto status; underneath **WHERE TO NEXT?** with an idea (your next adventure step, a place on your list, or a nearby place) and **Start adventure** | |
| G2 | Tap the idea | Opens Adventures or Discoveries | |
| G3 | Tap **Start adventure** on the widget, then Stop | Recording starts and stops; the widget shows the distance while recording | |

## H. Automatic recording readiness
| # | Do this | Pass if | ✓ / ✗ |
|---|---|---|---|
| H1 | **Profile › Automatic recording** | A **Readiness** card: "Ready: your next drive will be recorded" or what to fix, each item with a Fix button | |
| H2 | Pause for 1 hour | Readiness and the Explore card both say it's paused; **Resume now** clears it | |
| H3 | After any trip, look at **Recently** | Plain-English events: left, checking, not a drive (deleted), drive saved, paused, blocked | |

## I. Real-device driving checklist (needs a driver; the phone stays in its holder)
Never touch the phone while driving. Check each result afterwards.

| # | Do this | Pass if | ✓ / ✗ |
|---|---|---|---|
| I1 | Automatic recording on, phone locked in a bag or holder; drive 5+ minutes | A journey was recorded with no taps. Note how much of the start is missing | |
| I2 | Park 6+ minutes | The journey ended and saved by itself; no duplicate | |
| I3 | Drive again straight away (consecutive trip) | A second, separate journey | |
| I4 | A short trip (2–3 minutes) | Recorded, or (if not) "Recently" explains why | |
| I5 | Walk 10 minutes with automatic recording on | No drive saved; "Recently" says "Not a drive" | |
| I6 | Pause until tomorrow, then drive | Nothing recorded | |
| I7 | A trip with no reception | Saved; roads coloured once you're back online | |
| I8 | Battery after a normal day | Note the % used by Road Less Travelled (Settings › Battery) | |

**What's real, what's a preview, and what isn't built:** see "Integrated test build" in
`ROAD_LESS_TRAVELLED_HANDOVER.md`.
