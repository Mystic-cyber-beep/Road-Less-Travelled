# Whole-app walk

Every page in `src/app` that opens without a particular trip, place or invitation, walked in a browser build of the joined
branch as three made-up people: someone brand new who rarely goes out; a support worker with four free hours in a suburb
they don't know; and someone with 200 trips. For each page: *does this make me want to go?*

A browser is not a phone. Maps, notifications, recording and phone settings can't be judged here.

The list is in the order a person would notice. **Fixed** means fixed on `team/biz2`. **Note** means the page has an owner.

## 1. What everyone notices

| # | What | Where | State |
|---|---|---|---|
| 1 | Two apps in one. The main pages had a band of colour and huge lettering; about 30 pages behind them had a small grey title on cream | every page you go into | **Fixed**: one shared top (`components/PageBar.tsx`) with a 48-point way back |
| 2 | Tapping "plan" met a grey locked card with a gold hexagon, the same on four pages | planner, recap, insights, new adventure | **Fixed**: your own little person on the road, big words, one button. Free things still named as free |
| 3 | Dead ends: a line of small text or a blank page | outing, search, recap, insights, family, Memories | **Fixed**: each says one warm thing and has a way on |
| 4 | Pages said their name two or three times | scenic drives, planner, life, insights, another area | **Fixed** |
| 5 | A scenic drive with no photo was a dark green box repeating its name | scenic drives | **Fixed**: your vehicle on an open road. A screen reader still hears that there is no photo |
| 6 | Blank beige squares beside trips with no drawn route | Memories | **Fixed**: a car or a walking figure in the trip's colour |

## 2. What someone notices when they use a page

| # | What | Where | State |
|---|---|---|---|
| 7 | Search opened empty | search | **Fixed**: up to three checked places close by, then "how long you've got" and "a street you've never been down" |
| 8 | Read like an office tool: "built 2026-12-26", "Map only · not reviewed · site checked" | catalogue | **Fixed**: "Every place we know", plain dates; where the places come from is folded, not removed |
| 9 | Opened with test notes before saying what it is for | Hidden Gems | **Fixed** |
| 10 | Walls of explanation around two switches | automatic recording, reliable recording | **Fixed**: explanations fold. No switch, button or setting moved or was folded |
| 11 | "Download the area on the Explore map", with no way to the map and a dead button | offline maps | **Fixed**: "Open my map"; the name and download button appear once there is an area to save |
| 12 | The planner had 13 interests, 3 switches and 3 effort levels before its button | planner | **Fixed**: how long, four pictures, one button; everything else is behind More, which says in one line what is set there. Closed places are never offered |
| 13 | A dense paragraph of opening hours in map shorthand ("Mo-Fr 07:15-18:30, PH…") | another area, catalogue | **Open**: needs a small reader for opening hours |
| 14 | The route sketch on a scenic drive is dashes on beige, with "Start" over the line | scenic drives | **Open** |

## 3. Several ways to do the same thing

- *How long have you got* is the front door. *Another area, or a 4WD* (was "Find somewhere nearby") is now named after the
  only link that leads to it. It stays because it alone looks around another part of the map, counts 4WD places and
  brings back skipped ones. Later it could become two switches on *How long*.
- *Scenic drives*, *Every place we know* and the planner each answer "where to?" too. They are fine as second steps, not as
  equal choices beside *How long*.
- *Reliable recording* and *Automatic recording* sound alike. Both were left where people know them.

## 4. Words that clash

- "Explore map", "live map", "my map": use **my map**. Fixed on offline maps; still in Discover's empty page and in one
  stamp's hint (`core/passport.ts`), which also says "Start adventure".
- "Discover" is the tab. "Discoveries" is still used for the same page in places. Fixed on Hidden Gems.
- "Your passport" and "Adventure Passport" sit one above the other on the same page.
- "Adventure" means a trip purpose, a challenge and a plan. **Trip** for going somewhere and **challenge** for a goal would
  be clearer.

## 5. Notes for owners

**Home, Journeys, Discover, My Pins, Profile (look)**
- Journeys: the red number and red icons on teal are hard to read.
- Discover: "Explore map" in the no-location page; the Hidden Gems note opens with test wording; "catalogue" on the themed
  days ("Browse … places in the catalogue") now leads to "Every place we know".
- My Pins: `pins/plan` opened without a board is blank; `EmptyState` would do. `pins/index` shows small buttons under the new top.
- A place with no photo is still a dark green card on boards. The small size was left alone.

**Trip pages**: `trip/leg` now has its title from the start.

**Live sharing (people)**: `live/new` and `live/[id]` now carry their own name at the top, said once.

**Everyone**: a page only needs a `title` in `app/_layout.tsx`. Don't call `useThemeStatusBar` on a page with the shared
top: the band is dark, so the clock must stay light. `Fold` (in `ui.tsx`) is for explanations only, never for a switch.
