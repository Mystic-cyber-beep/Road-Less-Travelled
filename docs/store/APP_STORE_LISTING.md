# App Store listing (draft for the owner's review)

Same facts and voice as `GOOGLE_PLAY_LISTING.md`. Needs the Apple Developer account
(`docs/IOS_TEST_PATH.md`).

## Name (30) and subtitle (30)
- Name: `Road Less Travelled` (19)
- Subtitle: `Colour in every road you drive` (30)
- Alternative subtitle: `Your roads, mapped and explored` (30)

## Promotional text (170, can change without a new build)
`Every road you drive, coloured in. Places worth the detour, nearby. A day out planned around the
time you have. Your journeys stay on your phone.` (152)

## Description (4,000)
Use the Google Play full description unchanged, with two edits:
- "Tap Start, or turn on automatic recording…" stays; iPhone wording for the permission is
  "Always" (not "Allow all the time").
- Leave out "ready to open in Google Maps" → "ready to open in your maps app" if Apple Maps
  hand-off is added before submission; otherwise keep "Google Maps" (it's what the app opens).

## Keywords (100, comma-separated, no spaces after commas)
`road trip,drive,explore,map,travel journal,scenic,lookout,day trip,walks,adventure,places,gps` (92)

## Categories
- Primary: Travel. Secondary: Navigation.

## Age rating
See `CONTENT_RATING.md`. Expected 12+ (user-generated content with moderation; no mature themes).

## App Review notes (paste into "Notes" for the reviewer)
- Location "Always" is needed so a drive or walk the person started keeps recording with the
  screen off or another app (such as a maps app) in front, and for optional automatic recording
  (off until turned on in Profile › Recording). The map itself works with "While Using"; the app
  explains why before asking for "Always".
- While recording, iOS shows its blue location indicator in the status bar.
- Community posts: every post is held for moderation before others see it; reporting and blocking
  are on each post's menu (⋯). Test account details: provided in App Store Connect only.
- No purchases in this build (Wanderer is a free preview).

## Privacy label
See `DATA_SAFETY_DRAFT.md` › Apple.

## Screenshots
6.9" (1320×2868) required; 6.5" (1284×2778) optional. Shot list: `SCREENSHOT_SHOTLIST.md`
(iPhone screenshots need the iPhone build running on a simulator or phone; the current set is
Android).
