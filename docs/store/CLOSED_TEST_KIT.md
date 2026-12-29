# Google Play closed test: the kit

Prepared 29 December 2026. Nothing has been submitted and nobody has been invited.

## Before it can start
1. Kara's Samsung test passes (`docs/PHONE_TEST.md`).
2. Kara approves the permanent signing key; the Play package is then built with it (job `play`, Android workflow).
3. In Play Console: account verified, app created (`app.roadlesstravelled`, free, app not game), Play App Signing
   with **our own key** (`docs/RELEASE_SIGNING.md`).
4. The four policy pages are published.

## What to fill in, and where the answers are
| Play Console page | Answers |
|---|---|
| Store listing, category, contact | `GOOGLE_PLAY_LISTING.md` |
| Pictures | `SCREENSHOT_SHOTLIST.md` |
| Privacy policy; account deletion link | `site/rlt/privacy`, `site/rlt/delete-account` |
| Data safety | `DATA_SAFETY_DRAFT.md` |
| Content rating, target audience, ads (none) | `CONTENT_RATING.md` |
| Location in the background; foreground service | `PRIVACY_AND_LOCATION.md`, plus the two videos |
| App access | "All of it works without an account." If they ask, a test account, typed into the console only |

## Order
Internal test first (Kara and family, no 12-person rule), then the closed test. **12 people opted in for 14 days in
a row**; ask 15 to 20. Don't restart the count: updates are fine, dropping under 12 isn't. Then apply for production;
Google asks what testers did and what changed, so keep the answers below.

## Message for testers (Kara sends it)
> Hi! I'm testing my app, Road Less Travelled. It colours in every road you've driven and finds places worth
> visiting. Would you try it for two weeks on your Android phone?
>
> 1. Open the link I send you and tap *Become a tester*, using the Google account on your phone.
> 2. Install it from Google Play and **leave it installed for at least 14 days**.
> 3. Tap Start before a drive or walk, and Finish afterwards. Never touch it while driving.
> 4. Save one place you'd like to visit, and try Plan a day out.
>
> It's free and there's nothing to buy. Your trips stay on your phone unless you turn on backup.
> If something's odd: Profile › Reliable recording › Show problem report, and send it to me.

## Four questions, on day 3 and day 14
1. Did your trips record properly? Anything missing or doubled?
2. What did you open the app for, other than recording?
3. What was confusing?
4. Would you keep it if I stopped asking? Why?

Never ask testers for their routes or screenshots of their map.

## Buying Wanderer in a test
Testers in a closed track **are really charged** unless Kara also adds them under Play Console › Settings › License
testing. So no build with purchases goes to testers until that list is set.
