# What only Kara can do

Last updated 30 December 2026. This is the one list. Do it from the top. Nothing here has been bought, opened,
published or switched on. Minutes are rough guesses.

**Never** put a password, key, bank detail or tester's email in a chat or in this repository.

## A. To start the Google test (all free)

| # | What | Minutes | What it unblocks |
|---|---|---|---|
| 1 | **Test the Samsung.** Export your data first, then follow `docs/PHONE_TEST.md` | 30, then normal drives | Everything public. Distance, time and steps have never been measured |
| 2 | **Look at Play Console.** Does it say your identity and phone are verified? | 5 | Starting any Google test |
| 3 | **Yes or no: make the permanent Android signing key.** You keep two offline copies | 20 | Google won't take the app without it |
| 4 | **Policy pages.** Give a public name, a public support email, and check the server region says Ireland. Then a yes to publish | 15 | Both stores ask for these pages |
| 5 | **Ask 20 people with Android phones.** The message is in `docs/store/CLOSED_TEST_KIT.md` | 45 | The 14 days, which start when the **twelfth** person joins |
| 6 | **Look over the words and pictures** and say yes, or what to change | 20 | The store page |
| 7 | **Film two short videos** on your phone (`docs/store/PRIVACY_AND_LOCATION.md`) | 30 | Google's location form |
| 8 | **Yes to submit**, then copy the prepared answers into Play Console | 90 | Internal test, then day 0 |

Steps 2, 4, 5 and 6 can be done today, in any order. Start step 5 early: finding people takes longest.

## B. To sell Wanderer (can wait; a free first release needs none of it)

| # | What | Minutes | Cost | What it unblocks |
|---|---|---|---|---|
| 9 | **Prices:** A$4.99 a month, A$39.99 a year, 7 days free. And: what do early users get when free features become paid? | 10 | Free | Setting up the products |
| 10 | **RevenueCat account and Google payments profile** (bank details go to Google only). **First read what Google shows publicly** in `docs/BUSINESS_PATHWAY_AU.md` | 45 | Free to open. RevenueCat takes 1% once sales pass US$2,500 a month | Google test purchases |
| 11 | **Ask the ATO and Services Australia first** about an ABN and GST. The questions are ready in `docs/BUSINESS_PATHWAY_AU.md` | 60 | Free. An accountant isn't | Deciding whether to sell, and on iPhone |
| 12 | **Apple's Paid Apps Agreement**, then its Small Business Program. Only after 11: Apple wants an ABN **and** GST registration | 45 | Free. The program halves Apple's share to 15% | Selling on iPhone |
| 13 | **Yes to test purchases.** Later, a separate yes to real ones | 5 | Free | `docs/BILLING_PLAN.md` |

Google first, iPhone later is the shorter road.

## C. Before everyone can download it

| # | What | Minutes | Cost | Why |
|---|---|---|---|---|
| 14 | **Road-data server.** The shops' version uses one public server. It allows commercial apps, but can be slow and has no spare | 10 | Free, or about €40 a month | Must be settled before charging |
| 15 | **Server backups** (Supabase Pro) | 10 | About US$25 a month | Proper backups, and the server never pauses |
| 16 | **Email sender,** so "Forgot password" works | 20 | Free tier; may need a domain | People can get back in |
| 17 | **Name check** at IP Australia, and a web address | 20 | Check free; address about A$25 a year | Avoids renaming later |
| 18 | **Crash reports:** yes or no, locations removed | 5 | Free tier | Finding faults; changes the privacy answers |
| 19 | **Final yes** to release, for each store | 10 | Free | Launch |

## What waits for what
- Google test: 1, 2, 3, 4, 6, 7, 8 → approval → twelfth person joins (day 0) → 14 days → Google's answer.
- Google sales: 9, 11 (the ABN questions), 10, 13. iPhone sales: also GST and 12.
- iPhone family test: already approved. Only you can invite people. Don't give testers an App Store Connect role.
- iPhone **public** release, free: 1 (on an iPhone), 4, 6 and 19. No ABN or GST needed for a free app.

## Later, not now
Live sharing, community posts and Hidden Gems, moderators, a private repository, the work-travel pilot
(`docs/WORK_PILOT_CRITERIA.md`).

### "Come and get me": decide before real people use it
It works with made-up people only, for adults. Needed before real use: a yes to the server change in
`supabase/migrations/20261230_come_and_get_me.sql`, and a test with two phones (at night, beside tall buildings,
under cover, and with poor signal). It is not an emergency service, and should never be sold as one.

**Under-18s.** Decide first:
- who can say yes for them, how that is checked, and how it is taken back
- that only people a parent or guardian has approved can be asked, or see them; never an invitation link
- whether a parent or guardian is told when it is used and when it ends
- the youngest age, and the rules in each country (privacy law, and both stores' rules for children)

**Clients of a business.** Decide first:
- consent in a form the person understands, with help to decide if they need it, and an easy no
- only the worker on that booking, only for that pick-up, never a manager watching all the time
- who checks the workers, and who answers when something goes wrong
- what record is kept, for how long, and who may see it
- what happens when nobody comes: a phone number that a person answers, not only the app
- advice from a lawyer and the insurer, in each country
