# Shop pictures: the new look

Made-up trips on real roads, in the version the shops get, taken on simulated phones by `tools/live-test/pictures.sh`
and framed by `tools/store/build-pictures.js` in the app's new colours. Order and captions: `tools/store/shots.json`.
**The first three do most of the work,** as many people never swipe further.

| # | Caption | What must be in it | File |
|---|---|---|---|
| 1 | Go where you haven't been | Home. With `posterMaps` on: glowing roads under the painted sky. Off: the photo of the week | `P1-home` |
| 2 | Your way there, lit up | A trip part-way through lighting up. Three are taken: pick the prettiest and name it in `shots.json` | `P14-lit-1` to `3` |
| 3 | Every road you drive, coloured in | The map, with plenty of coloured roads and town names | `P8-map` |
| 4 | Somewhere good, not far away | Discover's photo postcards, with a photo we've checked | `P5-discover` |
| 5 | A day out, planned for you | One outing, open, with its stops | `P12-outing` |
| 6 | Every trip, kept for you | Journeys: "You've been places." | `P2-journeys` |
| 7 | Pin it now, go there later | My Pins, full of photos | `P13-pins-later` |
| 8 | Find the roads you've missed | Wander, amber roads near home | `P9-wander` |

Also taken, as spares: a trip's page, My life mapped, scenic drives, passport.

## Order of work
1. 🤖 Settle `posterMaps` and `postcards` first (`docs/LAUNCH_CHECKLIST.md`, section 1). Otherwise 1, 3 and 8 show the
   plain map and have to be taken again.
2. 🤖 The lead pushes a commit with `[pictures]` in its message. That takes both phones' pictures and nothing else.
3. 🤖 Look at every picture by eye (below), then frame them:
   `node tools/store/build-pictures.js android <folder>` and `… iphone <folder>`.
4. 👤 Kara says yes to the eight, on each phone, and to the banner (`node tools/store/build-pictures.js banner`).

## Look for
- No spinner, no "Loading", no empty map, no half-loaded photo. Clock at 9:41, full battery.
- No "(sample)", "test" or "made-up" (the run fails if it finds them), and no real home, name or trip.
- Every photo is one with a licence that allows commercial use, credited in the app.
- The caption is true of the picture under it. No prices, ratings, awards, "best" or "free".
- iPhone pictures from an iPhone, Android from Android: Apple turns down the other's status bar.

## What was fixed in the run, 31 December (not yet run)
- Yesterday's trip now lights up by itself over Home, which would have spoilt the first picture. It is closed first.
- Discover's picture is now its postcards at the top, waiting for "Finding somewhere good" to finish.
- My Pins and the light-up are new. The sample boards lose "(sample)" and anything from the made-up Feed.
- "Part of the Wanderer membership" is gone: nothing is for sale.
- A test checks that every picture named in `shots.json` is one the run takes, and the words and ids it presses exist.

## Sizes
| | Size | How many | Rule |
|---|---|---|---|
| Google phone | 1080×1920 | 8 (2 to 8 allowed) | Each side 320 to 3,840, long side at most 2.3 times the short. [Google](https://support.google.com/googleplay/android-developer/answer/9866151), through search |
| Google banner | 1024×500 | 1 | No transparency |
| iPhone, large | 1320×2868 | 8 (up to 10) | Smaller iPhones use the same ones, scaled. No transparency. [Apple](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/) |

Checked 31 December 2026.
