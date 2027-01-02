# App Store listing (for Kara's yes)

Same facts as `GOOGLE_PLAY_LISTING.md`, first release only. The account exists; the app is in private TestFlight.
Limits read on Apple's own pages, 31 December 2026
([app](https://developer.apple.com/help/app-store-connect/reference/app-information/app-information/),
[version](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information)).

## Name (30)
`Road Less Travelled`

## Subtitle (30)
`Colour in every road you drive`

## Promotional text (170, can change without a new build)
`There's a road near you that you've never been down. Find somewhere good, go tonight, and watch your own map fill in. No account needed. Your trips stay on your phone.`

## Description (4,000)
Google's full description with the bold marks removed (Apple shows plain text). It names no other app, as Apple's rule
2.3.7 asks.

## Keywords (100 bytes)
`road trip,explore,map,travel journal,scenic,lookout,day trip,walks,adventure,places,gps,detour,beach`

## Categories
Travel; second, Navigation.

## Links
Support and privacy policy: the published pages. Apple wants real contact details on the support page. Marketing link:
leave blank. Copyright: the year and Kara's public name.

## Age rating
`CONTENT_RATING.md`.

## Notes for the reviewer (paste into App Review)
- No account is needed. Email sign-in is optional, for backup and family groups. An account can be deleted in Profile ›
  Privacy and backup › Privacy and your data › Delete my account.
- Pressing Start records a drive or walk with location "While Using the App", and carries on with the screen locked. iOS
  shows its location indicator throughout.
- Location "Always" is asked for only when someone turns on automatic recording (Profile › Recording › Automatic
  recording). It is off by default, and the app explains it first. It needs "Always" because a trip can begin with the
  phone locked in a pocket.
- Motion & Fitness is asked for only when someone turns on step counting for walks.
- Family groups are private and by invitation. Members see roads already explored and places marked as shared, never a
  live position. The person who made the group can remove members, and anyone can leave. There is no public content,
  feed or chat.
- Nothing is for sale in this version. The "Wanderer" features are open to everyone.
- Between trips the app doesn't run; iOS wakes it when the phone leaves the area of the last stop. Seeing it needs a real
  drive, and recording can begin a kilometre or so after setting off; a video can be supplied.

## Privacy label
`DATA_SAFETY_DRAFT.md` › Apple.

## Screenshots
Apple's large size, 1320×2868, up to ten, showing the app in use (rule 2.3.3). Eight planned:
`SCREENSHOT_SHOTLIST.md`.

## Before submitting
- iPhone only (`app.json`, `supportsTablet: false`), so no iPad pictures.
- Say yes or no to Apple's trader question for Europe. A free app for Australia only still gets asked.
- **"Steps stay on your phone"** in the step-counting permission becomes untrue if step backup is switched on. Change
  `app.json` before that server update.
