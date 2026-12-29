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
**iPhone sales** also need an ABN and GST registration (`OWNER_DECISIONS.md` 10–11).

## What is being sold
From ROADMAP section 3: **Wanderer**, `wanderer_monthly` (A$4.99) and `wanderer_annual`
(A$39.99), 7-day free trial, one entitlement `wanderer`. Nothing a person created is ever locked
when it lapses. Prices are provisional (`BILLING.proposed`); a real store's own price is always the one shown.

## Options

| | A. RevenueCat (recommended) | B. Native store billing |
|---|---|---|
| What | `react-native-purchases` SDK over StoreKit 2 and Google Play Billing | `expo-iap` / `react-native-iap`, or our own module |
| Server receipt checks | Done by RevenueCat; webhooks to Supabase to set the entitlement | We write and run them (App Store Server API, Play Developer API) |
| Cross-platform entitlement (iPhone ↔ Android, same account) | Built in (app user id = Supabase user id) | Our own table and logic |
| Trials, grace periods, refunds, family sharing edge cases | Handled | Ours to handle |
| Paywall | Ours, or RevenueCat Paywalls | Ours |
| Cost | Free to US$2,500 monthly tracked revenue, then 1% | No fee; more build and maintenance time |
| Lock-in / reversibility | Moderate: purchases live in the stores, not RevenueCat; can move off by switching to B | None |
| Needs | RevenueCat account (👤), store accounts, store API credentials added in RevenueCat's dashboard (never in this repository) | Store accounts, a server function with store credentials |

Recommendation: **A** for launch speed and fewer billing bugs; revisit B if revenue makes the 1%
material. Either way the store (Apple/Google) is the merchant and takes 15% under the small
business programmes.

## Sandbox setup (nothing live)
1. 👤 Store accounts exist (Play Console with a payments profile; Apple Developer with the Paid
   Apps agreement, tax and banking). Products can only be created after this.
2. 🤖 Create the two subscriptions in **both** stores in a single subscription group
   ("Wanderer"), with the 7-day trial as an introductory offer. They stay unpublished / in "Ready
   to submit".
3. Sandbox testers:
   - **Google:** Play Console › Settings › **License testing**: add the testers' Google
     accounts. Purchases by them are free test purchases (other testers are really charged); subscriptions renew every few minutes
     (monthly ≈ 5 minutes) and cancel after six renewals. Needs the app in at least an internal
     test track.
   - **Apple:** App Store Connect › Users and Access › **Sandbox** › Test accounts (separate
     Apple IDs made for testing). TestFlight builds use the sandbox automatically; monthly
     renews every 5 minutes, up to 12 times.
4. 👤 RevenueCat project (if A): add the app ids `app.roadlesstravelled`, the store credentials
   (Play service account JSON, App Store in-app purchase key) **in RevenueCat's dashboard only**.
   RevenueCat gives two public SDK keys (Apple, Google): these are publishable but still go in CI
   config (`EXPO_PUBLIC_RC_KEY_IOS`, `EXPO_PUBLIC_RC_KEY_ANDROID`), not in the source.
5. ✅ Code: done, see the top. Put the two public keys in GitHub › Settings › Variables as `RC_KEY_IOS` and
   `RC_KEY_ANDROID`; the store builds pick them up and refuse any other kind of key.
6. 🤖 Sandbox test plan: buy monthly, buy annual, trial → paid, cancel in trial, upgrade
   monthly → annual, restore on a second phone, sign out/in, lapse (features pause, nothing
   created is locked), refund (Google: from Play Console order management), offline purchase
   attempt, and the same on iPhone through TestFlight.

## Reversibility
- With no key the SDK isn't configured and no purchase screen appears.
- Removing billing later: remove the keys in a new build; existing subscribers keep their
  entitlement until expiry (the stores keep billing until they cancel, so live removal also needs
  the products to be removed from sale and subscribers told).
- No live keys are ever committed; the sandbox and live keys are swapped only in CI config.

## Owner decisions
See `docs/OWNER_DECISIONS.md` › Billing: provider (A or B), final prices and trial, which accounts
get complimentary access, when to switch on sandbox testing.
