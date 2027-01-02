# Billing plan (test mode first, reversible)

Status, 29 December 2026: ☑️ **built, in test mode only.** Test builds sell Wanderer from a *practice store* on the
phone: no money, no Apple, no Google. The RevenueCat library is in the app with no key, so the real stores are never
contacted, and `BILLING.live` is false. Real payments need the owner's yes.

| Build | What Wanderer does |
|---|---|
| Test build | Practice store: buy, decline, back out, cancel, failed renewal, end, restore |
| Store build, no key | Nothing for sale; the features are open to everyone |
| Store build with a public RevenueCat key | Real store test purchases (needs the steps below) |

Code: `src/services/wanderer.ts`, `src/services/billing/`, `src/core/entitlement.ts`, `src/app/wanderer.tsx`.
Not built: a copy of the purchase on our own server. RevenueCat's copy, tied to the account, is what moves a
subscription between phones, and that can only be proved with real store test accounts.
**iPhone sales** also need an ABN and GST registration (`OWNER_DECISIONS.md` steps C1 and C6, `BUSINESS_PATHWAY_AU.md`).

## What is being sold
**Wanderer**, `wanderer_monthly` (A$4.99) and `wanderer_annual` (A$39.99, 33% less than twelve months), 7-day free
trial, one entitlement. Proposed prices (`BILLING.proposed`); the store's own price is always the one shown.

## Free and Wanderer, as the code has it
From `src/services/wanderer.ts` and the five places that check it (30 December 2026).

| Free, always | Wanderer |
|---|---|
| Recording, by hand and automatic | **Adventure Planner:** a whole outing for the time you have |
| Explored-roads map and full history | **Exploration insights:** new against familiar road, by month |
| Wander, unfamiliar roads, nearby places, scenic drives, themed days | **Story recaps:** each month and year as a story |
| Saved places, photos, notes, My Pins | **Custom challenges** |
| Passport, starter challenges, trip tags | **Offline discovery packs:** saved places in a downloaded area |
| Family sharing, both widgets, all eight themes | |
| Offline maps and roads for any number of areas | |
| Backup, export, restore, delete | |

- `hasWanderer()` decides: paid period, trial or gift; the account that bought it; three days' grace if a renewal falls
  due out of reception. If it lapses, only the five features close. Nothing a person made is locked.
- **There are no free limits in the code** on photos, boards, areas or groups. Handover section 9 lists some (100
  photos, 1 area, 3 collections, 1 group of 6, one free custom challenge). Those are ideas, so don't advertise them.
- **For Kara to decide:** a free first release gives everyone the five features. When Wanderer goes on sale those
  people lose them unless they pay. Suggested: tell them in the app a month before, and give anyone who joined earlier
  a free period. That gift isn't built.

## Options

| | A. RevenueCat (recommended) | B. Native store billing |
|---|---|---|
| What | `react-native-purchases` SDK over StoreKit 2 and Google Play Billing | `expo-iap` / `react-native-iap`, or our own module |
| Server receipt checks | Done by RevenueCat; webhooks to Supabase to set the entitlement | We write and run them (App Store Server API, Play Developer API) |
| Cross-platform entitlement (iPhone ↔ Android, same account) | Built in (app user id = Supabase user id) | Our own table and logic |
| Trials, grace periods, refunds, family sharing edge cases | Handled | Ours to handle |
| Paywall | Ours, or RevenueCat Paywalls | Ours |
| Cost | Free to US$2,500 monthly tracked revenue, then 1% (confirmed through search, 30 Dec 2026) | No fee; more build and maintenance time |
| Lock-in / reversibility | Moderate: purchases live in the stores, not RevenueCat; can move off by switching to B | None |
| Needs | RevenueCat account (👤), store accounts, store API credentials added in RevenueCat's dashboard (never in this repository) | Store accounts, a server function with store credentials |

Recommendation: **A** for launch speed and fewer billing bugs; revisit B if revenue makes the 1%
material. Either way the store takes its share first: see the business case below.

## Test plan (no real money at any step)

**Three locks:** no key in an ordinary build; products bought only by licence or sandbox testers; `BILLING.live` stays
false. If a purchase box ever shows a real card instead of a test notice, back out and stop.

**Google first** (no ABN or GST decision needed to test):
1. Kara: payments profile, RevenueCat account, yes to test purchases.
2. Create both subscriptions with the 7-day trial. Google's help says they must be active to be bought, even in a test,
   so do this only while the app is in the **internal** track.
3. Kara: add one or two Google accounts under **License testing**.
4. Put the public `goog_…` key in GitHub › Variables as `RC_KEY_ANDROID`, build **one** package, then empty it again:
   it goes into every Play package while it is set, including the closed test's.
5. Run the table. Google's **Play Billing Lab** app can repeat the trial and force a failed renewal.

**iPhone second:** needs the Paid Apps Agreement, so ABN and GST first. Then sandbox accounts (App Store Connect ›
Users and Access › Sandbox) and the public `appl_…` key as `RC_KEY_IOS`, in TestFlight. TestFlight purchases aren't
charged.

| In a test | Google | Apple (default speed) |
|---|---|---|
| A month lasts | 5 minutes | 5 minutes |
| A year lasts | 30 minutes | 1 hour |
| 7-day trial lasts | 3 minutes | not confirmed |
| Grace after a failed payment | 5 minutes | 5 minutes |
| Renews at most | 6 times | 12 times |

Sources, read 30 December 2026: [Google](https://developer.android.com/google/play/billing/test/subscriptions),
[Apple](https://developer.apple.com/help/app-store-connect/test-in-app-purchases/manage-sandbox-apple-account-settings/).

| # | Try | Passes when |
|---|---|---|
| 1 | Look at the page before buying | Store's own price, trial, renewal and cancelling terms all show |
| 2 | Buy monthly with "always approves" | Test notice shows; five features open; survives closing the app |
| 3 | Buy yearly on a second account | Same, and shows yearly |
| 4 | Trial, then leave it | Becomes paid by itself; wording changes from trial to renews |
| 5 | Trial, then cancel | Says when it ends; closes then; no charge |
| 6 | Card "always declines" | Clear message; nothing opens |
| 7 | "Slow test card" | Says waiting; opens only when approved |
| 8 | Back out | Nothing changes, no error |
| 9 | Monthly to yearly | One subscription, not two |
| 10 | Failed renewal, then fix the card | Warning, then back to normal; grace, then hold, closes the features |
| 11 | Let it lapse | Every trip, place, photo and export still there |
| 12 | Refund from Play Console | Features close after the next check |
| 13 | Same app account on a second phone | Wanderer is there, or comes with Restore |
| 14 | Different app account on the same phone | Not there |
| 15 | No reception: open, and try to buy | Stays on for someone who has it; buying fails politely |
| 16 | Delete the app account while subscribed | Warned that the store subscription keeps going |
| 17 | An ordinary tester's version | Nothing for sale |

Rows 2, 5, 6, 8 and 11 pass today in the **practice store** on simulated phones or in automated tests. None has ever
run against Google or Apple.

## Simple business case
**Assumptions, to check, not advice:** the store takes 15%; prices include 10% GST if registered; Australian buyers
only; US$1 = A$1.56 and €1 = A$1.75; no refunds, wages or income tax.

Where 15% comes from: Google's new Australian fees from 30 September 2026 are 10% for subscriptions plus 5% for using
Google's billing ([announcement](https://developer.android.com/blog/posts/a-new-era-for-choice-and-openness/); the 5%
for Australia is from its help page, seen through search only). Apple's is 15% **after joining** its
[Small Business Program](https://developer.apple.com/app-store/small-business-program/), otherwise 30% in a
subscriber's first year.

| Kept from each sale | A$4.99 month | A$39.99 year (per month) |
|---|---|---|
| Registered for GST | **A$3.86** | **A$30.90** (A$2.58) |
| Not registered (Google only), if Google adds GST to its fee | A$4.17 | A$33.39 (A$2.78) |

| Monthly running cost once selling | A$ |
|---|---|
| Server with backups (Supabase Pro, US$25) | 39 |
| Apple membership (US$99 a year) | 13 |
| Domain (about A$25 a year) | 2 |
| **Smallest total** | **54** |
| Paid road-data server, if needed (about €40) | 70 |
| **With that** | **124** |

| To cover costs, registered for GST | All monthly | Half and half | All yearly |
|---|---|---|---|
| A$54 | 14 people | 17 | 21 |
| A$124 | 33 | 39 | 49 |

If 3 in 100 regular users pay (a guess, not evidence), 39 subscribers means about 1,300 regular users. An accountant,
insurance or a lawyer would add to costs. The closed test can't show willingness to pay; ask, but don't count on it.

## Reversibility
- With no key the SDK isn't configured and no purchase screen appears.
- Removing billing later: remove the keys in a new build; existing subscribers keep their
  entitlement until expiry (the stores keep billing until they cancel, so live removal also needs
  the products to be removed from sale and subscribers told).
- No keys are ever committed. RevenueCat uses the same public key for test and real purchases: what makes one real is
  who is buying and whether the product is on sale. So a build with a key never goes to ordinary people early.

## Owner decisions
Steps C1 to C6 in `docs/OWNER_DECISIONS.md`.
