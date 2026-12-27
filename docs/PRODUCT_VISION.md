# Road Less Travelled — Product Vision

> The standing brief for all development. Read this, then `docs/ROADMAP.md` and
> `docs/PROGRESS.md`, before starting any work. Owner: Kara. Adopted December 2026.
> Road Less Travelled is a separate business from Rediscovery Isle: never share code,
> databases, accounts or credentials with it.

## In one line

**A living, interactive map of your life.** Every road you've travelled, every place you've
discovered, every photo and adventure becomes part of your own personal world map.

Brand lines to test: *Explore more. Discover more. Live more.* · *Less scrolling. More exploring.*
· *A living map of your life.*

## Why it exists

Kara travelled widely with her family and wished an app like this existed. Saving favourite
places in Google Maps is frustrating: they're hard to organise and find again. Road Less
Travelled makes exploring exciting, meaningful and rewarding. It gets people outdoors, onto
different roads, finding hidden gems and making memories, ideally together.

It is **not** a GPS tracker, a navigation app or a generic travel journal. It is also **not**
another social network: no public feeds, no messaging strangers, no public location tracking.

## Business goal

A commercial app on the Apple App Store and Google Play. It should be an independent business
with recurring subscription income, and cost less to run than it earns.

- **Explorer:** free and genuinely enjoyable, good enough that people recommend it.
- **Wanderer:** premium, about A$4.99 a month with a discounted annual plan (about A$39.99),
  plus a free trial.
- Kara has approved about A$200 for the Apple and Google developer accounts, and wants a real
  release rather than a hypothetical one.
- **Never hold existing memories or personal data hostage behind a subscription.**

## Pillars

1. **Personal exploration map (the heart).**
   - Show every road travelled, with new roads coloured in automatically and explored roads
     clearly distinct from unexplored ones.
   - Zoom from your own streets out to the whole world.
   - Filter by journey, date range, location or trip.
   - Count unique km and total km separately, and never count a road twice.
   - Let people choose their own colours.
   - Nudge people to take a different road.
2. **Journey recording, automatic and manual.**
   - Works with the screen locked and offline.
   - Automatic recording is optional and its permissions are explained clearly.
   - Look back at any date and see the route, distance, duration, discoveries and photos.
   - Name journeys, add notes, correct or delete them, and group journeys into trips.
   - Battery-efficient and private.
   - Includes beautiful, compact home-screen widgets on Android and iPhone.
3. **Discoveries and permanent favourite places.**
   - Save a place from the map, from where you are now, or from a past journey.
   - Each place has a name, exact coordinates, photos, notes, date visited, category (with
     custom categories), favourite flag, optional rating, linked journeys and trips, and
     private or explicitly shared visibility.
   - Organise places into collections (Favourite Beaches, Places to Revisit, Hidden Gems,
     Camping Spots, custom).
   - Keep a wishlist of places not yet visited.
   - Places persist across devices, updates and reinstalls.
4. **Memories, photos and galleries.** This should feel like a personal travel diary, not a
   folder.
   - Browse by time or place, and by day, month, year or trip.
   - Tap a photo to jump to its map location, and open a place to see its photos.
   - Add captions and stories, and build albums for trips.
   - Use photo location and date metadata only with explicit permission; allow choosing the
     place by hand.
   - Compress photos, make thumbnails, set storage limits, keep access private and back up
     securely.
5. **Challenges and achievements (core identity).**
   - Real-world exploration made fun: complete your suburb, a country town, 100 km of new
     roads, 10 waterfalls, every state, new countries, family adventures, and challenges
     people create themselves.
   - Completion counts only eligible public roads: never private, restricted, unsafe or
     inaccessible ones.
   - Never reward speed, unnecessary driving or using the phone while driving.
   - Collectible illustrated badges, in the vintage outdoor-patch style of Kara's reference
     images.
   - People choose their own challenges.
   - Later: seasonal and community challenges, and friendly competition.
6. **Family, friends and private adventure groups.**
   - Private, invitation-only groups for families, friends, couples and travel companions,
     with working invitation links.
   - Shared road trips and adventures, shared bucket lists, and meetup spots that someone
     chooses to share (never anyone's live location; live sharing is separate, voluntary and time-limited).
   - Open a meetup in the navigation app of your choice.
   - Group and individual challenges, combined maps with a colour per person, shared
     discoveries, photos and albums.
   - Celebrate each other's achievements, and share achievement cards and recaps outside the
     app.
   - Granular per-group control over what is shared. Sharing progress never means sharing live
     location, home address, full journey history or private photos.
   - Safeguards for younger users.
   - The goal is time together in the real world.
7. **Statistics and recaps.**
   - Total km, unique km, streets, towns, regions, states and countries, favourite discoveries,
     photos, challenges, and progress over time.
   - Monthly and yearly recaps that are inspiring rather than a spreadsheet, and can be saved
     or shared.
   - Shared recaps must let people exclude sensitive places.

## Worldwide from the start

Australia is the first market, but nothing in the architecture may assume Australia:
- worldwide maps, search and road data;
- time zones;
- kilometres or miles;
- countries, states, regions, towns and suburbs anywhere.

The same account works from your local street to the whole world.

## Look and feel

A premium outdoor-lifestyle and travel brand:
- **Colours:** earthy forest greens, sage, warm cream, and accents of sunset amber and
  terracotta.
- **Imagery:** natural landscapes and subtle topographic contour details, with photography
  front and centre.
- **Feel:** clean, intuitive and premium but welcoming, with a sense of freedom, curiosity and
  adventure.

The map stays central. The icon, splash screen, onboarding, widgets, galleries, badges,
subscription screens and store listings are one consistent brand.

**Avoid:**
- generic developer or dashboard UI;
- clutter and repetitive boxes;
- excess text;
- oversized text or buttons;
- needless pop-ups;
- big empty spaces.

Every screen should be intentional, and should make people want to go somewhere.

Kara's reference images (December 2026):
- dark-forest trail app with photo cards and a topographic background;
- photo-led travel gallery (location cards, a masonry album, full-bleed story view);
- vintage outdoor badges (mountains, rivers, banners) for achievements;
- a group trip planner (people, itinerary).

Take the warmth, photography and badge craft from these, not their colours wholesale.

## Non-negotiables

- Privacy and security are built in from the foundations, because this is sensitive location
  history and personal photos:
  - verified authentication;
  - row-level security;
  - production signing keys;
  - private photo storage;
  - secure invitations;
  - clear consent;
  - export and deletion of all data;
  - safeguards for younger users;
  - Australian and international privacy law;
  - store policies;
  - licensed map and road data.
- Never weaken security protections to make testing easier.
- Keep the source repository private. Public pages never expose secrets or user data.
- Preserve existing users' data (accounts, journeys, explored roads, discoveries, family) in
  every change. Make no destructive database changes without approval.
- Purchase nothing, switch on no live payments and publish nothing publicly without Kara's
  approval. Development happens on the test branch until she approves a merge.
- Ship focused, achievable phases, not an endless development cycle.
