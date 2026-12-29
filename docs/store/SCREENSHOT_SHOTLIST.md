# Store screenshot shot list

> **First release (use this):** the pictures come from the store version with made-up trips, taken on a simulated
> Android phone and iPhone by `tools/live-test/pictures.sh` (runs when a commit message says `[pictures]`).
> `tools/store/build-pictures.js` adds the captions and sizes (Google 1080×1920, Apple 1320×2868) and makes
> Google's 1024×500 banner. The order and captions are in `tools/store/shots.json`. Owner approves the final set.
> The table below is the older test-build list, kept for ideas only.

Source: the CI emulator walkthrough (`tools/widget-host/run-preview.sh`, function `appshot`,
artifact "widget-preview" of the Android workflow). Names below are the `appshot` names, so each
store image can be regenerated from any build. Sample data only, never real journeys.

The adventure Home (build-mission item 1) is shot as `4-home` (and `4-home-2` scrolled,
`9-home-dark` in dark mode, `58-cold-start-home` after a cold start).

## Phone, 6–8 images, in order
| # | Caption (≤ 6 words, brand type over forest band) | appshot name | Shows |
|---|---|---|---|
| 1 | See where you've been. Go where you haven't. | `4-home` | Photo-led adventure Home with the personal map preview |
| 1b | Every road you drive, coloured in | `5-explore-local` | Live map with explored roads |
| 2 | Find the roads you haven't | `6-wander` | Wander: unexplored roads highlighted nearby |
| 3 | Places worth the trip | `15-discoveries-nearby` | Nearby places with credited photos |
| 4 | A day out, planned | `24-plan-results` or `24-outing` | Planner results / outing with stops and times |
| 5 | Your life, mapped | `12-life` (or `12-life-month`) | Week/month numbers and map |
| 6 | Every trip, in your journal | `12-journeys` or `14-journey-detail` | Day cards with maps, notes |
| 8 | Private by design | `41-auto-recording` or a Privacy screen shot | Automatic recording readiness / privacy controls |

Optional extras: `9-home-dark` / `9-explore-dark` (dark mode), `18-passport` (passport), `35-adventures`,
`37-memories`, widgets (`2-*-large` from the widget host).

## Rules
- No real names, places of residence, or anyone's actual journeys; sample data and test members
  ("Explorer A/B") only. Blur or avoid any address text.
- Photos in the shots must be catalogue photos with commercial-use licences (CC0, CC BY, CC BY-SA)
  and their credit visible somewhere in the app; avoid NC-licensed images.
- No status bar clutter: use the emulator's demo mode (`adb shell settings put global
  sysui_demo_allowed 1` and the demo-mode broadcasts) for a clean 12:00 clock and full battery.
- Sizes: Google 1080×2400 (portrait, 9:20 OK, ≤ 8 images); Apple 6.9" 1320×2868 (needs the iPhone
  build on a simulator; 📋 once the TestFlight job exists).
- Feature graphic (Google, 1024×500) is designed separately: no screenshot.

## To do (🤖)
1. Add demo mode to `run-preview.sh` before the store pass.
2. Export the chosen 8 at store size with captions (brand generator `tools/brand/`).
3. Owner picks the final set.
