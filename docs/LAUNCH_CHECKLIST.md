# Launch checklist

> ✅ done · ⬜ to do · 👤 Kara must do it (it needs her identity, payment or approval) ·
> 🤖 Claude can do it alone.
> Nothing here is purchased, published or switched on without Kara's approval.

## A. Developer accounts (👤, about A$200 approved)

### Google Play Console (US$25 one-off, about A$40)
1. ⬜ 👤 Sign up at play.google.com/console with the Google account that will own the app
   long-term. A dedicated business Gmail is best; it can be transferred later, but that is
   fiddly.
2. ⬜ 👤 Choose the account type:
   - **Personal:** fastest. Requires ID verification and a phone number, and **a closed test
     with at least 12 testers opted in for 14 continuous days** before you can apply for
     production. Your legal name is shown publicly as the developer unless you set a
     developer name.
   - **Organisation:** needs an ABN or registered business and a free **D-U-N-S number**
     (Dun & Bradstreet, can take 1–4 weeks). It skips the 12-tester rule and shows the
     business name. Recommended if you plan to run this as a business.
3. ⬜ 👤 Verify identity and pay the fee. Add a support email and website (the GitHub Pages site
   is fine to start with).
4. ⬜ 👤 Set up a payments profile (needed for subscriptions), with bank details for payouts.
   Enrol in the **15% service fee** tier (automatic for the first US$1M per year).
5. ⬜ 👤 Invite Claude's CI as a service account later. We'll do that together; it needs a key
   you create.

### Apple Developer Program (US$99 a year, about A$155)
1. ⬜ 👤 Enrol at developer.apple.com/programs with your Apple ID. Two-factor authentication
   is required.
   - **Individual:** fastest, often within 48 hours. Your personal name is shown as the
     seller.
   - **Organisation:** needs a D-U-N-S number and a legal entity; shows the business name.
2. ⬜ 👤 Sign the Paid Applications agreement and add bank and tax details, needed for
   subscriptions. Apply for the **App Store Small Business Program** (15% commission).
3. ⬜ 👤 Create an **App Store Connect API key** (role: App Manager) and save it as a GitHub
   secret. Claude's CI then signs and uploads to TestFlight without your laptop. You don't
   need a Mac.
4. ⬜ 👤 Add the girls and other testers to TestFlight. This replaces the weekly SideStore
   refresh.

### Name, domain and business
- ⬜ 👤 Search IP Australia (search.ipaustralia.gov.au) for "Road Less Travelled" in Classes 9
  (software), 39 (travel) and 42 (SaaS), and decide whether to register (about A$250–400 per
  class).
- ⬜ 👤 Register a domain (about A$20–30 a year), e.g. roadlesstravelled.app,
  roadlesstravelled.com.au (needs an ABN) or a variant.
- ⬜ 👤 Optional: register an ABN and a business name (A$45 a year) if you want an
  organisation developer account and an Australian domain.

## B. Before beta (🤖 unless marked)
- ⬜ 🤖 Production Android signing key, plus Play App Signing enrolment (👤 approves). Plan:
  confirm the family's backups restore, then do a single reinstall.
- ⬜ 🤖 iOS signing through the App Store Connect API key (after A3).
- ⬜ 👤🤖 Turn email confirmation back on and set up custom SMTP (Resend or Brevo free tier,
  needs your domain).
- ⬜ 🤖 Road tiles and search moved off public OSM servers (see ROADMAP R1/R2).
- ⬜ 👤 Supabase Pro (about A$39 a month) for backups and no pausing, at the start of the beta.
- ⬜ 🤖 Crash reporting (Sentry free tier, with location data stripped).
- ⬜ 🤖 Privacy policy and terms drafts → 👤 review (consider a short legal review).
- ⬜ 🤖 Age gate and younger-user defaults.
- ⬜ 👤 Make the source repository private (after the family site has its own public
  repository).

## C. Subscriptions (sandbox only until approved)
- ⬜ 👤 Create a RevenueCat account (free up to US$2.5k in monthly tracked revenue).
- ⬜ 🤖 Products: `wanderer_monthly` (A$4.99) and `wanderer_annual` (A$39.99), with a 7-day
  free trial. Entitlement `wanderer`.
- ⬜ 🤖 Paywall and plan comparison screen; restore purchases; manage/cancel links; clear
  renewal terms.
- ⬜ 🤖 Complimentary access for approved test and family accounts (server-side flag).
- ⬜ 🤖 Sandbox testing on both stores. Live payments stay off until 👤 approves.

## D. Store listings (🤖 drafts, 👤 approves)
- ⬜ App name (30 chars), subtitle or short description (30 / 80 chars), full description,
  keywords.
- ⬜ Screenshots: phone 6.9" / 6.5" iPhone and Android phone (5–8 each), captioned, in the
  brand style. Optional feature graphic (1024×500) and promo video.
- ⬜ Privacy "nutrition" labels (Apple) and Data Safety form (Google): precise location,
  photos, email, used for app functionality, not tracking, not sold.
- ⬜ Background location declaration (Google) with a demo video; Apple "Always" location
  purpose strings.
- ⬜ Content rating questionnaires; target audience (not designed for children under 13).
- ⬜ Support URL, privacy policy URL, marketing URL.

## E. Testing
- ⬜ 👤 Recruit 12+ testers (friends and family) for the Google closed test (14 days) and
  TestFlight.
- ⬜ 🤖 Test plan: recording (locked, offline, Samsung battery settings), automatic mode,
  widgets, restore on a new phone, invites, subscriptions in sandbox, deletion and export.

## F. Launch (👤 approves each)
- ⬜ Australia first; the worldwide rollout is a store setting.
- ⬜ Monitor crashes, costs and reviews for 2 weeks; fast follow-up releases.

## G. Community feed and catalogue: what the stores require (added 24 December 2026)
Apple (App Review Guideline 1.2, user-generated content) and Google Play (User Generated Content
policy) both require the items below before an app with member posts is approved.
- ✅ 🤖 Report a post (in the app, one tap from the post) and block an author: built and tested
  (on the phone and in the prepared server rules).
- ✅ 🤖 Moderation before anything is shown to others (pending → approved), and authors can
  withdraw at any time: built and tested in the test community.
- ✅ 🤖 No contact details, links or exact times in posts; only verified public places can be
  tagged; photos are re-encoded without location.
- ⬜ 🤖 Terms of use for posts (what's allowed, removal, consequences) shown and accepted before
  the first post: draft in docs/legal/TERMS_DRAFT.md needs a community section → 👤 review.
- ⬜ 👤 Age rating: Kara chose no 18+ gate (adventure app, moderated posts). Both stores' content
  questionnaires must still declare user-generated content and photo sharing, which usually means
  a teen-or-older rating; children's (Kids / Designed for Families) categories are out of scope.
- ⬜ 👤 A published way to contact the developer about content (support email on the listing).
- ⬜ 👤 Who moderates, and how fast (stores expect timely action on reports): decide the
  moderators and a response time (e.g. within 24 hours).
- ⬜ 👤 Approve applying `supabase/migrations/20261224_hidden_gems.sql` and
  `20261225_community_posts.sql` to the live project, plus a private storage bucket for post
  photos. Until then the feed runs as an on-phone test community. A free second Supabase
  project could serve as staging first (creating it needs 👤 approval).
- ✅ 🤖 Map data attribution (OpenStreetMap ODbL) and photo credits (Commons licences) shown in
  the app; the catalogue records each photo's licence and author.
- ⬜ 🤖 Store listing copy and screenshots for the feed, themed days and catalogue (after the
  next build's screenshots are approved).
