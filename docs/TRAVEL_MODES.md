# Travel modes: what comes after hand-entered flights

A plan only (30 December 2026), not for the current beta. The first slice, typing in a flight by hand, is being built separately;
this page covers what follows. The aim: one lifetime map that shows the flight over, the ride from the airport, the
walk through town and the drive you did yourself, each honestly labelled.

**Today:** trips are a drive (as driver or passenger) or a walk. There is no flight, bus, train or ferry type.

## The rules

1. **Each way of travelling stays separate.** Every kind has its own line style, icon and total.

| Kind | Comes from | Counts towards |
|---|---|---|
| Driving yourself | Recorded | Driving kilometres, roads explored |
| Passenger (friend, taxi, Uber) | Recorded, or typed in | Passenger kilometres, never "driven by you" |
| Bus, train, tram, ferry | Recorded and labelled by you, or typed in | Public transport only; a train never colours a road |
| Walking | Recorded | Walks, and steps if counted |
| Flight | Typed in | Flights only |

2. **A flight is a drawing, not a track.** A curved dashed line between two airports, always labelled "Illustration, not the
   route flown". "Planned" becomes "Taken" only when you say so. Its distance is "about", never added to measured kilometres.
3. **No invented position in the air.** No plane creeping along the line, no progress bar, no guessed landing time.
4. **Recording gaps stay gaps.** The app never joins the last airport fix to the first one overseas as a drive.
5. **You have the last word.** The app may suggest "Was this a train?", but never changes a trip by itself.

## Sharing with family while abroad

- Separate from travel history: adding a flight never shares where you are.
- Off by default, between consenting adults, with a set end time and a Stop button always in view.
- Shows **"Last seen"** with the time in both places and how old it is. In the air or without service, it says "No signal since…",
  not a guess. A phone can't be relied on to send from a plane.
- **Never on by default for anyone under 18**, and not offered to them until family safeguards are built and checked.

## Order

1. Public transport labels, and passenger totals kept apart. No new service or cost.
2. Trip story: flight, ride, walk and drive in order, with gaps shown.
3. Adult sharing abroad, only after the two-phone test (`LIVE_TWO_PHONE_TEST.md`) passes on real phones.
4. Real flight status, perhaps: only from an authorised source, with permission, a visible "updated at" time, and Kara's yes to any cost.

**Prove on real phones first:** aeroplane mode on and off mid-trip, landing in another time zone, no roaming, a train beside
a road, and a ride followed straight away by a walk.
