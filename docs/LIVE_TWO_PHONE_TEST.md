# Live sharing on two real phones: the smallest private test

**Status:** a plan. Nothing here is switched on, and every step marked 🔑 needs Kara's yes first.

**What it would prove:** two real phones can see each other move, and stop seeing each other the moment
sharing stops. So far this works between simulated phones on a throwaway server, never between real ones.

## What is needed

| Item | Detail | Cost |
| --- | --- | --- |
| 🔑 A separate test server | A new, empty Supabase project used for nothing else. The family's live database is not touched, and neither is Rediscovery Isle. | Free if the account has a spare free project (Supabase allows a small number; check first). If not, stop: no upgrade without Kara's approval. |
| 🔑 Database set-up on that server only | `supabase/schema.sql`, the migrations, then `20261228_live_sharing.sql` with sharing turned on there. | Free |
| 🔑 One test build for each phone | Pointed at the test server. On Android it must install beside the real app under its own name, so Kara's journeys can't be touched. On iPhone it needs its own TestFlight build. | Free |
| Two adults | Each says yes to being seen by the other for the test. New test accounts, made-up names. | Free |

**Data it would hold:** one latest position per person while sharing, overwritten each time and deleted on
stop, leave, finish or time out. No history. The test server is deleted afterwards.

## The test (about 40 minutes, a public place, not anyone's home)

Whoever is driving never touches the phone: start and stop only while parked.

| # | Do this | It passes when |
| --- | --- | --- |
| 1 | A shares for 15 minutes with B, both standing still | B sees A within 10 s, and nobody else can |
| 2 | A walks for 5 minutes, phone in pocket, screen off | B sees A move; "how long ago" stays honest |
| 3 | A turns on aeroplane mode for 3 minutes | B sees the position grow old and fade; it never pretends to move |
| 4 | A turns it off | B sees A again without anyone touching anything |
| 5 | A passenger in a car shares for 10 minutes | The vehicle faces the way it is going |
| 6 | A presses Stop | A disappears from B's phone within 15 s |
| 7 | A shares again and lets the 15 minutes run out | It ends by itself on both phones |
| 8 | A third test account tries B's used link | It is refused |
| 9 | Both record a journey while sharing | Both journeys save whole |

**Stop at once if** a position shows after Stop, to the wrong person, or a journey is lost.

**Risks:** the location of two consenting adults sits on a private server for the length of the test;
sharing uses more battery; an Android phone set to restrict the app may pause updates.

**Not part of this:** the store versions, the family's accounts, convoys of more than two, children, or
any public link.
