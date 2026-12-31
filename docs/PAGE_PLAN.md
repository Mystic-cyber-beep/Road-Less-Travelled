# The page plan (31 December 2026)

> **Kara's own notes on each page (`KARA_PAGE_NOTES.md`, 1 January 2027) replace this plan wherever they differ.**

**Status: Kara said yes on 1 January 2027, to the plan and the order.** One job per page. Teams build to this and to nothing else: no new page, door or
feature unless it is added here first. "On your phone" means Android 1.0.157 or the 1.0.169 update, not proof on every phone.
A page is finished when it passes Kara's four questions: does this make me want to do this, does it make me want to go there, how does it make me feel, does it excite me.

Labels: On your phone · Practice only · Built, not on your phone · Half done · Not built.

## One layout for every page

Kara: "it needs to be laid out so much better. It's really messy." These rules win over any older design.

1. **One thing to look at first.** One big picture, map or board at the top. Nothing competes with it.
2. **One yellow button at most** (the theme's main button colour, never written into a page). Everything else is quieter. If two things want to be yellow, one is on the wrong page.
3. **Same bones everywhere:** the same side margins, one title size, one text size, one small size, one corner shape, and the same gap between blocks, from the shared theme and `src/components/look/parts.tsx`. No page invents its own.
4. **Everything lines up** on the same left edge. Nothing floats on its own, nothing is cut off, nothing sits under the floating bar.
5. **Few words.** A heading is a few words. No sentence explaining a button that explains itself. Nothing written over a photo, and photos are never darkened.
6. **Ocean blues, warm lamp yellow, night skies.** People who already chose colours keep them.
7. **One way in.** If something can be opened from two places on the same page, remove one. Anything not in the plan's layout for that page goes to the page it belongs to, never lost.
8. **Works for a new person too:** the empty page looks finished and invites them out.
9. **Small phone, big text, dark mode:** all three checked, with pictures.

A page is ready for Kara when its builder and a separate checker, who didn't build it, both say yes to Kara's four questions and to these nine rules, from pictures of the real page with made-up trips.

## Who has which page (step 1)

| Page | Its team's branch |
|---|---|
| Home | `page/home` |
| Feed | `page/feed` |
| Discover | `page/discover` |
| My Pins | `page/pins` |
| Journeys | `page/journeys` |
| Profile | `page/profile` |

A team changes only its own page. A change to shared parts goes to the lead first. Two checkers look at all six: one for the look, one for whether everything works and no saved data is touched.

## Home

**Its job:** Make you want to go out today.

**Top to bottom:** Photo of the week, whole photo, nothing written on it → Where it is, and who took it → Open the map → How long have you got? → Plan a trip → My people

**Now:** A full-page photo with writing over it. The newer one I showed you had too much on it and the photo was too small.
**Changes:** One photo, one big button, three small ones. Everything else leaves Home.

| State | What |
|---|---|
| On your phone | Photo of the week, picked by you |
| On your phone | Finds places that fit the time you’ve got |
| Built, not on your phone | A slider for the time, instead of set choices |
| Half done | The new layout. Your last two weren’t right, so this one needs your yes |

## The map

**Its job:** Take you there, and light up the roads you’ve been down.

**Top to bottom:** Search: where to? → The map. Street lights off where you haven’t been, on where you have → Take me there → Start → Surprise me → Left or right?

**Now:** It shows your roads and records your trips. “Take me there” opens Google Maps, Waze or Apple Maps.
**Changes:** Directions happen inside our app, with the street lights coming on as you go. Google Maps and Waze stay as a backup.

| State | What |
|---|---|
| On your phone | Colours in the roads you’ve travelled |
| On your phone | Starts and stops trips by itself. It has started late and missed the beginning; the fix is ready to install |
| Half done | Finish and Save froze on you. The fix is ready to install, but not proven on a real phone |
| Built, not on your phone | Keeps the drive and the walk as separate trips (in the version ready to install) |
| On your phone | Your own little person (male or female) and car |
| On your phone | Offline maps, and start and stop from your home screen |
| Built, not on your phone | Directions inside the app, turn by turn. Never tried on a real road, and no live traffic |
| Half done | Street lights across the whole map, lighting up as you go |
| Not built | Street lights showing you where to turn |
| Built, not on your phone | Left, right or straight. Slow on long drives, being fixed |
| Not built | Speed camera and rego reminders |

## Journeys

**Its job:** Show you everywhere you’ve been, and let you relive it.

**Top to bottom:** Kilometres, and over how many days → My trips → Latest day: its map, lit up → Yesterday: its map → Older days

**Now:** Your days in order. My trips is hidden under three dots.
**Changes:** My trips gets its own big button. “You’ve been places” goes.

| State | What |
|---|---|
| On your phone | Every drive and walk, with distance and time |
| On your phone | Kilometres and how many days |
| On your phone | Watch a trip play back |
| Built, not on your phone | Play it back at 50 times speed (in the version ready to install) |
| On your phone | Add photos at a stop, inside the replay. Too hard to find |
| Half done | Street lights coming on in the replay and staying on |
| Built, not on your phone | Make a postcard after a trip, and share it to Instagram |
| Built, not on your phone | Save a trip as a video. Never tried on a real phone |
| On your phone | Memories, calendar and the Passport |

## A trip

**Its job:** One place for a whole trip: plan it, go, then watch it back. Opens from Home and Journeys.

**Top to bottom:** Bali, 9 days, with a friend → Plan   |   Going   |   Watch it → The map of the whole trip → Day 1: flight, where you’re staying → Day 2: places you’ve pinned → Add a place, flight, bus or stay

**Now:** The parts exist but they’re in different places. This is a big part of the mess you’re feeling.
**Changes:** A pin board can become a trip. Same page, same pins, no second planner.

| State | What |
|---|---|
| On your phone | Make a trip, with pins sorted into days |
| On your phone | Planes, buses, trains and ferries, typed in by you |
| On your phone | Watch it all play out, with your photos |
| Half done | Where you’re staying |
| Half done | All of it on one page |
| Practice only | Planning it with a friend, each on your own phone. Needs our server switched on for it |
| Not built | Booking flights or hotels |

## Feed

**Its job:** Scroll, find somewhere amazing, and go there.

**Top to bottom:** Name and place → The photo, big and clean → Love · Comment · Pin it → Take me there → The next photo starts

**Now:** A different layout from post to post, and people wouldn’t know to turn the photo over.
**Changes:** The cleaner one you liked. Every post looks the same, and nothing is written over a photo.

| State | What |
|---|---|
| Built, not on your phone | The new clean Feed |
| Practice only | Posting, loving and commenting. It works, but only with made-up people until the server is ready for the public |
| On your phone | Save a place from the Feed to My Pins |
| Built, not on your phone | Each person can say yes to you sharing their post on your Instagram |
| Built, not on your phone | Building your own postcard to post |

## Discover

**Its job:** Show you what’s out there, near you or anywhere.

**Top to bottom:** Search any place in the world → Beaches · Walks · Lookouts · Dirt roads → Map with photo postcards on it → One place: photo, how far, Take me there

**Now:** Near you, saved places and more, spread over a few lists.
**Changes:** The new one you preferred, in the ocean blues.

| State | What |
|---|---|
| On your phone | Real places around the world with real photos. Some areas are thin, and some photos aren’t checked yet |
| On your phone | Closed places say why, and suggest somewhere open nearby |
| On your phone | Search that copes with spelling mistakes |
| Built, not on your phone | The new Discover with the map and postcards |
| Built, not on your phone | A street near you that you’ve never been down |
| Practice only | Suggesting your own hidden gem |
| Not built | Secret spots that open up when you get there |

## My Pins

**Its job:** Everywhere you want to go, on boards you’d want to look at.

**Top to bottom:** My boards: Bali, Hills, Dirt roads → A real pin board, with photos pinned on it → Add a pin → Turn this board into a trip

**Now:** It looks like another news feed.
**Changes:** A real pin board. A friend is someone you add to a board, not a separate section.

| State | What |
|---|---|
| On your phone | Boards and pins |
| On your phone | Save a link from Instagram, TikTok or Google Maps |
| Built, not on your phone | Fix for pins that went missing |
| Half done | The pin board look. Two pictures are waiting for your pick |
| Practice only | Adding a friend, so you both pin |
| Not built | Pins in your online backup. They’re only on your phone for now |

## My people

**Its job:** See each other on one map, for as long as you both say yes. Opens from Home, the map and a trip.

**Top to bottom:** The map: your car, and them standing there → Pick me up → Meet up → Convoy → Share my drive → Stop sharing

**Now:** Hidden in Profile under “Share live”. You can open it, but the people in it are made up.
**Changes:** It gets a proper front door on Home, because it’s one of the biggest reasons to have this app.

| State | What |
|---|---|
| Practice only | Pick me up: you see where they’re standing, they see your car coming |
| Practice only | Meet up: walking and driving, or both walking |
| Practice only | Convoy: up to 12 of you on one map, any mix of cars |
| Practice only | Share my drive with one person |
| Built, not on your phone | Come and get me: one button that brings someone right to you |
| Not built | Meet halfway, and a pin for where you parked |
| Not built | A client pressing “pick me up”. It needs consent and safety rules first |
| On your phone | Family seeing the roads each of you has explored. Not live |

## Profile

**Its job:** You, and your settings. Nothing else.

**Top to bottom:** Your little person, your name → Kilometres · Days · Places → How it looks → Family → Recording → Account and privacy

**Now:** A bit messy, and it hides things that belong on other pages.
**Changes:** Clean and short. My people moves out to Home.

| State | What |
|---|---|
| On your phone | Your look, colours, family, backup and privacy |
| On your phone | Floating bottom bar |
| Built, not on your phone | A simpler Profile |
| Half done | The night ocean one. Two pictures are waiting for your pick |
| Built, not on your phone | Fix for signing out and sharing one phone. Until it’s on, please don’t sign out |

## Work

**Its job:** Prove your hours and kilometres, for people who drive for work. Off unless someone turns it on. Opens from Profile.

**Top to bottom:** Today’s hours, typed by you → Clients, by initials or number → Kilometres between jobs → Add a note → Send my report

**Now:** It’s under the three dots in Journeys, where everyone sees it.
**Changes:** It moves to Profile, and only shows for people who choose it.

| State | What |
|---|---|
| On your phone | A report from your work trips, to send yourself. Not tested on a real work day |
| Built, not on your phone | Hours in between, and clients that overlap |
| Built, not on your phone | A form a business can set up its own way. Switched off, nothing for sale |
| Not built | A business account, or a boss seeing reports |
| Not built | Pay slips. The report isn’t a pay record |

## The order

1. **Everyday pages.** Home, Feed, Discover, My Pins, Journeys and Profile, plus the recording fixes. One install on your Samsung. Needs: Your yes to this plan.
2. **The map.** Directions inside the app and the street lights. First try with someone else holding the phone. Needs: A drive on a road you know.
3. **A trip.** One page to plan it, go and watch it back. Needs: You to try it with a real trip.
4. **My people.** You and one other adult first, on two real phones. Needs: A yes to a new iPhone version, and access to our server.
5. **The shops.** Google first. It needs 12 people testing for 14 days in a row. Apple after your ABN and GST. Needs: Your testers.
6. **Work.** Once recording has proven itself on real phones. Needs: Someone who drives for work to try it.
