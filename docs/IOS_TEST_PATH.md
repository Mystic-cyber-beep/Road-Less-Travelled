# iPhone test path

Status: the unsigned iPhone build works today for private installs (☑️ built in CI every push to
the test branch; not proven on an iPhone for recording). TestFlight needs the Apple Developer
Program (US$99 a year): 👤 owner approval and enrolment.

## 1. What exists now

- `.github/workflows/ios.yml` ("iPhone app") runs on `macos-26` for every push to `main` and the
  test branch `claude/hopeful-carson-w8t3ch` (and by hand from Actions). It type-checks, runs
  `expo prebuild --platform ios`, picks the newest non-beta Xcode 26, and builds **unsigned**
  (`CODE_SIGNING_ALLOWED=NO`).
- It zips the `.app` into `RoadLessTravelled-1.0.<run>.ipa` and publishes it as a prerelease
  under the tag `ios-latest-<branch>` (`ios-latest` for `main`).
- Bundle id `app.roadlesstravelled`; widget extension `app.roadlesstravelled.widgets`; app group
  `group.app.roadlesstravelled` (widgets share data through it).
- Permission strings come from `app.json` (Always location for recording, when-in-use for the
  map, motion for steps, photos and camera). `UIBackgroundModes`: `location`, `fetch`.

### Installing it today (free, no developer account)
As in README › "Install on iPhone": SideStore (or AltStore) with each person's own free Apple ID
re-signs the `.ipa` on the phone. Limits: the signature lasts 7 days (SideStore refreshes it on
the phone), 3 sideloaded apps per free Apple ID, 10 new app ids a week. Free Apple IDs can't use
some capabilities; if the widget extension's app group is refused, the app still runs without
widgets. Data is kept across refreshes and updates as long as the app isn't deleted.

## 2. What TestFlight needs

| Need | Who | Cost | Notes |
|---|---|---|---|
| Apple Developer Program membership | 👤 | US$99 a year | Individual: fastest, personal name shown as seller. Organisation: needs a D-U-N-S number and a legal entity. https://developer.apple.com/programs/enroll/ |
| App record in App Store Connect with bundle id `app.roadlesstravelled` | 👤 (🤖 can guide) | — | Register the bundle id, the widget id and the app group under Certificates, Identifiers & Profiles |
| App Store Connect API key (role: App Manager) for CI | 👤 creates, adds as GitHub secrets | — | Never pasted in chat or committed |
| Distribution certificate and provisioning profiles (app + widget) | 🤖 via `fastlane match` or Xcode automatic signing with the API key | — | Stored as GitHub secrets, not in the repository |
| Privacy "nutrition" label and export compliance | 🤖 drafts (`docs/store/`), 👤 submits | — | `ITSAppUsesNonExemptEncryption` is already `false` |
| Testers | 👤 | — | Internal: up to 100 people in the team, no review. External: up to 10,000 by email or public link, first build needs Beta App Review (usually about a day) |

## 3. Exact steps once the account exists

1. 👤 Enrol (above). Turn on two-factor authentication on the Apple ID.
2. 👤 In App Store Connect: **Apps › + › New App** — platform iOS, name "Road Less Travelled"
   (or the checked alternative), bundle id `app.roadlesstravelled`, SKU `rlt-ios`.
3. 👤 **Users and Access › Integrations › App Store Connect API › +**, role App Manager. Download
   the `.p8` once. Add GitHub secrets `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` (the file's
   contents) and the team id as `APPLE_TEAM_ID`.
4. 🤖 Add a signed job to `ios.yml` (kept separate from the unsigned one, which stays for
   SideStore): `xcodebuild archive` with automatic signing using the API key
   (`-allowProvisioningUpdates -authenticationKeyPath … -authenticationKeyID … -authenticationKeyIssuerID …`),
   then `xcodebuild -exportArchive` with `method: app-store-connect`, then upload with
   `xcrun altool --upload-app` (or `fastlane pilot upload`). Build number = CI run number
   (already set by `app.config.js`).
5. 🤖 Fill in TestFlight "What to test" from `docs/TEST_*.md` and the test information
   (contact email, demo notes: automatic recording needs a real drive; a demo video helps review).
6. 👤 Add internal testers (family), then an external group for the beta once Beta App Review passes.
7. Testers install **TestFlight** from the App Store and accept the invitation. Each build lasts
   90 days; updates arrive automatically.

## 4. Moving from SideStore to TestFlight

TestFlight installs the App Store-signed app. Installing it over a SideStore copy with the same
bundle id normally replaces it in place, but this hasn't been tried with this app: ask testers
to **Export all my data** first (and sign in so the cloud backup is current). After installing,
signing in restores the cloud backup. Restoring from an export file on iPhone needs a document
picker, which isn't in this build yet (📋 to add with the TestFlight job).

## 5. iPhone recording checks (none done yet)

Same list as `docs/RECORDING_TEST_MATRIX.md` › "Still needed on a real phone", plus:
- "Always" location granted after "While Using" (iOS asks for the upgrade later, not at once).
- Leaving the stopping-place zone with the app closed wakes it and records (iPhone relaunches
  apps for geofence exits, but not after the person force-quits the app from the app switcher).
- Low Power Mode on.
- Widgets show explored roads and Start/Stop works.

## 6. Replacing the first (Admin) key with one that can do less

The upload job makes a fresh signing certificate and two profiles on every run and deletes them
afterwards, which is why it was set up with an Admin key. An Admin key can also change users and
every app, so it should not stay in GitHub longer than needed. Nothing here is urgent or switched on yet.

What Apple says: only the Account Holder or an Admin can make a team key; a team key covers every
app in the account (it can't be limited to one); a Developer role can upload builds and use internal
TestFlight but can't release. Managing certificates and profiles needs separate access.
([keys](https://developer.apple.com/help/app-store-connect/get-started/app-store-connect-api/),
[roles](https://developer.apple.com/help/app-store-connect/reference/account-management/role-permissions/))

Plan, in this order so uploads never stop working:
1. 🤖 Change the job to reuse one lasting certificate and two App Store profiles instead of making
   them each time. They live in GitHub secrets as an encrypted file with its own password, and the
   certificate is renewed once a year.
2. 👤 Make a second team key with the **Developer** role, named "RLT upload only", and put it in the
   same three GitHub secrets (never in chat).
3. 🤖 Run the read-only key check, then one TestFlight upload with it. If Apple refuses the upload,
   try **App Manager** (which can also submit for review, so Developer is preferred).
4. 👤 Once an upload succeeds, revoke the Admin key in App Store Connect. Revoking is permanent, so
   it comes last.

Until then: the key is only in GitHub secrets, only the hand-started job reads it, forks and pull
requests can't, and the job deletes its temporary certificate and key file even when it fails.
