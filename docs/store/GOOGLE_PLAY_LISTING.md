# Google Play listing (for Kara's yes)

Checked against the code of the shop version (`src/config/release.ts`) on 2 January 2027: today's look. **First release
only:** no Feed, no live sharing, no trip replays, nothing for sale, so none of them is mentioned. Anything not proven on a real
phone is worded to match (never "most drives" or "always", and never that a trip is recorded from its start).

Voice: like a friend with a full tank. No "best", no "#1", no prices, nothing about speed. No other company's name.

## App name (30)
`Road Less Travelled`

Fallback if the name check fails: `Road Less Travelled: Explore`

## Short description (80)
`Find somewhere good tonight. Colour in every road you drive on your own map.`

## Full description (4,000)
<!-- full:start -->
**There's a road near you that you've never been down.**

Road Less Travelled finds you somewhere good to go, then colours in the road you took to get there. Your map starts out
plain. Every drive fills in a bit more of it.

**Somewhere to go, tonight**
- Open Discover for places near you, with photos and about how long the drive is. Near sunset, it can tell you when to
  leave to catch it.
- Beaches, waterfalls, lookouts, walks, parks, jetties and heritage spots, with scenic drives when the drive is the point.
- Take me there opens the way in the maps app you like.
- Know before you go: some closed parks and tracks are marked, with the reason and the day we last checked.

**A day out, planned around you**
- Say how long you've got, even just an hour, and what you're in the mood for.
- Get stops worth the trip, with estimated drive times, that fit the time you have.
- Op shops, markets, farm gates and cafés too, with opening hours where the map has them.

**Your map, coloured in**
- Every new road counts once. Drive it again and it adds to your kilometres, not your new roads.
- Press Wander and the roads you've never driven stand out.
- A new photo of somewhere good each week on the first page, and your map one press away.
- When a trip is over, watch the way you went light up. Then make a postcard of it, with your photo and a line of your
  own, and send it to someone. Where you started and finished is left off its map.
- Walks are kept as walks. They never count as driving.

**Pin it now, go later**
- Save places to My Pins and sort them onto boards: a weekend away, waterfalls, places to take Mum.
- Seen somewhere good on another app? Paste the link and show us where it is.
- Been there? Add your own photos and a few words.

**Everywhere you've been, kept for you**
- Each trip with its route, time and distance, and the towns along the way.
- Stamps for your firsts in the Adventure Passport, and the best of each month in Memories.
- Pick your car, your walker and your colours. There are eleven sets.

**Recording that keeps out of your way**
- Press Start before you go, and Finish when you're parked. Lock your phone and enjoy the drive.
- Or turn on automatic recording. It can notice a drive by itself, and walks too if you like. It's off until you choose
  it, and you can pause it whenever you want.
- Automatic recording can miss the first kilometre or so, and very short trips altogether. If a trip matters, press Start.
- No reception? Your trip is kept on your phone, and its roads are coloured in when you're back online.

**Yours, and private**
- No account needed. Your trips are kept on your phone. Backing up is up to you.
- Nobody can follow you. If you make a family group, only people you invite can see the roads you've explored and the
  places you share, never where you are now. You can turn that off.
- No ads. We don't sell your data.
- Save a copy of everything, or delete it all, from inside the app.

It knows some areas better than others, and it gets better as the map does. If somewhere looks wrong, you can
keep it from being suggested to you again.

Please don't use your phone while driving. Respect private property and local rules.

Map data © OpenStreetMap contributors. Place photos are credited to the people who took them.
<!-- full:end -->

## Category and tags
Travel & Local. Tags, if offered: Travel, Road trips, Maps, Outdoors, Travel journal.

## Release notes for the first closed test (500)
`Thank you for being one of the first. Record a few real drives and a walk, find somewhere near you in Discover, plan an outing, and save a place to My Pins. Then close the app, open it again, and check it's all still there. Tell me about anything odd, with the version number from Profile, Help.`

## Pictures
Icon 512×512 from `docs/brand/`; banner 1024×500 (`pictures/google-banner.png`, in the new colours, for Kara's yes);
eight phone pictures (`SCREENSHOT_SHOTLIST.md`).

## Where each claim comes from
| Claim | In the code |
|---|---|
| Photos, drive time, "leave by" for sunset | `src/services/discoverPicks.ts`, `src/components/discover/` |
| Closed places, reason, day checked | `src/services/closures.ts`: 24 places so far, all checked by a person |
| Planner from one hour | `src/app/plan.tsx`, `src/core/outings.ts` |
| New roads once; walks never count | `src/services/processing.ts`, `src/app/stats.tsx` |
| Lights up afterwards | `src/app/lit/[id].tsx`. Not short strolls, and not work trips by themselves |
| Photo of the week, map one press away | `src/components/home/Home.tsx`, `src/services/spotlight.ts` |
| Postcard, ends left off | `src/components/PostcardMaker.tsx`, `src/services/tripCard.ts`. Sent only by its owner, through the phone's own share page |
| Boards, paste a link | `src/app/pins/`, `src/app/add-link.tsx` |
| Start needs only "While using the app" | `src/services/tracking.ts`, `notAllowed` |
| No account; backup optional | `src/app/account.tsx`. What backup leaves out is in the privacy policy |

## When Wanderer goes on sale
Say which parts need it, and give the price, renewal and cancelling terms. Until then the listing must not say anything
needs paying for.

## The rules used
Limits of 30, 80 and 4,000 characters, tested in `src/__tests__/storeBuild.test.ts`. Google bars "best", "#1", rankings,
prices and "free for a limited time" in shop pictures and titles
([preview assets](https://support.google.com/googleplay/android-developer/answer/9866151),
[policy](https://support.google.com/googleplay/android-developer/answer/18977446); read through search,
31 December 2026).
