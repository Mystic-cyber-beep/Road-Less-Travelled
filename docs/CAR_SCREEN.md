# Our map on the car's screen (CarPlay and Android Auto)

Written 2 January 2027. The rules were read that day on Apple's and Google's own pages (links at the end). **Nothing has been sent to Apple or Google, and nothing is built yet.** It will be off in every version until Kara says otherwise.

## The short answer

- **CarPlay (Savannah's and Connor's iPhones):** Apple has to say yes first. Only Kara can ask, with a form. There is no promised time: some people write of about four weeks, others of many months with no answer. Nothing we do here can hurry it, so it is worth asking early.
- **Android Auto (Kara's Samsung):** nobody has to say yes for a test. But the app **must come from Google Play's private test**. The copy Kara downloads now will never show on the car's screen.
- **Both** only let an app show its own map if it gives turn-by-turn directions. Ours does in a test build. They aren't in the versions people have yet.

## What only Kara can do

| # | What | When | How long |
|---|---|---|---|
| 1 | **Send Apple's form.** The words are ready in `CARPLAY_REQUEST.md`. It has to be the account's owner, which is Kara. It also means agreeing to Apple's CarPlay terms: read them first | When the practice iPhone passes its directions check, and there is a real picture of our map on a practice car screen | 15 min |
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
| Turn-by-turn directions with upcoming turns | 🟡 the practice Samsung passed; the practice iPhone failed some checks, since mended, and a clean run isn't written down. Off in the versions people have; **never yet on a real road** |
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
| DD-1 directions only on the directions sound channel | 🔨 today's voice talks over the music on Android; the car needs a small voice of our own |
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
- **Switch:** `EXPO_PUBLIC_CAR=1`, and only where `NAVIGATION` is on. The config plugin adds the scene, the entitlement `com.apple.developer.carplay-maps`, the Android service, `NAVIGATION_TEMPLATES` and `ACCESS_SURFACE` only then, and the module is left out otherwise (as `withWorkCalendar` does). A test compares the made files, off against today.
- **Signing:** with the entitlement in but not granted, a real iPhone build can't be signed. So ios.yml must refuse `EXPO_PUBLIC_CAR` until Apple's yes. A simulator build is signed without Apple's profile. That it opens in the CarPlay window that way is what others report, not what Apple writes ("requires a provisioning profile"[A7]), so the first run is there to find out.
- **Directions are off in every store-type build** (`NAVIGATION = !STORE && …`), and TestFlight's is one. That has to change, by Kara's yes, before CarPlay means anything for Savannah or Connor.
- **Xcode 27:** uploads must use it from April 2027 (Apple's ITMS-90725 notice). After that the practice window and the real build are made by two different Xcodes, and CarPlay checks need a real iPhone.
- **Android practice:** the car emulator (Android Automotive, an image **without** Play) runs the library without a Play install, but needs its own variant with `app-automotive` and `CarAppActivity`. Google's Desktop Head Unit is closer to Android Auto, but wants a phone signed in to Play with Android Auto up to date, and its page doesn't say whether it shows a sideloaded library app. Settle in step 6.

None of this has been compiled. It comes from reading Apple's guide, Google's pages, our code and the library's.

## Sources (all opened on 2 January 2027 unless it says otherwise)

- [A1] [Capability requests](https://developer.apple.com/help/account/capabilities/capability-requests/): "Required role: Account Holder"; where the status is
- [A2] [Preparing your iOS app for CarPlay development](https://developer.apple.com/documentation/carplay/preparing-your-ios-app-for-carplay-development) (the old address "requesting-carplay-entitlements" now shows this). The form: [developer.apple.com/contact/carplay](https://developer.apple.com/contact/carplay)
- [A3] [Provisioning with capabilities](https://developer.apple.com/help/account/reference/provisioning-with-managed-capabilities/)
- [A4] [Forum 835329](https://developer.apple.com/forums/thread/835329), with an Apple engineer's reply. It also says "you do not require any entitlement" for navigation, which goes against Apple's guide [A7]. We follow the guide
- [A5] [Forum 795410](https://developer.apple.com/forums/thread/795410) · [A6] [Forum 739023](https://developer.apple.com/forums/thread/739023)
- [A7] [CarPlay Developer Guide, October 2026](https://developer.apple.com/download/files/CarPlay-Developer-Guide.pdf): pages 5 to 7 (rules), 13 and 14 (permission), 30 (locked phone), 35 to 62 (navigation)
- [A8] [Testing your app in CarPlay Simulator](https://developer.apple.com/documentation/carplay/testing-your-app-in-carplay-simulator): "In iOS 27 and later, CarPlay development requires an iPhone connected to your Mac"
- [A9] [Forum 834440](https://developer.apple.com/forums/thread/834440): Apple staff, "we do not support CarPlay with simulators"; the Xcode 26.6 way round is a developer's
- [O1] [audiobookshelf-apple issue 739](https://github.com/djensenius/audiobookshelf-apple/issues/739): an audio app, not a navigation one
- [G1] [Test Android apps for cars](https://developer.android.com/training/cars/testing)
- [G2] [Distribute to cars](https://developer.android.com/training/cars/distribute): the table of which tests get a car check
- [G3] [Car app quality](https://developer.android.com/docs/quality-guidelines/car-app-quality?category=navigation) and [Build a navigation app](https://developer.android.com/training/cars/apps/navigation)
- Also: [Desktop Head Unit](https://developer.android.com/training/cars/testing/dhu), [car emulator](https://developer.android.com/training/cars/testing/emulator), GitHub's [macOS 26](https://github.com/actions/runner-images/blob/main/images/macos/macos-26-arm64-Readme.md) machines (Xcode 26.6, iPhones on iOS 26.5)

**Couldn't be opened from here:** Apple's form (needs Kara's sign-in), Google Play's help pages, Google's car design pages.
