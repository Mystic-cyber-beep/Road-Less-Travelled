# Our map on the car's screen (CarPlay and Android Auto)

Written 2 January 2027. The rules were read that day on Apple's and Google's own pages (links at the end). **Nothing has been sent to Apple or Google.** A first bare map for CarPlay is written. Our app is listed in the practice car; its map hasn't been seen there yet. It will be off in every version until Kara says otherwise.

## The short answer

- **CarPlay (Savannah's and Connor's iPhones):** Apple has to say yes first. Only Kara can ask, with a form. There is no promised time: some people write of about four weeks, others of many months with no answer. Nothing we do here can hurry it, so it is worth asking early.
- **Android Auto (Kara's Samsung):** nobody has to say yes for a test. But the app **must come from Google Play's private test**. The copy Kara downloads now will never show on the car's screen.
- **Both** only let an app show its own map if it gives turn-by-turn directions. Ours does in a test build. They aren't in the versions people have yet.

## What only Kara can do

| # | What | When | How long |
|---|---|---|---|
| 1 | **Send Apple's form.** The words are ready in `CARPLAY_REQUEST.md`. It has to be the account's owner, which is Kara. It also means agreeing to Apple's CarPlay terms: read them first | **Not yet.** When Kara has done a real drive with our directions and says yes, and there is a real picture of our map on a practice car screen | 15 min |
| 2 | **Look for Apple's answer** in the email, and on Apple's developer site: Certificates, Identifiers & Profiles › Identifiers › our app › Capability Requests › Status | Every week or so | 1 min |
| 3 | **Once Apple says yes:** same place, Capabilities tab, switch CarPlay on, Save | After the yes | 3 min |
| 4 | **Google Play's private (internal) test:** the permanent signing key, then the app put in it. It is the same step the Play launch already needs (`LAUNCH_CHECKLIST.md`, `RELEASE_SIGNING.md`) | Before Android Auto can be tried in a real car | See those pages |
| 5 | **Say yes to directions** in the version people have | Before either | |

**Before number 4, Kara's trips must be safe.** A Play copy only goes over the top of today's copy if the signatures are made to match; otherwise the old one has to come off first, and the trips on the phone go with it. `RELEASE_SIGNING.md` has the safe way. Don't take the app off the phone to try this.

## The questions, settled

**Who may send Apple's request?** The Account Holder only.[A1] Kara's account is in her own name, so that is Kara.

**What does the form ask?** Apple lists three things: information about your organisation, the type of app, and agreeing to the terms.[A2] The form itself is behind Kara's sign-in, so we couldn't see it. A developer who filled it in (August 2025) says it also asks for pictures;[A5] another names two boxes, "Tell us about your app" and "CarPlay features" (only seen in a search summary). **If the form asks something else, send us the words.**

**How long do people wait?** Apple gives no time. What developers write on Apple's forum:
- about 4 weeks, approved (search summary only);
- over 4 months, no answer (2023);[A6]
- asked in August 2025 and twice more, still nothing in June 2026;[A4]
- "a couple years now without much luck" (August 2025).[A5]

People who get a quick yes seldom write about it, so the real picture may be kinder. In the third case an Apple engineer's advice was to be sure the app really has active turn-by-turn directions, and to ask under the right type.[A4] So that is what our words say first.

**Does CarPlay work in TestFlight?** Yes, once Apple has said yes and our signing file carries the permission. Apple's rule is about the permission in the app's provisioning profile, not about the App Store.[A2] One small developer's public notes show exactly this path: yes from Apple on 3 December, TestFlight build on the 4th and 5th, "Owner tested CarPlay and confirms it works" on the 12th.[O1] Apple can limit a permission to some kinds of build,[A3] so we check that ours covers TestFlight when it comes. Before the yes, a TestFlight version can't have it at all.

**Can only some people have it?** No. "You cannot selectively show or hide CarPlay for certain people."[A7] Once it's in a TestFlight version, every tester sees it.

**Can an app outside Google Play show on Android Auto?** No, not in a real car. Google: it must come "from a trusted source such as Google Play", and the "unknown sources" switch "doesn't apply to apps built using the Android for Cars App Library".[G1] Ours has to use that library to draw a map. There are tricks online that pretend an app came from Play. We won't use them.

**So is Play's internal test needed?** Yes, or Play's "internal app sharing", which is also in Play Console. Google does **no car check** on either.[G2] The car check starts at the closed test (it tells you, but doesn't stop you) and can stop an open test or a public launch.[G2]

## What they demand, and where we stand

✅ we have it · 🟡 partly · 🔨 to build · ❓ not ours to decide

### Apple[A7]

| Rule | Us |
|---|---|
| Turn-by-turn directions with upcoming turns | 🟡 run 124: the practice Samsung passed all of it. On the practice iPhone every step of the directions passed; the walkthrough was marked failed at its last check, for a 33 second hole in the recorded trip. The phone's own log shows the Mac gave it no new position for 32.6 seconds just then, and the check now measures that. Off in the versions people have; **no drive on a real phone yet** |
| The CarPlay app must be "designed primarily" for directions | ❓ The app is first of all a map of where you've been. On the car's screen it will be directions and our map only. Apple judges |
| The map is only a map: no words, buttons or panels drawn on it | 🔨 no photos, no cards, no sky over it |
| Next turn, lists and buttons use Apple's own shapes | 🔨 |
| A button to move the map, for cars without a touch screen | 🔨 |
| Stop at once if the car's own directions start | 🔨 |
| Voice over the car's radio, and silent in a phone call | 🔨 half: it lowers music now, but doesn't ask about calls |
| Everything works without touching the phone, and it never says "pick up your phone" | 🔨 includes "turn on location" and "no route yet" |
| Works while the iPhone is locked, and when the car opens the app first | 🔨 the one to test hardest |
| Light and dark, and every size of screen from 748 × 456 | 🔨 |
| No social networking, messages or games | ✅ none will be there: no Feed, people, photos |
| A map suitable for each country | ❓ Australia first |

### Google, to be allowed in the Play Store[G3]

| Rule | Us |
|---|---|
| NF-1 turn-by-turn directions | 🟡 as above |
| NF-2 only map on the map; turns, lanes and arrival time in Google's own card | 🔨 |
| NF-3, NF-4 each turn also as a car notification and to the screen behind the wheel | 🔨 |
| NF-5 be quiet when another app is giving directions | 🔨 |
| NF-6, VC-1 take "navigate to …" from other apps and from Google's voice | 🔨 |
| NF-7 a pretend drive, for Google's checker | 🔨 we already have pretend drives for testing |
| MR-1 light and dark when the car asks | 🔨 |
| DD-1 directions only on the directions sound channel | ☑️ `modules/rlt-voice` speaks as guidance and asks for the rest to be turned down; not heard in a car yet |
| Buttons answer in 2 seconds; opens, and fills, in 10 | 🔨 a first route can be slower than that with no roads saved: it must say so and keep drawing |
| SA-1 no animations | 🔨 the map may follow the car; nothing dances. The little figure stands still |
| No scrolling words, no adverts | ✅ |

A few of these can wait for the public launch, because the internal test has no car check. NF-5, DD-1 and the speed ones can't: they are about somebody driving.

**Lanes:** we have no lane information, so none are shown.

## What will be on the screen first

Our map following the car, day or night, with the streets turning gold behind it. The next turn, how far, when you get there. Recent places, My Pins, and Home and Work if saved on that phone. End. The trip keeps recording exactly as it does now.

**Never there:** family or anyone's position, shared places, photos, the Feed, notes, steps, typing. A list a passenger could read starts one press in, not on the first screen.

## How to build it: our own small part

| | Our own module | `@iternio/react-native-auto-play` 0.14.5 | `@g4rb4g3/react-native-carplay` 2.7.22 |
|---|---|---|---|
| Licence | ours | MIT | MIT |
| Our versions (React Native 0.88, new architecture) | yes | yes: needs 0.88 or newer | **no**: says 0.74, 0.76 or 0.79. Same author now works on the other one |
| Looked after | by us | very: from a company whose own app is a car navigation app. Changes weekly, still 0.x | last released December 2025 |
| Xcode | 26, as today | **27 only** | |
| How the phone's own app starts | untouched | **takes it over**, for everybody, in a car or not | |
| Adds to the app | car parts only | also the microphone permission, fuel, distance and speed permissions, Google sign-in, another native toolkit | |
| Config plugin for Expo | ours | none in the package (`app.plugin.js` is listed but not there) | |

**Chosen: our own**, for three reasons:

1. **It can be tested.** From Xcode 27 Apple took CarPlay out of the pretend iPhone; it needs a real one on a cable.[A8][A9] We have no Mac. GitHub's Xcode 26.6 machines may still open the old CarPlay window ("partially broken", one developer says[A9]), and that library can't be built with Xcode 26.
2. **Off means off.** That library changes how the app opens on every iPhone. Ours adds one more screen beside it, and with the switch off none of it is in the app.
3. **It is small.** One map, one turn card, one list, one End button.

What the library knows is worth reading, and its licence lets us use pieces with its notice kept. Most of all: **on Samsung phones the system stops drawing for an app that is open but out of sight, and a React Native screen on the car stays white.** They needed a special fix for it. Kara's phone is a Samsung.

If Apple brings simulators back, or ours turns out bigger than expected, look at it again.

### For whoever builds it

- **The map:** the native MapLibre view straight in CarPlay's window (`CPWindow`) and in a `Presentation` on Android's car surface, not a React Native screen. Same MapLibre already in the app, same style, colours and lamp pictures. Two reasons: the Samsung one above, and `MLRNMapView` stops drawing when the phone's app is not in front (`onHostPause`), which is most of a drive.
- **The look:** `GuideMap.tsx` has its layers inside the component. Move them into one list that the phone and the car both read, so they can't drift apart.
- **The brain:** `services/guidance.ts` is already one trip, outside any page, and hears the recording's positions with the screen off. The car only listens to it and presses the same `startGuidance` and `endGuidance`. No second route, position watch or voice.
- **Switch:** `EXPO_PUBLIC_CAR=1`, and only where `NAVIGATION` is on. The config plugin adds the scene, the entitlement `com.apple.developer.carplay-maps`, the app's own file for the car and the two maps only then (`plugins/withCar.js`, `plugins/car/`); Android's service and its two permissions come next, the same way. Off, it hands the settings back untouched: the iPhone project made with the switch off is the same, file for file, as the one made without the plugin at all (only Xcode's random numbers differ), and so is the stores'. `carSwitch.test.ts` keeps it so.
- **Signing:** with the entitlement in but not granted, a real iPhone build can't be signed. So `EXPO_PUBLIC_CAR` may not appear in ios.yml until Apple's yes (the test says so), and a store build leaves the car out even if it does. A simulator build is signed without Apple's profile. That it opens in the CarPlay window that way is what others report, not what Apple writes ("requires a provisioning profile"[A7]), so the first run is there to find out.
- **Directions are off in every store-type build** (`NAVIGATION = !STORE && …`), and TestFlight's is one. That has to change, by Kara's yes, before CarPlay means anything for Savannah or Connor.
- **Xcode 27:** uploads must use it from April 2027 (Apple's ITMS-90725 notice). After that the practice window and the real build are made by two different Xcodes, and CarPlay checks need a real iPhone.
- **Android practice:** the car emulator (Android Automotive, an image **without** Play) runs the library without a Play install, but needs its own variant with `app-automotive` and `CarAppActivity`. Google's Desktop Head Unit is closer to Android Auto, but wants a phone signed in to Play with Android Auto up to date, and its page doesn't say whether it shows a sideloaded library app. Settle in step 6.

- **Practice iPhone:** a commit with `[car]` runs one job by itself (live-test.yml, `tools/live-test/car.sh`): makes its own copy of the app, opens the Simulator's CarPlay window from its menu, finds the app on the car's home page, presses it, and keeps pictures: driving, phone locked, phone opened beside it. `car.txt` says which it was: the map is there; the map isn't; the app wasn't listed; or the Mac showed no car screen, and then nothing is known about the app. The pictures are in the release `live-test-car-b<run>`.
- **The bare map knows nothing of a trip yet.** It is the phone's main map, day and night, with their own roads gold, following the phone's position, with closer, further out, move and back to the car. No directions, no list, no voice. The car can open it with the phone's page never started.

**The runs so far (128 to 148, 2 January):** on a practice iPhone with iOS 26.2 our map is on the car's screen, opened from the car's home page with the phone's own page never opened. It follows the car and turns with it, also with the phone locked. The plus, minus and back-to-the-car buttons work. By day it was all there in run 143: streets, names, parks and their own roads in gold. With no position it says so.

- **Run 148: the first map is right by night (streets, names, gold road, arrow, driving and locked), but the three openings after it showed our buttons over the car's own background.** The map was there as far as our app could tell: asked for, come, and drawn. Apple's own part (`CarPlayTemplateUIHost`) never put it on the screen. The iPhone's log shows why. Our practice run ended the app while the car was showing it; CarPlay started it again by itself, behind; and a screen made that way never gets Apple's line "Installing presentation view", which every good opening has (runs 131, 136, 143 and the first of 148). In 143 the car didn't start it by itself, so it didn't show.
  - **On a real drive** this needs the app to end while the car shows it: a crash, or the iPhone taking its memory back. Opening it normally isn't touched. Search results show somebody telling the same of their own app, Google Maps and 2GIS on iOS 26, with no answer, and only unplugging and plugging in again helping; the page itself couldn't be opened from here, so this is not checked.
  - **The practice run** now sends the car to its own home first, so "day", "lost" and "cut" are fair. They are **not run yet** that way, so nothing new is known about them. At its end it does the bad thing on purpose, and tries four ways back. None of them is in a real build: first it must show which one works.
  - **The first-opening page on the phone (06)** is right: the practice iPhone is a new one each time, and nobody had opened the app on it.
- **Asking again and the map library (`team/feel`).** When that is joined, the library keeps every lost request open and asks again by itself, and the car's two maps carry the tiles' own address. The car then only says "Waiting for the map", and doesn't give itself a new map, which would throw those requests away. It looks for the library's part by name, so both orders of joining work. It also no longer asks while the car isn't showing it. After joining, run `CAR_MAPS=write npx jest carMaps` only if that test is red.
- **By night that time there was no land, street or name, only the gold road** (run 143). It was not the night map. The app asked for the list of tiles, and that first request failed after 15 seconds on its secure connection (the iPhone's own log: -1200, "A TLS error caused the secure connection to fail"). The next two openings got every answer, and "lost" drew the same night map. But MapLibre tries again only after some kinds of failure, and not this one, so one bad moment of signal left the map empty for the whole drive. Now, while nothing of the map has come, the car asks again after 10 seconds, 20 more, then every 30, and after the second time says "Waiting for the map". **Not run yet.** The phone's own maps use the same MapLibre and have the same gap.
- **What the practice run itself had wrong in 143:** it couldn't read our small credit line on the day picture and called a good map missing; and it said the phone's page was opened, though the phone was locked and had refused. The two black phone pictures are that locked phone. Both are mended.
- **Run 136's flat blue was the sea at 0 north, 0 east.** Its colour is the map's water, not its land. The map was asked to follow before it had begun to draw, and MapLibre asks the phone for a position only while it draws. Now it is told to ask once the car's screen is in front, and again until the first position comes. Until then it shows where the phone last was. If the phone doesn't know that either, it shows the world from far up. If no position comes, Apple's own panel says "Finding where you are", or "Location is off".
- **Our buttons went away after a few seconds.** Apple hides its bar by itself, and hides map buttons with it unless told not to.[A10] They were there at 3 seconds and gone at 6. Now they stay.
- **The look:** the same map as the phone's main one, by day and the blue night, with their own roads gold in both. `carMaps.test.ts` makes the car's two maps from the phone's, so they can't drift. The roads come from one file in the app's own folder (`services/carRoads.ts`), written only in a build with the car in it and deleted with everything else. Not in it yet: walked streets, somebody's own choice of map, and their own vehicle.
- **On iOS 26.4 and 26.5 no map at all can be shown in the practice car,** and that is Apple's fault, proved in run 136 with the barest map there is, no buttons and nothing of ours over it. Apple's own process that draws the page (`CarPlayTemplateUIHost`) crashes: `-[CPSTemplateInstance vehicleSupportsDestinationSharing]: unrecognized selector`. Our run said 26.5 was good. It wasn't: the last picture was missing, and no picture was taken for a good answer. Now only our own credit line, read off the picture, counts.
- **For real cars:** not known. A real iPhone has its own copy of that Apple part, and every app with a map in CarPlay goes through it, so a fault like this should have been noticed there by now. That is a guess until our app has been in a real car on an iPhone with iOS 26.4 or later, which needs Apple's yes first. **Put it first on the list of things to check that day.**
- **How to run it:** `[car]` asks iOS 26.2 only. It also cuts the map's first request off on purpose (`08-cut`), to see it ask again, and writes down how every request was answered. `[car] [every ios]` asks 26.4 and 26.5 as well, about half an hour more, to see whether Apple has mended it.

## Sources (all opened on 2 January 2027 unless it says otherwise)

- [A1] [Capability requests](https://developer.apple.com/help/account/capabilities/capability-requests/): "Required role: Account Holder"; where the status is
- [A2] [Preparing your iOS app for CarPlay development](https://developer.apple.com/documentation/carplay/preparing-your-ios-app-for-carplay-development) (the old address "requesting-carplay-entitlements" now shows this). The form: [developer.apple.com/contact/carplay](https://developer.apple.com/contact/carplay)
- [A3] [Provisioning with capabilities](https://developer.apple.com/help/account/reference/provisioning-with-managed-capabilities/)
- [A4] [Forum 835329](https://developer.apple.com/forums/thread/835329), with an Apple engineer's reply. It also says "you do not require any entitlement" for navigation, which goes against Apple's guide [A7]. We follow the guide
- [A5] [Forum 795410](https://developer.apple.com/forums/thread/795410) · [A6] [Forum 739023](https://developer.apple.com/forums/thread/739023)
- [A7] [CarPlay Developer Guide, October 2026](https://developer.apple.com/download/files/CarPlay-Developer-Guide.pdf): pages 5 to 7 (rules), 13 and 14 (permission), 30 (locked phone), 35 to 62 (navigation)
- [A8] [Testing your app in CarPlay Simulator](https://developer.apple.com/documentation/carplay/testing-your-app-in-carplay-simulator): "In iOS 27 and later, CarPlay development requires an iPhone connected to your Mac"
- [A9] [Forum 834440](https://developer.apple.com/forums/thread/834440): Apple staff, "we do not support CarPlay with simulators"; the Xcode 26.6 way round is a developer's
- [A10] [hidesButtonsWithNavigationBar](https://developer.apple.com/documentation/carplay/cpmaptemplate/hidesbuttonswithnavigationbar): "The default is true"
- [O1] [audiobookshelf-apple issue 739](https://github.com/djensenius/audiobookshelf-apple/issues/739): an audio app, not a navigation one
- [G1] [Test Android apps for cars](https://developer.android.com/training/cars/testing)
- [G2] [Distribute to cars](https://developer.android.com/training/cars/distribute): the table of which tests get a car check
- [G3] [Car app quality](https://developer.android.com/docs/quality-guidelines/car-app-quality?category=navigation) and [Build a navigation app](https://developer.android.com/training/cars/apps/navigation)
- Also: [Desktop Head Unit](https://developer.android.com/training/cars/testing/dhu), [car emulator](https://developer.android.com/training/cars/testing/emulator), GitHub's [macOS 26](https://github.com/actions/runner-images/blob/main/images/macos/macos-26-arm64-Readme.md) machines (Xcode 26.6, iPhones on iOS 26.5)

**Couldn't be opened from here:** Apple's form (needs Kara's sign-in), Google Play's help pages, Google's car design pages.
