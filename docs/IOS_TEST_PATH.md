# iPhone test path

Last updated 30 December 2026.

## Where it stands
- ✅ Apple Developer Program, individual. App record, upload key and signing all work.
- ✅ Build **1.0.129** approved by Apple for outside testers on 30 December. Kara reports Savannah has installed it; the
  exact build and real recording aren't confirmed.
- 🟡 The next build (new markers, eight themes, simpler Home) is still being checked. One upload is approved. Connor is
  invited after that.
- ❌ Distance, time and steps have never been measured on an iPhone.

## Family testing
1. Kara: App Store Connect › the app › **TestFlight** › Family Testers › **+** › type the email there and nowhere else.
   Don't add anyone under Users and Access; that gives them a role in the account.
2. Make sure the approved build is listed in the group.
3. The person installs **TestFlight** from the App Store, opens the email and taps Accept, then Install.
4. Each build works for 90 days. Updates come through TestFlight and keep the data. Deleting the app deletes it.
5. They follow `docs/PHONE_TEST.md` from "Parked" on.

**Message Kara can send**
> I'd love you to try my app, Road Less Travelled, on your iPhone. You'll get an email from TestFlight, Apple's app for
> testing. Install TestFlight from the App Store, then open the email and tap Accept. When the app asks for your
> location, choose "While Using", then "Always", so it can record with the screen off. Try one short trip first, and never
> touch it while driving. Your trips stay on your phone unless you make an account.

Moving from the older SideStore copy hasn't been tried. Export all data first.

## Extra iPhone checks
- "Always" can be granted after "While Using".
- With the app closed, driving off wakes it and records. It won't after someone swipes the app away.
- Low Power Mode on.
- Widgets show roads, and Start and Stop work.
- An export file can be restored.

## To release publicly
Free app: approve the words and pictures, publish the policy pages, fill in the privacy and age answers (`docs/store/`),
then submit. No ABN or GST. To sell Wanderer: the Paid Apps Agreement, ABN and GST registration
(`docs/BUSINESS_PATHWAY_AU.md`). From April 2027 uploads must be built with Xcode 27, by Apple's notice to Kara.

## How builds are made
`.github/workflows/ios.yml` builds an unsigned copy for every push to `main` and the test branch, for checks and
SideStore. The signed TestFlight upload is started by hand (`testflight`) and only with Kara's yes.

## Replacing the first (Admin) key with one that can do less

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
