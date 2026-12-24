# Billing plan (sandbox first, reversible)

Status: 📋 plan. No billing SDK, no keys, no store products. `src/config/billing.ts` holds the
switched-off shape (`enabled: false`, `sandboxOnly: true`, provider `none`) and a test fails if a
billing SDK or a key-like string is added without changing that test on purpose. Live payments
need the owner's approval (LAUNCH_CHECKLIST C).

## What is being sold
From ROADMAP section 3: **Wanderer**, `wanderer_monthly` (A$4.99) and `wanderer_annual`
(A$39.99), 7-day free trial, one entitlement `wanderer`. Nothing a person created is ever locked
when it lapses. Prices are provisional (`WANDERER_PRICE.provisional` in `src/services/wanderer.ts`).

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
     accounts. Purchases by them are free test purchases; subscriptions renew every few minutes
     (monthly ≈ 5 minutes) and cancel after six renewals. Needs the app in at least an internal
     test track.
   - **Apple:** App Store Connect › Users and Access › **Sandbox** › Test accounts (separate
     Apple IDs made for testing). TestFlight builds use the sandbox automatically; monthly
     renews every 5 minutes, up to 12 times.
4. 👤 RevenueCat project (if A): add the app ids `app.roadlesstravelled`, the store credentials
   (Play service account JSON, App Store in-app purchase key) **in RevenueCat's dashboard only**.
   RevenueCat gives two public SDK keys (Apple, Google): these are publishable but still go in CI
   config (`EXPO_PUBLIC_RC_KEY_IOS`, `EXPO_PUBLIC_RC_KEY_ANDROID`), not in the source.
5. 🤖 Code, behind `BILLING.enabled` (false in every build until approved):
   - install the SDK (needs a new native build);
   - `configure` with the app user id = Supabase user id after sign-in;
   - paywall from the existing Wanderer screen (`src/app/wanderer.tsx`), with the price and
     renewal terms read from the store, **Restore purchases**, and links to manage/cancel
     (`https://play.google.com/store/account/subscriptions`,
     `https://apps.apple.com/account/subscriptions`);
   - entitlement check replaces the `wandererPreview` flag; the free preview remains for test
     builds and complimentary accounts (server-side flag, LAUNCH_CHECKLIST C);
   - RevenueCat webhook → a Supabase edge function that writes `profiles.wanderer_until` (needs a
     server migration: 👤 approval).
6. 🤖 Sandbox test plan: buy monthly, buy annual, trial → paid, cancel in trial, upgrade
   monthly → annual, restore on a second phone, sign out/in, lapse (features pause, nothing
   created is locked), refund (Google: from Play Console order management), offline purchase
   attempt, and the same on iPhone through TestFlight.

## Reversibility
- With `enabled: false` the SDK isn't configured and no purchase screen appears.
- Removing billing later: set `enabled: false` in a new build; existing subscribers keep their
  entitlement until expiry (the stores keep billing until they cancel, so live removal also needs
  the products to be removed from sale and subscribers told).
- No live keys are ever committed; the sandbox and live keys are swapped only in CI config.

## Owner decisions
See `docs/OWNER_DECISIONS.md` › Billing: provider (A or B), final prices and trial, which accounts
get complimentary access, when to switch on sandbox testing.
