# App Store listing (for the owner's review)

Same facts as `GOOGLE_PLAY_LISTING.md`, first release only. The account exists; the app is in private TestFlight.

## Name (30)
`Road Less Travelled`

## Subtitle (30)
`Colour in every road you drive`

## Promotional text (170, can change without a new build)
`Every road you drive, coloured in. Places worth the detour, nearby. A day out planned around the time you have. Your journeys stay on your phone; backup is optional.`

## Description (4,000)
Google's full description, with the bold marks removed (Apple shows plain text). "Google Maps" stays: that is what the
store version opens today. Change it in both stores if a choice of navigation app ships.

## Keywords (100)
`road trip,explore,map,travel journal,scenic,lookout,day trip,walks,adventure,places,gps,detour,drive`

## Categories
Travel; second, Navigation.

## Links
Support and privacy policy: the published pages. Marketing link: leave blank.

## Age rating
`CONTENT_RATING.md`.

## Notes for the reviewer (paste into App Review)
- Location "Always" keeps a drive or walk recording with the screen off or a maps app in front, and allows optional
  automatic recording, which is off until turned on in Profile › Recording › Automatic recording. The app explains this before the
  system asks. The map works with "While Using"; recording asks for "Always".
- iOS shows its location indicator while recording.
- No account is needed. Backup and family groups use an optional email account.
- Family groups are by invitation. There is no public content, chat or live location sharing in this version.
- Nothing is for sale in this version. The "Wanderer" features are open to everyone.
- To see automatic recording you need a real drive; a video can be supplied.

## Privacy label
`DATA_SAFETY_DRAFT.md` › Apple.

## Screenshots
6.9-inch, 1320×2868, eight ready for Kara's yes (`SCREENSHOT_SHOTLIST.md`).

## Must be settled before submitting
- **Recording refuses to start without "Always".** Apple may say a drive started by hand only needs "While Using". Fix
  the app or be ready to explain it.
- **The step-counting permission says "Steps stay on your phone".** That becomes untrue if step backup is switched on.
  Change the words in `app.json` before that server update.
