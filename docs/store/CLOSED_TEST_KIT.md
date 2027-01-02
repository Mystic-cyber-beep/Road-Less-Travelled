# Google Play closed test: the kit

Last updated 2 January 2027. **Nothing is submitted and nobody is invited.** The clock hasn't started.

## The rule
Google holds back public release for personal accounts opened after 13 November 2023 until **12 or more testers have
been opted in for 14 days in a row**. Someone who leaves and comes back starts their 14 days again.
[Google's page](https://support.google.com/googleplay/android-developer/answer/14151465), read through search on
2 January 2027 because the site is blocked here. Play Console shows the live count: trust that.

Joining isn't enough on its own. Google can refuse if testers didn't really use the app. So ask 15 to 20 people and
get real feedback.

## Kara's part, in order
1. **Today:** ask about 20 people you trust (message 1 below). 30 minutes.
2. **When we say the forms are ready:** copy our answers into Play Console and press send. 90 minutes, in as many goes as you like.
3. **The day Google says yes:** send the joining link (message 2). 20 minutes.
4. **For 14 days:** look at the number who've joined. 2 minutes a day.

**Keeping you private.** Testers see your **legal name** and the app's email on its Play Store page. They shouldn't see an address or a phone number: leave
phone and website empty under contact details, and look at your public developer page before sending anything. If an address is there, stop and
tell us. If Google asks whether you're a trader or make money, press nothing and send us the words. Don't open a payments profile.

Everything that has to be ready first, and the other things only you can say yes to: the top of `docs/LAUNCH_CHECKLIST.md`.

## Before day 0
1. The practice Samsung passes with the **store** build, trips that begin by themselves included. Then one drive and one walk on Kara's own.
2. Yes to the permanent signing key, and the Play package is built with it.
3. Play Console: nothing waiting to be checked, app created (`app.roadlesstravelled`, free, app not game), Play App Signing with
   **our own key** (`docs/RELEASE_SIGNING.md`).
4. The four policy pages are published.
5. The forms below are filled in. Google reviews closed-test versions too.

| Play Console page | Answers |
|---|---|
| Store listing, category, contact, pictures | `GOOGLE_PLAY_LISTING.md`, `SCREENSHOT_SHOTLIST.md` |
| Privacy policy; account deletion link | `/rlt/privacy/`, `/rlt/delete-account/` on the family site, once published |
| Data safety | `DATA_SAFETY_DRAFT.md` |
| Content rating, target audience, ads (none) | `CONTENT_RATING.md` |
| Location in the background; foreground service; exact location | `PRIVACY_AND_LOCATION.md`, plus the videos |
| Health apps form (every app fills it in) | `PRIVACY_AND_LOCATION.md` |
| Trader question (in account details, Google's date 1 February 2027) | **Not pressed yet.** The exact words come to us first: `docs/OWNER_DECISIONS.md` |
| App access | "All of it works without an account." |

Run an **internal test** first with one phone that has no older copy of the app. It has no 12-person rule, and can start
before the forms are finished. Someone in the internal test can't join the closed one until they leave it, so don't put any
of the 12 in it. The joining link only appears once Google has approved the closed version.

## Timeline
**Day 0 is the day the twelfth person has opted in**, not the day you send the first message.

| Day | What happens |
|---|---|
| As early as you can | Ask 20 people; collect Google emails privately. This can start today |
| When the forms are done | The closed version goes to Google. Allow up to 7 days, sometimes more; wait for approval |
| Same day it's approved | Send the joining link |
| **0** | **Twelfth person opted in. Write the date down** |
| 1 | Check everyone has installed it |
| 3 | First four questions |
| 7 | Send an update that fixes something they told you. Nothing Google says makes that restart the count |
| 10 | Nudge anyone quiet. Still at least 12? |
| 14 | Last questions |
| 15 | Check Play Console shows the rule as met, then apply for production |
| After that | Google's answer. It says seven days or less is usual, sometimes longer |

No calendar dates here on purpose: the day the twelfth person joins decides the rest.

## Adding live sharing or directions during the 14 days
**Yes, either can go out as an update to the same closed test.** Google's rule counts the people who stay in the test, for 14 days in a row. Nothing we found
says a new version starts that again; its page could only be read through search, so watch the number in Play Console after the first update. What would
break the count is people leaving. Use the **same** closed test (a new one means new joining), and send a small fix first.

Google checks every update, and one that changes the forms can take longer. If it says no, people keep the version they have and stay in.

| | Live sharing | Directions in the app |
|---|---|---|
| Must be true first | Our two-phone test passes, and Kara says yes to the server change | Our road test passes (`docs/DIRECTIONS_ROAD_TEST.md`) |
| Data safety | Exact location: **collected and sent to our server** while sharing | Where from and where to go to a routing service, exactly: location is **shared** |
| Content rating | "Can users share their current location with others?" becomes **Yes**. Do the questions again | No change expected |
| Location in the background | Read it again. Google allows **one** reason, and ours is recording trips. Sharing must only run while a notice shows, started by the person | No change if it only runs while a notice shows |
| The notice (foreground service) | Add sharing to what it is for, and **a new video** | Add directions to what it is for, and a new video |
| Privacy page and shop words | New part on live sharing; take out "never where you are now" | New part on the routing service; take out "opens your maps app" |
| Safety | People who could be found by someone they're afraid of. Off until started, always ends, only people invited | Not for use while holding the phone |

Best order: start the test with today's version, so the 14 days begin. Then directions, then live sharing. Waiting for either would only
delay the start.

## Message 1: asking (Kara copies and sends it)
> Hi! I've made an app called Road Less Travelled. It finds you somewhere good to go, then colours in every road you
> drive on your own map. Google needs at least 12 people to try it for two weeks before I can release it. Would you be one?
>
> You'd need an Android phone (not an iPhone) and to keep the app installed for 14 days. It's free and there's
> nothing to buy.
>
> If you're in, reply just to me with the Google email your phone uses for the Play Store. I'll only use it to give
> you access.

**Keep the emails private.** One-to-one replies, never a group chat. Type them straight into Play Console › Testing ›
Closed testing › Testers. Never in this repository, an AI chat or a shared sheet. Delete the replies afterwards.

## Message 2: joining (send when the link exists)
> You're in, thank you! Do this on your Android phone:
>
> 1. Open this link and tap **Become a tester**: [LINK]
> 2. Check it shows the same Google account you sent me.
> 3. Tap the Play Store link on that page and install the app. If it isn't there yet, try again in a few hours.
> 4. Open it and follow the few short steps.
>
> Please **don't leave the test or uninstall for 14 days**, even in a quiet week.
>
> Over the two weeks: tap Start before a few drives or walks and Finish afterwards. Never touch the phone while
> driving. If you turn on automatic recording, it can miss the first kilometre or so, and very short trips altogether, so
> press Start if a trip matters. Find somewhere in Discover and save it to My Pins. Try planning a day out. It asks for your location so it can draw your
> trips; they stay on your phone unless you make an account to back them up. Town names, maps and road details come
> from outside map services.
>
> If anything's odd: Profile › Recording › Reliable recording › Show problem report, read it, then send it to me.

[LINK] comes from Play Console. It is normally `https://play.google.com/apps/testing/app.roadlesstravelled`.
**Anyone with the old downloaded app must not uninstall it** to join: that deletes their trips. Leave them out until
the move is proven (`docs/RELEASE_SIGNING.md`).

**Then give them** the one-page `TESTER_WELCOME.md`: what to try, and how to report a problem without saying where
they were. **Keep count** in a private copy of `TESTER_TALLY.csv`.

## What to expect of people
| When | Ask |
|---|---|
| Day 1 | Install, open, record one short trip (5 minutes), and watch it light up |
| Most days | Nothing special. Use it when they're going out anyway |
| At least 3 trips over the two weeks | One should be with the screen off, one a walk |
| Once | Save a place, plan an outing, export the data |
| Day 3 and day 14 | Answer the questions (3 minutes) |

**Kara, two minutes a day:** look at the opted-in number, answer messages, and keep the log below. If it falls below
12, invite another person the same day; that person needs their own 14 days.

## Questions for testers
A message is fine. If you use a form, don't collect emails or ask for routes, addresses or map screenshots.

**Day 3**
1. Which phone, and which version (Profile shows it)?
2. Did your trips record properly? Anything missing, doubled or wrong?
3. What was confusing?
4. What did you open it for, other than recording?

**Day 14**
1. About how many trips did you record?
2. Which did you use: automatic recording, finding places, planning an outing, saving places, journal, widgets?
3. What broke, and did an update fix it?
4. Did it change your battery life enough to notice?
5. Would you keep it if I stopped asking? Why, or why not?
6. What would make you tell a friend about it?

## What Google asks when you apply
Google's page says the form covers the closed test, the app, and whether it is ready. Exact wording only shows in the
console. Keep a private log so the answers are true:

| It asks about | Keep a note of |
|---|---|
| How easy it was to find testers | How many you asked, how many joined |
| How testers used the app | Trips recorded and parts used, from day 14 |
| What feedback you got, and how | The top five points |
| What you changed because of it | Version, and what it fixed |
| Why you think it's ready | Problems left, and the results of `docs/PHONE_TEST.md` |

Don't pay for testers or invent answers. If Google says to keep testing, do what it lists and apply again.

## Nobody gets charged
**The closed-test version has nothing for sale:** built without a store key, it opens every Wanderer feature to
everyone. Keep it that way. The setting `RC_KEY_ANDROID` in GitHub goes into *every* Play package while it's filled in,
so empty it before building for ordinary testers.

Purchase tests are separate, with one or two people, in the **internal** test (`docs/BILLING_PLAN.md`). Google says
people in a test track **pay real money unless they are also licence testers**
([Google](https://developer.android.com/google/play/billing/test/setup), read 30 December 2026):
1. Add their Google account in Play Console's **License testing** list (Google moves this page; search for it there).
2. On the phone, the purchase box must show the **test purchase notice** and a "Test card".
3. If it shows a real card, back out. Never "just try it".
