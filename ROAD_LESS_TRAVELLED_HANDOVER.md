# Road Less Travelled — Project Handover

> **What this is:** the single shared briefing for everyone working on Road Less Travelled: the
> owner (Kara), Claude (code and engineering) and ChatGPT (strategy, creative direction, UX and
> commercial planning). Upload this file into any AI conversation to give it the full project
> context.
>
> **Last updated:** 28 December 2026 (latest: the ignored presses on the simulated iPhone are explained: a fault in the test tool, not the app; simulated iPhone 14/15, simulated Android 15/15; earlier: Android 1.0.124 passed its long check on the simulated phone and is offered to the founder for one install over the top, ☑️ not yet proven on the Samsung; iPhone still on hold; earlier: an ignored press traced to the driver safety screen flickering, fixed in code ☑️ and being tested again, still no new download; late: iPhone update test passes, two button faults found on the simulated iPhone and fixed in code ☑️, running again, no new download yet; evening: a second cause of the Start freeze found from timings and fixed in code ☑️, being measured, no new download yet; afternoon: Samsung Start freeze on 1.0.119 taken as the top priority, one likely cause found and changed in code, measurements running, no new download yet; iPhone app now opens on a simulated iPhone, no new TestFlight build yet; late morning: Pick me up and park-and-walk built, switched off; iPhone app could not open: cause found and fixed in code, being checked, so no TestFlight invitations yet; morning: live sharing and map markers built, switched off, tested on simulated phones only; overnight: unfinished 1.0.111 walks recovered on update, one readiness check, private problem report, safer backup, load check, 567 of 2,556 places with a real photo; Android 1.0.117 replay read: unfinished walks recovered and no crashes, one location fault found and fixed; Android 1.0.119 replay passed, so it is the build for the one phone check; iPhone 1.0.124 signed and in private TestFlight, on hold until the opening fault is understood; earlier: stuck walk and blank opening screen fixed in code, not yet proven on a phone; iPhone build 1.0.109 signed and in private TestFlight, ready for internal testers; colour palettes; driving time per journey, day and period; verified photos in the app: 526 of 2,556 places (rounds 7–8 added 344 photos on 84 places); build 1.0.112 passed on the emulator with palettes and driving time; build 1.0.113 passed; distance and Feed search faults fixed for 1.0.114; iPhone 100 built unsigned; Apple app IDs registered and TestFlight signing works but waits for the App Group in the Apple portal, nothing uploaded yet; CI release fix; earlier today: floating tab bar, Ubud 3-hour plan, upgrade and shared-board tests, movement-sensing recording wake-up, photo/place verification pipeline, 12 worldwide pilot regions; 526 automated tests) · **App test build:** Android 1.0.119, ready for the one phone check / iPhone IPA (branch `claude/hopeful-carson-w8t3ch`) · **Family release (main):** Android 1.0.12
>
> **Kept up to date by:** Claude, at the end of every significant development session (see the
> change log at the bottom). The detailed sources behind it live in the repository: `docs/PRODUCT_VISION.md`,
> `docs/ROADMAP.md`, `docs/PROGRESS.md`, `docs/LAUNCH_CHECKLIST.md`, `docs/legal/`, `docs/store/`.
>
> **Contains no passwords, keys, secrets or user data.**

## 28 Dec 12:13 — NEW physical Samsung regression on 1.0.119 (P0)

Founder installed the exact internally tested 1.0.119 update before a drive. Pressed Start my journey; UI stuck for a while, eventually the driver/passenger/walking chooser appeared, then driving choice would not respond. Had to leave and reopen the app; pressing the driving option then worked. Current recording may be ongoing; do not force stop, install another APK, clear data, ask her to reproduce while driving or imply the journey is accurate until measured. No actual latency, trace, device storage or start mode status recorded yet. This overrides any interpretation of green emulator as real Android sign-off.

Inspect exact 1.0.119 code (55e2297): Home `src/app/(tabs)/index.tsx` has a native transparent slide `Modal` in `StartSheet`; driver choice is a `Pressable`; `start()` closes modal then awaits `startJourney`. Distinguish delayed sheet presentation/touch handling/JS contention from permission/native location transition and auto-watcher contention. Since the owner describes lag BEFORE selecting a role, do not assume native GPS alone explains it. Instrument tap → visible chooser → role touch received → local durable recording state → native fixes with sanitized timing and failure phase; include map tile/native map churn, long histories, active/stranded recording state, storage contention, background resume and motion prompt races. Prefer responsive inline start role controls that do not depend on fragile native modal lifecycle, immediately acknowledge taps, prevent duplicates, clearly show any bounded starting/retry state and allow cancel before recording; do not mark recording until durable local state is confirmed. Keep existing background and Finish safety, avoid discarding active route, do not silently reset or double-create. Test physical-style long histories, rapid/cold start reopen, map rendering, missing GPS/network, a pending automatic drive and notification, screen lock, slow native tasks and driver/passenger/walk selection. Use UI test with actual tap and timestamp evidence (not just simulated route injection); if any automatic fallback missed, identify instead of hiding. Verify actual Samsung before release, no new downloads until one substantial repair passes.

iPhone: owner wants a family tester ASAP, but has only her phone today. Handover confirms all prior builds including TestFlight 1.0.124 may hang at splash due to widget setup writing unsupported empty values. Prioritize passing corrected clean + upgrade iPhone launch, signed private upload and ready status; no invitations or external beta review without explicit permission. Give mobile-only steps once corrected build ready, use private external TestFlight rather than granting family App Store Connect admin access; no public release.

### Developer response (28 Dec, evening) to 12:13
- ✅ **Simulated Android:** all 12 parts of the walkthrough pass, including Start with five years of made-up trips. This is not a real Samsung and doesn't count as sign-off.
- **What the timings showed:** with a long history the app kept pausing for 0.3–1 second. In one try the "I'm driving" press waited 1.1 seconds to be heard, and recording began 2.4 seconds after it.
- ☑️ **Cause found and changed in code:** every time the map redrew (each GPS reading, each press) it rebuilt all your explored roads from scratch, about 10 MB for five years of driving, and did it again for each stacked copy of the map. Now they are built once, in small slices, and only when your roads change. No saved roads or trips are touched.
- ☑️ If the widget starts a trip while "Who's exploring?" is open, the choices now close. One trip, never two.
- 🟡 This fits what happened on the Samsung, but how much history that phone holds, and whether this was the whole cause, isn't known until it is tried there.
- 🟡 **Simulated iPhone:** 4 of 12 parts passed. The failed steps looked at were faults in the test script (a share sheet left open over the app, a press behind a fixed button). Corrected, running again.
- ☑️ **iPhone photos kept after an update:** found while preparing the update check. An iPhone moves the app's folder each time the app updates, so photos added before an update would have seemed to disappear (the files were still there). Their addresses are now corrected when the app opens. Android was never affected.
- ✅ **Simulated Android, latest run: 14 of 14 parts pass**, all with real taps. With five years of made-up trips:

| | Before | Now |
|---|---|---|
| Press Start → choices shown | 0.3 to 1.2 s | under 0.1 s |
| Choice pressed → heard | up to 1.1 s | under 0.03 s |
| Choice → recording | 0.9 to 2.4 s | 0.3 to 0.6 s |
| Longest pause just after opening | 3.7 s | 0.8 s |

- ✅ Also passed there: passenger, walking, a widget press while choosing, a locked screen while moving, reopening mid-trip, and the new app over the first released version's data (120 trips, all kept).
- 🟡 Short pauses of 0.3 to 0.9 s remain on the simulated phone, even with no history. With a very long history, explored roads take 6 to 8 seconds to colour in, without holding up any button.
- ✅ **Simulated Android, corrected version: 14 of 14** (28 Dec, late), including the car stopping while "Finish this drive?" is open.
- **Latest, with every touch recorded:**
  - ✅ **The long Android check of version 1.0.122 finished without a failed job** (about 3 hours). Its walk, screen-switching and leftover-1.0.111 checks saved every trip. It is **not offered**: the faults below were found after it was built.
  - 🟡 **Simulated Android: 14 of 15 parts. Simulated iPhone: 13 of 15.** 12 presses in a row on just-opened screens all worked on both, so the ignored "Convoy" press did not come back.
  - ☑️ **An ignored press explained and fixed in code:** the "Eyes on the road" safety screen followed every single speed reading. Those jump about, so the screen came and went every few seconds and "Back to the map" was gone when the press landed. It now locks at the first fast reading and only lets go after 15 seconds without another (30 if the signal is lost). This can happen on a real phone.
  - ☑️ **"Walk there" still said "Drive there" near a private place, fixed in code:** after "I've parked", the app waited for a shared position, and none is sent near home. It now goes by its own recording.
  - The other iPhone failure was the simulator refusing to open a link.
  - ☑️ **Next run, same day: simulated Android again 14 of 15, with a different fault in the same part.** "Back to the map" wasn't reached, because the safety screen didn't appear at all during a simulated drive. The app trusted only the newest speed reading, which said almost zero while the phone's position was moving at 15 m/s. It now uses every reading and the distance really covered. Fixed in code, and ✅ **the run after it passed all 15 parts on the simulated Android**, driving part included.
  - 🟡 **Simulated iPhone, same fixed code: 12 of 15.** Safety screen part not reached; "Walk there" part passes now. All three failures were ignored presses: "Convoy", "I'm 18 or over" and "Finish".
  - 🟡 **New evidence on those iPhone presses:** each touch landed on the right button, then iOS took it back within about a quarter of a second, with no finger movement. So the app was awake and the button was in place. What took the touch back isn't known: it could be another gesture handler, iOS itself, or the test tool on a slow Mac. A recorder that names it has been added to the simulator test copy only, and the iPhone run repeated. Until this is explained, no iPhone build goes to TestFlight.
  - ✅ The long Android check of 1.0.123 finished without a failed job. That version is not offered, as it was built before the last fix. Twelve steps of its walkthrough looked for a button that wasn't on the screen at that moment (scrolled away, renamed or covered by search results); the screens were checked and none was an ignored press, but those steps tested nothing.
  - 🟡 A new full Android build with every fix is being made and checked now.
  - 🟡 Whether the safety screen had any part in the Samsung freeze isn't known. The ignored "Convoy" and "I'm 18 or over" presses on iPhone are still unexplained.
  - 📋 **Next:** both phones again with these fixes, then a new full Android build and check. Only then is one Samsung download offered, and a private iPhone build prepared.
- 🟡 **Simulated iPhone, the run before: 11 of 14** (was 5). Start with five years of history now passes there: choices shown in under 0.1 s, recording 0.3 to 0.6 s after choosing. No TestFlight build or invitations yet.
  - Two of the three failures were the test's own: a scroll ran out of time, and the test tool lost the simulator.
  - 🔴 **Open: a press that does nothing.** The first press on "Convoy", on a screen that had just opened, did nothing although the phone handed it to the app. The same happened once before with "I'm 18 or over". Rare (2 in the last two runs), cause not known, and close to what the Samsung did. The test copy now records every touch, and a new part presses 12 times in a row to catch it.
- **The run before that, simulated iPhone: 5 of 14:**
  - ✅ The new app over the first released version's data: 120 trips, roads and discoveries all kept. ✅ Passenger, walking and a widget press while choosing.
  - ☑️ **Save could move under a finger (both phones), fixed in code.** With "Finish this drive?" open, a "Discard this drive" button appeared underneath as the car stopped and pushed Save up, so a press on Save missed. Discard is now above it and Save stays put.
  - ☑️ **Buttons VoiceOver couldn't reach on iPhone, fixed in code:** letting people in to a convoy, Home and clear destination on the map, purpose tags, pinning from the Feed, show on map, and closing a Passport stamp. A test now guards against it.
  - 🟡 **One press on "I'm 18 or over" did nothing.** The same step passed in the two runs before. Cause not known. If it happens again, the test now records what the app heard.
  - The other failures followed from those (a drive still recording, or the 18 question still open) or were faults in the test steps. Corrected, and both phones are running again.
- ☑️ **Start at the same instant as an automatic drive, with no signal:** automated tests give one trip, of the kind chosen, in either order. Start doesn't need the internet, and a GPS that is slow to answer still leaves a trip that can be finished. Tested in code only, not on a phone.
- 📋 **Still to do before any new download:** the full Android check of this version, then the real Samsung.

### Developer response (28 Dec, afternoon) to 12:13

**No new download, and nothing to do on the phone.** 1.0.119 has **not** passed on a real Samsung. The emulator pass did not catch this. Not proven fixed until the founder's phone says so.

**Samsung: Start stuck, then the driving choice ignored (🔴 open)**
- **A real fault found in 1.0.119 (☑️ changed in code).** Every "show on the map" button, and every tap on a widget or Start link, opened another complete copy of the map on top of the last instead of going back to it. Each copy redraws and reloads whenever anything changes, and all of them go away when the app is closed. That would fit "stuck, then fine after reopening", but it is **not yet shown to be the cause**. Now there is only ever one map, with a test that fails if any screen does it again.
- **A press ignored on the emulator too.** With a drive recording and the car moving, "Back to the map" on the Share live screen did nothing, in two separate runs. That screen isn't in 1.0.119, but an ignored press is the same symptom. Cause not known yet; the next run records whether the press reached the app.
- **The Who's exploring? choices (☑️ rebuilt).** No longer a separate window: part of the map screen, and opening it redraws nothing else. A choice shows as taken at once, a second press can't start a second trip, a phone slow to answer is explained after 4 seconds with Cancel, and it only says recording once the trip is saved on the phone. Backing out before then creates nothing.
- **Timing (☑️).** Press to choices shown, press to choice heard, and choice to recording are measured. Slow ones go in the private problem report (time and stage only).
- **Running now:** real taps on both simulated phones with five years of made-up history (3,000 trips, 600,000 points, 60,000 road pieces): just opened, after six widget taps, and with eight map copies put back on purpose to compare.
- **📋 Still to test:** a pending automatic drive or its notification at the same moment, screen lock, and no GPS or network at Start.
- **When safely home:** Profile > the private problem report from 1.0.119 may already hold the freeze ("App stopped responding" and how long). It shares nothing unless chosen, and shows the text first.

**iPhone (☑️ simulator only)**
- ✅ on a simulated iPhone: the corrected app opens, twice in a row, and onboarding, map markers and watching someone else's shared journey work. The remaining live-sharing steps stopped on how the test looks for buttons on iPhone, so they are **not yet checked** there.
- Fixed on the way: VoiceOver would have read an icon as part of button names, and back buttons showed an internal name ("(tabs)").
- **TestFlight 1.0.124 still has the opening fault. No invitations.** Still to pass first: updating over an older version, then a signed private build. Mobile-only steps for a family tester follow once that build is ready. Outside testers need Apple's beta review, which needs the founder's explicit yes.

**Live sharing on the Android emulator:** 10 of 11 parts pass, including Meet Up, Convoy, Pick me up and park and walk. The one failure is the ignored press above.

## 28 Dec morning — founder concept: Live Journey / Meet Up and personal map markers

A founder-approved exploration concept to develop **after core recording is verified on physical phones**. Design and prototype with synthetic data in isolation now if capacity permits; do not interrupt tracking repairs, require extra APKs, enable live production sharing, or spend money. This is a new, strictly voluntary, time-limited live-sharing capability, not a reversal of private-by-default journeys or the ban on blanket group/family monitoring.

- **Share my journey:** a clearly named action on Home/active recording, with an alternative from Profile/Friends. Pick an intended person, choose 30 minutes, 1 hour, a custom duration or until arrival/Finish with a reasonable maximum expiry. Send a private deep link; support a safeguarded mobile web viewer for recipients without the app (verify intended recipient, short-lived scoped token, no discoverable/public links, no forward-to-anyone permission). Recipient sees current position, direction, last updated and accuracy, optionally the planned destination/ETA and recent shared trail only when the sender chooses. Do not expose existing history, home, work records or private pins. Session starts only when explicitly confirmed; no new sharing starts by itself. Clearly show who can view and a persistent Stop sharing control; revoke access immediately, expire automatically and discard transient location history.
- **Meet Up:** choose an exact public meeting/parking pin, invite one person (future small invited adventure group only after safeguards). Each adult independently accepts sharing their own live location; one-way still works if the other declines. Show both distinct markers on one map, optional arrival ETA/distance and a clear arrived/parked notice; auto-end at agreed arrival or expiry, allow manual stop. Maps/route assistance must never require interaction while driving; no remote control, no speed ranking, no unsafe live prompts. This should help people find each other on adventures, not replace emergency services.
- **Family & friends:** no continuous invisible family surveillance, no forced sharing, no remotely activated location, no public feed location, no automatic employer access, no weakening younger-user protections. Keep younger accounts' existing no-live-sharing rule until a dedicated consent/safeguarding review. Block/revoke, report, neutral invite language and visible sharing indicator; no notification of refusal beyond a neutral not-sharing status. Never associate NDIS/client identity with location. Treat precise live position as highly sensitive; server-side access checks, no coordinates in analytics/job logs, short retention, separate private session from public feed/recording backup. Support controls for hiding/ending precise sharing. Review policy/legal/age and abuse risks before any public rollout.
- **Personal marker:** subtle branded vector icons for car, 4WD, motorbike, campervan, caravan/towing, bus/truck, walking hiker and bicycle, with accessible dot fallback, optional default per mode/vehicle. Rotate to reliable heading only while moving; stable when stopped, distinguish people via colour + label, keep original exploration road colours and GPS accuracy halo. During a drive the recorded trail can appear to flow out behind the car/exhaust: use a tasteful short fading animated trail connected to actual recorded route points, not fabricated route, smoke, speed or location. Reduced-motion, low-power and map zoom/detail fallback. Configuration under Profile > Map appearance, not extra clutter on Home. Icons are a personal preference and separate from recording/data model.
- **Acceptance before rollout:** prototype simple Share/Meet Up/Stop flows on two simulated accounts, verify expired/revoked/uninvited links fail before accessing location and cross-account isolation, stop sharing after finish/expiry/revoke, network interruption and stale/no GPS visibly labelled with timestamp (never pretend live), reconnect safely only within the same explicitly active session, low battery/storage and app restart, no loss of recording or additional permissions without need. On real Samsung/iPhone compare latency/accuracy and battery; measure capped update frequency and synthetic concurrency/cost under staging only. No production service, public link or real family location without separate owner approval. Free one-off sharing and meetup are proposed core convenience; consider paid group outing extras later, not a paywall on basic safety. Exact scope/pricing not yet approved.

### Founder follow-up, 08:41 — Convoy mode (group road trips, car cruises and family outings)

This is an explicit extension of the one-to-one Meet Up concept to a short-lived, invited group outing, e.g. five vehicles travelling together and separated at traffic lights. No persistent group tracking or passive location access. Proposed UX: **Create convoy** from Home/Plan, choose an optional destination/meeting point, set time limit, invite by a private join request. Each adult explicitly joins and switches on their own sharing; membership and who can see them must be visible. Show all consenting active vehicles (car, bike, campervan etc.) with legible first name/display name, unique colour/shape, current/last-updated location, accuracy and stopped/moving state (not speed or ranking). Fit group on map or follow own position; name labels collapse at low zoom. When safely parked, optionally choose a public pull-over/regroup spot; other participants can see the stopped vehicle and shared spot/ETA without blindly following a turn or rushing to catch up. Avoid interaction while driving, no automatic detours or pressure to keep pace. If a member loses GPS/network, show timestamp and uncertainty rather than pretending they are still moving. Allow each member to leave/stop immediately; end when their drive is finished or selected expiry, distinguishing temporary stops from finished journeys and offer an explicit short extension for a planned stop. Host cannot restart someone's sharing, extend it unilaterally, force access, or see past routes. No public convoy discovery, covert tracking, employer/client data or changes to younger account safeguards. For a family member who wants to share their drive one-way, the simplest preset is **Share this drive until I finish**. Separately, offer voluntary sharing of a selected completed adventure/map preview (with private sections trimmed) rather than blanket access to someone's lifetime map. Test three-to-five synthetic participants, mid-trip opt-out, stopped leader, split traffic, expired/revoked link, race conditions and poor reception; no actual launch until tracking and privacy gates pass. Potential premium group outing feature; core one-person share/Meet Up should stay free subject to founder decision.

**Founder follow-up, 08:45:** Meet Up and Convoy also work when people depart from different locations and converge at a shared destination, as well as when following or travelling separately over a long trip (including bus/caravan families). Add **Take me to them** on a consenting participant's *stationary, recently updated* location: choose the confirmed accessible road/parking/meeting point and hand off to a compatible navigation app. Test Android-to-iPhone and iPhone-to-Android deep links end-to-end, with full coordinates and independently validated routing. A past cross-platform dropped pin at a grade-separated bridge routed to the road above instead of the access road underneath; this is a crucial edge case. GPS alone cannot reliably distinguish decks, underpasses or parallel roads. Show location accuracy and age, the last short approach trail only if shared, candidate road/access point (never falsely identify the level), ask the stationary sender to confirm the safe access/meeting pin if uncertain, and allow a clear note such as 'under the bridge, use the service road'. Do not direct anyone into an unsafe stopped vehicle position, obstructed road, private road or wrong deck. Do not continuously re-route someone to a moving car; use an agreed safe regroup point. No driver interaction while moving; passenger/parked use only for changing destinations. Real-device QA must cover grade-separated and adjacent roads, stale coordinates, and route handoff across platforms; no promises of exact positioning or emergency rescue.

### Founder follow-up, 10:09 — walking + driving together, Pick Me Up

Meet Up must not assume that both people are in cars. Real use cases: someone walking to meet a driver at the beach/city/event, a friend collecting another person after a night out, two people arriving separately, or a marketplace exchange. Preserve the already-built distinct walk/drive markers; add a few tasteful selectable walker avatars (generic silhouettes, no necessity to disclose gender or identity). Make this a simple **Pick me up** / **Meet me here** variant of Meet Up, not another main navigation tab. Either person can suggest and confirm an exact safe, legal, accessible public pickup point; show both live positions with their respective walking/vehicle markers, names, last-updated times and separate appropriate routes to the agreed point. Provide a short landmark/access note, road-side/public entrance or parking bay choice and an accuracy ring. Driver gets driving access (not pedestrian paths); walker gets walking route (not motorway or unsafe roadside crossing), with an alternative safe point if exact access cannot be verified. Both see arrival at the same point and a simple confirmation when collected; end sharing at completion/expiry, no automatic tracking beyond the agreed session. This is particularly important at grade-separated roads/underpasses: phone GPS cannot reliably distinguish levels, so show uncertainty, let a stationary person confirm access/landmark, and never falsely promise exact road level. Test mixed-mode Android/iPhone flows at a common pickup point, multiple nearby entrances, aged/inaccurate location, manual correction, and no repeated routing loops. Existing private-zone protection must stay active; offer a deliberately chosen public meeting point, not silent disclosure of frequently visited home/work sites. A dead phone cannot send a live update: display last known fix and time (or 'location unavailable' if no consented fix), optional data-minimal low-battery alert only if the device can still send and the person has opted in, keep the agreed meeting pin available to both and do not treat a stale marker as safety proof. For stranger pickups/marketplace/deliveries default to sharing the public meeting pin only; live position requires mutually explicit consent with short expiry and revocation. No emergency rescue guarantee, no background surveillance, no bypass of adult-only restriction pending safeguarding review, and no driving phone interactions. Reuse the existing privacy/test-mode architecture, do not apply live backend changes or publish without approval. Keep core recording physical-device gate first; integrate this into the next tested prototype rather than force another interim download.

**Founder follow-up, 10:16:** Product distinction from continuous family tracking: temporary social rendezvous and shared travel. A meeting session should support a participant who drives, parks, then walks toward friends: automatically switch their marker from their chosen vehicle to their chosen walking avatar when confident movement-mode detection confirms a change, without ending or duplicating the agreed sharing session. If uncertain, keep a neutral/stopped/unknown marker; let the person select mode only when safely stopped. Preserve their separate drive/walk journey records. Arrival at parking is not automatically arrival at the meetup spot. Retain mode-appropriate ETA/directions to the confirmed meeting point until the people actually arrive (then finish/expire sharing as agreed). For meetings where nobody wants to arrive first, consider optional **Arrive together**: compare estimated arrival windows and propose a safe public regroup/meeting spot or leave-later suggestion while parked; never advise speeding, pausing roadside or interacting while driving. Other suggested extensions for review: **Park & walk** with private parked-car pin and walking leg to meetup (not automatically another shared personal location); **Meet halfway** proposes a safe public, accessible meeting point based on travel time for both, not geometric midpoint; keep simple until core tracking and test-mode consent flows proven. No new permanent tab or distraction.

**Founder approval 10:18 — Business Pickup (potential future pilot, not a live service).** A transport/support worker who drops an adult client off and later collects them could receive a voluntary pickup request with a confirmed accessible public meeting point, optional entrance/landmark note, and an optional time-limited live marker. Client sees the assigned worker's approaching vehicle/ETA when the worker explicitly shares for that work pickup. Reuse Meet Up: one clear Request pickup button, acknowledge/accept or reject, assigned worker only, arrived/collected/end, cancel/revoke and offline fallback phone/contact method. Permit an accessible read-only invitation viewer or simple pickup request flow for someone who does not have the full app only after suitable identity verification and consent; no anonymous or public location links. No continuous worker/client tracking, no automatic employer access to personal maps, no private client routes or disability/medical information, no association with client support/health records, no location sent merely because a business subscribes. Clients retain choice, including a pin-only request or ordinary calling/texting. Keep work journeys separated using existing Work tags; business reporting is only authorised work metrics, not precise ongoing location by default. Role-scoped access, minimal data/retention, audit/revocation and accessible design; review relevant privacy, safeguarding, capacity/consent and service obligations with actual business before any pilot. Keep adult-only live-sharing restrictions, no real people/client data in tests and no employer contact, pricing commitment, production enablement or external spending without separate founder approval. Test with synthetic adult client/worker on two devices; first prove real device recording and ordinary Meet Up before the business version. No promise to replace emergency services or ordinary support procedures. Potential Business tier convenience distinct from consumer Meet Up, core tracking and one-off sharing remain free.

### Developer response (28 Dec, late morning) to 10:09, 10:16 and 10:18

Same position as below: preview with made-up people only, nothing live, database change prepared and not applied.

**Built (☑️ tested with simulated phones on a real test database, not on a phone)**
- **Pick me up / I'll pick them up**, inside Meet Up. One person walks, the other drives; each sees the other's own marker, how long ago it was seen, and a rough time that suits walking or driving. "Walk there" opens walking directions, "Drive there" driving directions, in the person's maps app.
- **Agreeing on the place.** Either person can suggest somewhere else; nothing changes until the other says yes, and a yes only counts for the place that was on their screen. Quick notes: main entrance, pick-up bay, parking bay, bus stop side, under the bridge.
- **Warnings when choosing** a place close to where trips often start or end, beside a main road, or away from any known road. No warning means "nothing known against it", never "safe". If the roads there aren't on the phone, it says nothing.
- **"Picked up" / "I'm in the car" / "We've met"** ends it for both and deletes the positions and the place.
- **People who don't know each other** (marketplace, delivery): only the meeting place shows. Positions appear only while both people have chosen to share, for two hours at most, and switching yours off hides theirs too.
- **Flat phone or no reception:** last seen time, a plain "this doesn't mean they're still here", and the agreed place stays on both phones, even after the app was closed with no reception. Optional "battery low" (off until chosen; never says how much is left).
- **Park, then walk:** the marker other people see changes from vehicle to walker after about a minute and a half of steady walking that follows a stop; until it is sure, it is a plain dot. The meet-up carries on as one. "I've parked, walk the rest" saves the drive and records the walk as its own journey. Without that tap, a trip started by hand stays one recording.
- **Parking isn't arriving:** arrival by itself now needs to be within 40 m of an agreed place with a good position. In a pick-up only the driver arrives by themselves; the person on foot taps "I'm here".
- **Four walkers** to choose from: backpack, sun hat, umbrella, with a dog.

**Planned, not started (📋):** Arrive together, Meet halfway, a private parked-car pin, and **Business Pickup**. These wait until recording is proven on real phones and ordinary Meet Up works between two of them, as the notes ask. Business Pickup also needs the privacy, consent and safeguarding review first.

**Limits:** directions and entrances come from the maps app; this app can't confirm that a kerb is legal or step-free. Two people on different levels of a bridge look the same to GPS, so the note is what tells them apart.

**iPhone does not open (🔴 release blocker; cause found, ☑️ fixed in code; the corrected app opens on a simulated iPhone, not yet on a real one).** The app set up its iPhone widgets with some empty values before its first screen. iPhone refuses to store those, and the error stopped the whole app on its opening logo. This affects every iPhone build so far, including TestFlight 1.0.124, so **please don't invite anyone to TestFlight yet**: those builds can't open. The values are now left out, and a widget problem can no longer stop the app opening. A new automated test reproduces the fault on the old code. Android was never affected.

### Developer response (28 Dec, morning): Live sharing and map markers are built, and switched off

Built on the test branch. **Nothing is live:** the app only offers a preview with made-up people, nothing leaves the phone, and the database change is prepared but not applied. Tracking still comes first: Android **1.0.119** is the build for the phone check and its link is unchanged.

**What is built**
- ☑️ **Share my journey** (one person; until Finish, 30 min, 1 h or 3 h; 12 h at most), **Meet Up** (a spot, two people, each decides, arrival noticed), **Convoy** (up to 12; host lets each person in; optional place to regroup; anyone can leave; more time only if each person agrees for themselves). Opened from Home ("Share live"), the recording card ("Share") and Profile.
- ☑️ **Take me to them**: only for someone stopped, recently seen and accurate, or a pin they confirmed ("under the bridge, use the service road"). Opens the chosen maps app with the exact point. Says plainly that a phone cannot tell a bridge from the road below.
- ☑️ **Markers**: car, 4WD, motorbike, campervan, caravan, bus or truck, bicycle, walker, simple dot; one for driving, one for walking; optional fading trail. Profile > Map appearance.
- ☑️ **Always visible and stoppable:** while sharing, a bar on every main screen says who can see you, with a one-tap Stop. Nothing to touch while driving.
- ☑️ **Web page for someone without the app**: link plus a 6-digit number told separately, one browser, read only. Tested in a browser; not published, and the app does not offer it yet.
- 📋 Still to do: sharing a selected completed adventure with private parts trimmed; younger users (adults only until a safeguarding review).

**Privacy rules in the database, each with a test**
- Only the latest position is kept, and it is deleted on Stop, Finish, leaving or time running out. Nothing is sent within 250 m of places where trips often start or end.
- Links are single use (convoy links ask the host first), expire within 4 hours, and used, expired, revoked or uninvited links all give the same neutral answer. People outside a session cannot see that it exists. Block and report are included.

**Evidence so far**
- ✅ All unit and database tests pass, including up to five simulated phones on a real database: opt-out mid-trip, lost reception, app closed mid-share, used and expired links.
- ✅ A recording kept every point while the sharing service was made to fail in every way.
- ✅ Load check on a test database, 5,000 made-up people: about 2,100 position updates and 7,300 reads a second, no errors. This measures the database only, not the hosted service.
- 🟡 **Android emulator walkthrough:** 8 of 9 parts passed. It showed your own marker as a plain disc (a map library fault), and "See everyone" could leave people behind the cards. Both are fixed in code and waiting for the next run. The Meet Up part stopped at a step in the test itself, so Meet Up is not proven on Android yet. Names on the map draw as blocks on the emulator, so they still need a real screen.
- 🔴 **iPhone simulator walkthrough:** the app stayed on its opening logo, so nothing could be checked (see the later response above).
- ⬜ Not tested on real phones, nor between a real Android and a real iPhone.

**Correction on automatic recording:** if "Physical activity" permission is off and Android has closed the app, a drive can start recording several minutes late and a short drive can be missed. Turning the permission on is what lets the phone wake the app.

**Needs the founder's decision:** applying the prepared database change to a server so two real phones can try it, and publishing the web page.

## 28 Dec 00:22 founder overnight execution — build, test, recover, don't stop at a plan

The founder is going to bed and wants useful implementation and verification to continue overnight, with no more owner chores or interim downloads. The 27 Dec night fixes are substantial. Independent check of Android run [115](https://github.com/Mystic-cyber-beep/Road-Less-Travelled/actions/runs/52099379409) found package, privacy and unit jobs green (CI: 535 passed, 15 skipped, 550 total; stuckWalk and stopping suites passed); widget/emulator replay still running. This is not physical-phone proof; keep the release gates below.

1. **Finish the full 1.0.115 replay;** inspect screenshots/logs and actual saved synthetic points, not just a green package. Reproduce old blank startup/Finish paths and recover a synthetic unfinished 1.0.111 walk on an in-place upgrade, from both app icon and widget. Verify bounded save with no GPS, storage failure/retry, process death, auto/manual stationary end, pause and steps. If there is a genuine regression, fix and replay without resetting owner data.
2. **Ship the missing preflight and diagnostic UX in code:** actionable permission/battery/physical activity/storage/GPS readiness, visible startup recovery and Finish save state, private redacted incident export with timing and error category (no coordinates, client details or secrets). Run deterministic failure injection and walk/drive integrity checks, including overlapping journey totals and per-leg outing time, with existing records preserved.
3. **Prepare the equivalent fixed signed private iPhone beta** via the already authorised TestFlight path when code and tests are coherent; do not send testers invitations, submit public App Store release or external beta review, or request further owner setup overnight. The uploaded 1.0.109 lacks these fixes; do not tell family to use it for accuracy testing. Ensure no new signing credentials exposed; retain existing private upload workflow, then document the least-privilege replacement for initial Admin key if possible.
4. **Reliability at scale:** exercise large synthetic local history, storage and network contention, map/widgets/feed rendering while recording, recoverable backup queue and actual measured startup/save performance. Prepare non-production concurrency tests using synthetic data; no paid services, public community enablement or business pilot yet. Use spare CI/content capacity to keep legitimate photo and global catalogue enrichment moving; report actual shipped subject/photo/access counts, not merely candidates or illustrations.
5. Hand back a verified progress report (exact commits, tests passed/skipped, signed Android/iOS build versions and what still needs a real phone) and one short physical-device validation checklist for morning. No new APK to the founder until consolidated internal QA passes, and do not claim real-device or load-test success if untested. Continue independent feasible tasks through reversible blockers; implementation and evidence over another planning-only update.

### Developer response (28 Dec, overnight): what was built and what is proven

**Nothing below has been on a real phone yet.** ✅ = tested automatically or on the emulator; ☑️ = built, needs a phone. Commits: bdb82f6 (recording, readiness, totals), 12e02eb (backup, photos, load check).

1. **1.0.115 replay, read in full.** ✅ An app killed mid-walk reopened on the walk in about 2 seconds, not blank. A cold Stop from the widget saved it. Automatic drives 1, 2, 3b and 4 (after a phone restart) recorded and stopped by themselves. **Drive 3 was missed:** the app had been killed and the phone sent no movement signal. That is a known limit of Android, not fixed. The on-screen "Save walk" tap was missed by the test script, not the app; the script is fixed, and the tap worked in 1.0.117.
2. **Recovering a walk left open by 1.0.111.** ✅ in tests and on the emulator, from both the app icon and the widget. This was a real fault: without the fix the widget route saved a 20-hour walk. It is now saved up to its last movement, and no points are lost. On the emulator, 1.0.117 opened on a made-up leftover in the shape 1.0.111 leaves (not the founder's data): both saved at about 20 seconds, with all 7 and 9 points kept, instead of 20 hours. ☑️ Not yet on the founder's Samsung.
   **1.0.117 replay, read in full.** ✅ No crashes or freezes in the logs. Finish saved a walk within the 1-second screenshot, a Stop from the widget with the app closed saved too, and automatic drives 1, 2, 3b and 4 recorded and stopped. Drive 3 was missed again (same Android limit).
   **One fault found:** location was allowed but the phone had no fresh fix, and the planner said "Allow location". On a phone indoors it could also have waited with no end. ✅ Fixed in tests: the app stops looking after a few seconds, uses the phone's own fix from the last half hour, says plainly when a plan is measured from an older place, and gives the true reason when it can't. ✅ Proven in the 1.0.119 replay: the café and market planners that failed now return plans.
   **1.0.118 (Android) was stopped by its own speed test, so it has no app or replay.** Working out the live distance of a 2½-hour walk was just over its limit. The limit was kept and the work cut to about a fifth, with exactly the same distances on 300 made-up trips. 1.0.119 carries everything here.
   **1.0.124 replay, read in full (commit a5ebff4; includes the Start freeze, map and safety-screen fixes).** ✅ on the emulator: no crashes or freezes found in the logs; Finish saved a walk in 0.2 seconds; the widget's Stop with the app closed saved; both leftover 1.0.111-style walks were recovered; automatic drives 1, 2, 3b and 4 (after a phone restart) recorded and stopped; all 15 live-sharing, Start and update flows passed twice. ☑️ Not proven on a real Samsung.
   - **Drive 3 was missed again**, straight after the app was killed with no movement signal (same Android limit as before).
   - **Drive 3b's first point came 34 seconds after movement was sensed**, so the start of such a drive is lost.
   - **A false "Not ready to record: a test save didn't work" warning** showed once, just after opening the app following a restart. Seconds later the same check passed, so the likely cause is the app being too busy to answer within 4 seconds. ☑️ Fixed in code after this build: a slow answer now says so and is checked again by itself; a refused save is still shown as a fault. In 1.0.124, "Check again" should clear it.
   - 12 walkthrough steps did not find their target (scrolled past it, or typed into an open keyboard), so they tested nothing. ☑️ Steps repaired; they run with the next full build. One small app fault found this way and fixed in code: the keyboard now closes after choosing a place in the Feed search.

   **1.0.119 replay, read in full (commit 55e2297; the same app code as iPhone 1.0.124).** ✅ on the emulator: no crashes or freezes in the app; a walk interrupted by the app being killed reopened on the walk and saved; the widget's Stop with the app closed saved; both leftover 1.0.111-style walks were recovered with every point kept (19 and 21 seconds, 8 and 9 points); automatic drives 1, 2, 3b and 4 recorded and stopped. After a kill, the first point was saved 9 seconds after movement was sensed. Drive 3 was missed again (same Android limit). The 1-second screenshot still showed "Saving…" this time, although recording had already stopped and the walk's saved end matches the press; Finish under 2 seconds is still to be timed on the Samsung. The app file has the same signing key as the family release, so it installs over the top. ☑️ Not yet on a real phone.
3. **Readiness check and problem report.** ☑️ One check in Reliable recording and Automatic recording: a real test save, free space, location, battery, notifications and movement sensing, each with its own fix button. The report shows its full text before sharing; it holds times and kinds of fault, never places, names or ids.
4. **Totals and outings.** ✅ Overlapping recordings count once in time totals. An outing shows each drive and stop with its time. "New road" can no longer be more than the distance driven. Saved journeys are not changed.
5. **Backup.** ✅ Five real faults found by breaking the connection on purpose, each fixed with a test that fails on the old code:
   - an edit made while a backup was running could be marked as backed up without being sent, and a photo added at that moment could be dropped from its place;
   - a road that became work-only during a backup could still be sent;
   - a stuck connection blocked every later backup until the app was restarted;
   - one record the server refused blocked everything after it;
   - failed photo deletions were forgotten.
   Backup now retries by itself after 1, 5, 15 and 60 minutes.
6. **Large history** (3,000 journeys, 1.2 million points, 60,000 road pieces, on a development computer; a phone is slower): open 107 ms, Finish 2 ms, Home map 19 ms, widget 18 ms, Passport 329 ms.
7. **Server load** (4,000 made-up people, 2.6 million road pieces, 50 at once, throwaway database on a 4-core computer): opening the app 95% within 41 ms, saving a drive 95% within 108 ms, no failures, no duplicates, no one saw another family's roads. The check also catches a leak opened on purpose. It measures the database only, **not** the live service, its network, sign-in or photo storage. Proposed targets: 95% of opens under 300 ms and of drive saves under 500 ms on the real plan, still to be measured there.
   **Storage is the first real limit:** each road piece takes about 380 bytes, so 20,000 pieces (up to 1,000 km of different roads) is about 8 MB for one person. A free 500 MB database would hold only about 60 such people. No action or spending needed for the family; it matters before a public launch.
8. **Photos.** 212 new openly licensed photos looked at one by one in two rounds: 144 accepted, 68 turned down with reasons. **In the app: 2,556 places, 567 with a real photo (was 526), 1,500 photos, 142 with a checked arrival point.** 1,989 places still have none. **Waiting for the next build:** 52 more looked at, 32 accepted (17 places get their first photo), 20 turned down. They are held back so the build being tested on the phone doesn't change.
9. **iPhone.** (On hold: see the opening fault in the late-morning response.) ✅ Signed build **1.0.124** (commit 55e2297: everything above) is in private TestFlight and Apple lists it as valid and ready for internal testing. 1.0.118 lacks the location fix, the second photo round and the faster live distance. 1.0.113 lacks the backup fixes and new photos; 1.0.109 lacks all of these fixes. No testers or groups exist, no invitations sent, nothing submitted for review. ☑️ Not yet run on a real iPhone. (116, 117 and 123 never started: GitHub had no Mac free. 121 was cancelled for newer code.) The plan for replacing the Admin key with an upload-only one is in `docs/IOS_TEST_PATH.md`, section 6; it needs one new key from the founder, at any convenient time.

**Tests:** 584 passed locally with none skipped; type check clean. GitHub's unit and privacy jobs for 12e02eb passed, load check included.
**Morning phone checklist:** `docs/TEST_MORNING.md` (7 steps). Android **1.0.119** has passed its internal check and is the one build to install for it, over the top of 1.0.111. No other download is needed.

## 27 Dec night developer update — stuck walk, blank opening screen, stopping by itself

**Status: ☑️ fixed in code and tested with injected faults (550 automated tests); emulator replay runs in the next Android build; not yet proven on a phone.** The exact cause on the founder's phone isn't proven: the founder's installed version is 1.0.111, and its code (25f7776) has the Finish, opening, widget and auto-stop faults listed below; that is a strong match, not proof. The phone's launch trace would settle it. These real faults were found, and each could produce what was seen:

- **Finish waited on the phone's location service** before saving, with no time limit. Now the end of the trip is saved first, then location, steps and the map are tidied up with time limits. Pressing Finish twice saves once. If storage refuses (full phone), the trip stays recording, says so and offers Try again.
- **The app opened to a blank screen** until the location service answered. It now opens from stored data alone. If storage is slow or fails, it says so and offers Try again; it never starts empty.
- **The widget's Stop link** showed an empty screen until the save ended. It now goes straight to the app.
- **The app could freeze itself during walks:** every location fix refreshed the widgets, and each refresh merged all places within about 40 km. Measured with 6,000 places on a fast computer: 0.93 s, now 0.09 s, and at most once a minute while recording. The Explore screen also redrew itself every second; only the clock does now.
- **Finish is confirmed inside the recording card**, not in a system pop-up that might not open.
- **Trips started by hand now end by themselves** after standing still (walk 8 min, drive 5 min), ended when the movement did, with every point kept. The card shows the countdown and a "Keep going" choice. Losing GPS isn't treated as stopping (only after 30 min of silence).
- **Automatic walks could miss their own end:** the phone was asked for fixes only while moving. Fixed.
- **Sitting still adds much less distance** to a walk (simulated GPS drift for 10 minutes: up to 82 m before, under 45 m in the worst of 60 runs now).
- **Android steps stopped arriving with the screen locked**, so a partial count could look complete. Counting now continues when locked; pauses are left out; if the app was closed mid-walk, no number is shown.

**Still to do from the brief below:** 📋 physical QA gate on a Samsung and an iPhone (1 km walk, 200 counted steps, 10–20 km drive); 📋 one preflight screen with storage warnings; 📋 shareable incident log; 📋 large-history profiling; 📋 staging load tests and service targets. TestFlight 1.0.109 does not have these fixes: wait for the next upload before testing walks.

## 27 Dec evening — physical Samsung walking failure: tracking quality is the release gate

**New real-device report, 27 Dec:** starting a walk produced a frozen blank ivory/yellow screen. Later the active recording UI displayed Walking · waiting for GPS, 31:02 elapsed, 1.8 km, with the red Finish button visible but unresponsive. The tester had already stopped walking for at least five minutes and auto-finish had not happened. Installed build number, whether auto/manual start, fix stream and sensor history still need confirmation; the screen alone does not prove the displayed distance/time are accurate. No private route, location or screenshot in this public repo. Treat this as a serious regression regardless of prior emulator passes; it is not an owner setup mistake. Preserve the active walk, stored fixes, existing journeys and backups. Do not ask the founder to uninstall, clear data, force-stop while recording or repeatedly download APKs.

**Follow-up: the tester reopened the app and still cannot finish the walk. Code inspection (current test branch, not yet a proven root cause on the installed build):** `src/app/(tabs)/index.tsx` invokes a native confirmation alert before `finishJourney()`; distinguish button/alert not opening from a confirmed save hanging. In `src/services/tracking.ts`, `finishNow()` awaits `releaseUpdates()` before persisting the end and clearing recording state; that can await `startUpdates('driver', 'watch')` or native location stop. Transition queue has no timeout and a stalled transition can block Pause/Finish too. Make confirmed Finish durable and prompt even when native service calls never settle; defer bounded watcher rearming and step reads, guard against stale callbacks, expose save/recovery state and test injected non-resolving native promises and write errors. `handleFixes` only calls idle auto-stop for `rec.auto`, whereas manual walks started by `startJourney` have no auto state. The founder wants automatic stop for walks/drives even when manually started, with an explicit option to keep recording through longer stops and safe manual Finish. Add independent stationary/idle handling with timer fallbacks when callbacks stop, not merely more waiting. `src/services/steps.ts` keeps Android pedometer subscription and counter in process memory; it explicitly returns no count if it was closed mid-walk. Test actual screen-locked/background/restart step availability; persist measured deltas and reset baselines or use suitable supported native/health sources with consent, never present partial values as complete. The iPhone date-range query also needs bounded completion and pause/stop policy. Test that unavailable step data cannot hang the journey save. These are concrete candidate paths to investigate, not claims of diagnosis.

**Further device evidence at 21:19:** closing/reopening did not resolve it; the same blank ivory screen now appears when launching via the normal app or widgets. App unusable while a walk was stuck; advised force-stop only as last resort to stop continued tracking (not clear data or uninstall), walk may remain unfinished. Inspect `src/app/_layout.tsx`: `if (!ready) return <View ... backgroundColor: t.bg />` exactly renders this blank state. `src/services/bootstrap.ts` sets `started=true` before awaiting DB/settings/loadAutoTrack/restoreRecording/repairStrandedJourneys; only after those awaits is ready set. A rejected or hung restore/DB call leaves blank UI, including widget deep links, and retries are prevented by the started flag. `bootstrap().finally` hides splash but has no usable error UI. This is a concrete reproducible candidate for the blank screen, not a proven physical cause. Separate essential local state hydration from bounded nonblocking native restore/repair, show an explicit loading/recovery shell with a retry and diagnostic phase even if DB cannot open, never initialize a fresh empty DB or clear active journey for recovery. Persist and surface existing active recording and manual Finish via accessible UI as soon as safely hydrated. Test normal icon and every widget deep link on cold launch with a persisted active walk, rejected and hanging native location service, low disk, and process restart; preserve deep-link intent. No second startup or duplicate recording. Have ready/error transitions recover reliably without requiring reinstall.

**Priority 0: make Start and Finish reliable independently of GPS, network and map rendering.** Reproduce with low storage, screen locked/unlocked, app background/resume, slow or missing GPS at Start and Finish, network loss and rapid taps, active trips while opening other tabs, and process death/restart. Inspect splash/hydration/DB migration and map initialization for the blank screen; render a usable shell and timeout/retry/error state instead of hanging. Trace the existing serialized recording states and queue: never wait indefinitely for a GPS fix, map, route matching, HTTP or location callback before saving/stopping. Finish must be immediate/acknowledged, idempotent, bounded, and save every already-known valid fix and timestamp exactly once; expose a recoverable retry if saving fails, and restore unfinished trip from durable state. Stop/pause controls and notification where supported must remain responsive when the location state is waiting. Prevent stale watcher callbacks from restarting a finished trip. Auto-stop should use corroborated motion/stationary signals, reject GPS jitter, distinguish pauses and sustained stop without counting phantom distance or indefinitely waiting for a fix; provide a clearly visible manual Finish override. Explicitly test walk vs drive vs stationary, slow traffic, a short rest on a trail, and transitions, including unavailable GPS, denied permission and no physical step sensor. Do not infer a real trip from absent data.

**Founder clarification at 21:23:** force-stop was necessary after the app and widgets remained blank. She expects consumer-grade reliability at thousands of users, not only early family tests. Treat tracking as local-first and independent of map tiles, cloud availability, photo requests, feed and sync. Add bounded background work, backpressure/retries with exponential delays, safe offline queues, resumable idempotent data sync, and observable privacy-redacted crash/startup/recording/save error categories. Profile startup CPU/memory, database indexes/queries and long-history map rendering on lower/mid-range Android and iPhone with synthetic large personal histories (years of GPS points and many photos/pins), low disk and poor signal; sample/render without dropping originals. Test cold start/recovery, widget launches and recording during sync and map/photo failures. Before promoting to thousands, design/measure isolated staging load tests against expected concurrent readers/writers (not live users): scalable feed pagination and bounded geo queries, cache and image CDN/thumbnails, quotas, moderation, retries and monitoring; report latency/error rates, bottlenecks, usage/storage/egress estimates and rollback plan without buying services or opening production access. The live community remains unapproved/test-only. Set measurable service targets and verify with staged cohorts; do not claim universal 100% GPS accuracy, zero crashes or proven capacity without data. No business production pilot until physical reliability and privacy gates pass. Real local app data must remain safe even if backend is unavailable.

**Accuracy is core/free, for every user and both platforms.** Track real timestamped, quality-checked GPS samples; reject old/out-of-order fixes and implausible jumps; check first/last sample handling, gaps, zero-duration/nonzero-distance rows, duplicates, inflated stationary points, and overlaps before aggregating. Maintain separate accurately labelled moving/drive/walk time, stopped time and elapsed outing time, distance, and measured steps for walks (device pedometer or authorised health source; correct baseline on start, sensor reset/reboot, pause, background, permissions; no steps for driving, no made-up estimates labelled measured). Route-snap is for visual roads and new road coverage, not a replacement for measured travel distance; do not invent missing path or count the same distance twice. Clearly mark gaps/estimated sections and sensor unavailable; preserve originals and transparent corrections. Show per trip, day and period, purpose filters and lifetime totals; work-labelled trips can be scenic outings. Keep private work routes private, no client names or employer visibility. If businesses/hiking guides use it, reliable steps, km and actual duration are indispensable; do not claim exact billing/tax compliance or promote as business-ready until real validation passes.

**Set a measurable physical-device QA gate, not only CI:** use a single consolidated signed preview after fixes and internal fault-injection tests; build version and device/OS recorded. On a supported Samsung and iPhone (private TestFlight), repeat a measured approximately 1 km walk and longer mixed walk/hike with stops, manually count a 200-step section, compare contemporaneous independent distance/time reference (known measured route and stopwatch; Samsung Health/Apple Health only as secondary, not ground truth). Repeat a 10–20 km drive against parked before/after trip odometer and independently timed driving/stopped intervals; no interaction while driving. Include app open, locked background, restart, no service/GPS gap, and manual & automatic starts/stops. Proposed engineering acceptance targets for normal open-sky conditions, subject to real evidence: distance within 3% on reference routes (walk/drive, account for odometer quantisation); step count within 5% of counted steps; moving and elapsed time within 15 s for a manual reference start/finish or explicitly show automatic detection lag (target first valid fix within 30 s of supported movement and stationary stop within documented threshold). Manual Finish confirms promptly (target <2 s UI, saved/recoverable even without GPS); no freezes, missed trips, duplicates, invented data or lost saved points in repeated tests. Quantify error and explain limitations rather than promising universally perfect GPS/steps. For automatic recording, measure missed/late detections and reconcile duration without hiding latency. If these targets fail, fix and retest; do not advertise accuracy until physically proven. Use independent real walks/drives by consenting testers, not one developer simulation. A short user-ready test checklist should be the output of internal fixes, not repeated homework for founder.

**Owner-friendly readiness and diagnostics:** one in-app preflight with actionable status for location on/precise/always, relevant activity/step permissions, supported sensor, background monitoring/foreground recording notification, battery restriction and storage warnings; show what can and cannot work and no unnecessary prompts. Samsung may require Unrestricted battery use / Never sleeping app and no Power saving during validation, see [Samsung battery guidance](https://www.samsung.com/au/support/galaxy-battery/optimisation/) and [Android motion sensor documentation](https://developer.android.com/develop/sensors-and-location/sensors/sensors_motion). Respect intentional Force Stop and permission refusals, no bypass. Collect a privacy-redacted shareable incident log with app build, OS, lifecycle and stage timings, GPS quality/status, sensor availability, permission states and save/finish errors; no coordinates or client details. Record a deterministic regression for the exact reported walk and verify it on-device. Real Galaxy/real iPhone validation remains distinct from emulator CI; no premature public release, paid business promotion or new interim APK. Treat this as P0 ahead of cosmetic or business-only additions, while signing and existing content work can continue independently.

## 27 Dec 12:58 founder decision — individual developer accounts first, private beta only

The founder prefers to enrol as an individual initially, to avoid the cost and administration of incorporating a company just to test. Apple Developer Program (US$99/year, local checkout price) and Google Play Console (US$25 one-time) are the intended private-beta route, not authority to spend, publish or use live data. Apple supports requesting conversion to an organisation later when the founder has a verified legal entity and D-U-N-S; Google supports conversion with a verified organisational payments profile. **Update 27 Dec:** the founder has enrolled in the Apple Developer Program (individual, A$149 for one year) and created a Google Play Console account (personal), both in her own name; no ABN or company yet. Apple activation can take up to 48 hours. The membership is now active. Nothing has been submitted for review or published; the first private TestFlight upload is in progress (see section on iPhone family testing).

Prepare a concrete signing and beta upload checklist for the owner: stable application/bundle identifiers and version codes, owner-controlled developer accounts, existing Android signing key continuity (in-place installation preserves data; test upgrades before directing the owner to a store install), iOS provisioning/signing and App Store Connect TestFlight metadata, Android AAB/internal and closed testing setup. First external TestFlight build requires beta review. New Google personal accounts generally need at least 12 opted-in closed testers for 14 consecutive days before production access application; use genuine testers and keep it private until owner approval. Ensure any store/privacy disclosures are consistent with actual location, photo, backup and community features. Flag account-only steps for owner and avoid posting account IDs, credentials, signing keys, tokens, customer or tester details into this public handover. Keep unsigned IPA separate from an installable TestFlight build. Do not purchase, submit a review, merge, publish, change live service or expose private data without explicit approval. Continue core accuracy/quality work in parallel.

## 27 Dec 10:22 founder ideas — Secret Spots, stronger Wanderer value and a work-travel pilot

These are product opportunities raised by the founder and a collaborator. Continue fixing the core app first; integrate only bounded, tested additions into a consolidated preview, and do not spend, contact a prospective partner, promise sponsorship, publish or enable a live backend without separate approval. A tested 1.0.110 preview has already been offered to the founder; no additional APK solely for these ideas.

**Secret Spots / on-arrival discoveries.** Make real places feel like mini-adventures. A place detail can show one or two enticing, real teaser discoveries and a small count of other hidden experiences (such as a nearby view, interesting feature, short public walk, photo spot, seasonal observation or small local story). Reveal the rest when the person deliberately checks in at the verified public visitor location, with clear permission and an accessible manual alternative if location is unavailable. The prompt is never for a driver in motion. No revealing other people's live whereabouts. Use source-backed places, genuine photos where available, clear access, realistic walk time and safe public routes; no unsafe/off-trail/trespassing challenges, sensitive wildlife locations, private properties, or inaccessible clues. Keep all safety/access information visible to everyone before visiting. Allow users to suggest real discoveries with a pin, photo, caption and access notes, then moderate/report before public display; do not imply real shared content while backend is test-only. Include a compact state in the existing place page, not another navigation tab. Start with a small verified local and worldwide sample; demonstrate a successful on-arrival unlock, out-of-range state, denied-location/manual-access alternative, and reported/removed content.

**Wanderer / premium proposition.** Free tracking, basic route history, worthwhile place information, community sharing and basic discovery/teasers remain useful. Candidate premium value: extra curated secret-spot collections and themed mini-adventures, smarter plan-from-board and multi-stop/time-budget planning, deeper journey insights, optional collaborative trip features. Keep premium inviting rather than charging for essential safety information or withholding basic map details. No prices, subscription entitlement changes, or payment integration yet without founder approval; prove actual recurring value first.

**Founder clarification (27 Dec 10:23): mileage and drive time are CORE, not a work-only feature.** Everyone, including families out adventuring, needs accurate recorded kilometres and elapsed driving hours/minutes (separate from parked time, walking and total outing duration). Show per-leg, per-day, outing and lifetime totals, with purpose filters and an honest indicator for missing GPS or estimated portions; reconcile totals without overlapping/duplicated journeys. Do not gate these basics behind Wanderer or employer subscriptions. A work-labelled drive may itself be a lovely adventure with worthwhile destinations, walks or stops, including when a support worker takes someone out for the day. Keep the same full discovery/planning experience available in Work mode; allow optional personal adventure classification or multiple relevant tags without double-counting kilometres, exposing client/private work details, or changing a work travel record's actual purpose. The business opportunity is optional export, fleet/organisation reporting and pilot services, not a separate or inferior tracking engine.

**Work travel / potential organisational pilot.** A potential market is workers who drive between appointments and need accurate kilometres and driving time (including community-support work), and people seeking new accessible destinations. Recording reliability is therefore both a consumer and business release blocker. Preserve explicit Work / Everyday / Adventure tagging; provide period totals (distance, recorded driving duration distinct from shift/work hours), individual journey audit, user correction/annotation with transparent edits and exportable summaries, including date, duration, distance and purpose. Avoid employer dashboards/live location sharing, participant names, addresses or client appointments in public feed/pins; work routes stay private by default. Any organisation pilot needs voluntary worker participation, agreed reporting scope, accurate distance/time validation and clear control over what is shared; do not claim payroll/tax compliance or sponsorship. An early business conversation is promising but unconfirmed. Once Samsung accuracy is proven, prototype a generic anonymised work summary/export using synthetic journeys, and build a small pilot proposal for founder review before any outreach. Keep accessible, low-effort local hidden-gem suggestions and clear access/terrain detail in the ordinary consumer app, not a separate client tracking tool.

**iPhone family testing.** Family testers are keen to use the app; prioritise a genuine installable signed iPhone beta path with preserved Android progress and confirm availability with evidence. Unsigned IPA/build success is not an installable TestFlight invitation. Keep the founder's budget and approvals intact; report exactly what is blocking iPhone testing and do not purchase or publish without approval.

## 27 Dec 10:17 founder-approved enhancement — choose your own adventure theme

Connor suggested allowing people to choose an app theme; Kara likes the neutral original but approved optional more colourful alternatives. Keep the approved Road Less Travelled forest/ivory/amber brand as the default, and the R-road logo, typography, navigation, layout and imagery recognisably the same throughout.

- Add a simple Profile → Appearance selector with visual palette previews: Forest (original, default), Coastal (ocean blue and sand), Outback (terracotta and warm gold), Sunset (plum and burnt orange). Offer the original theme to everyone and do not replace it, or change it automatically on upgrade. Keep map road colours/purpose colours as separate personal settings and ensure recording/safety/status colours remain understandable.
- Implement using shared semantic theme tokens, not scattered screen-specific colour overrides. Apply across Home, map controls, Journeys, Feed, Discover, My Pins, Profile, Passport, planner, sheets, buttons, floating navigation and supported widgets. Preserve existing light/dark/system preference, readable contrast, icons and accessible controls; show palette previews with text labels and selected state, and allow changing back in one tap.
- Save personal preference across app restarts and upgrades without modifying journeys, pins, notes, imagery, location permissions or map data. Check every palette in light/dark (including map/recording controls and floating bar), and test switching/resetting and persistence. Keep actual place photos true to life; do not tint them as a theme.
- Fold this into the next consolidated build; do not hold up the current preview or the higher-priority real photographs, genuine worldwide recommendations, recording reliability and working planner/boards. No extra APK download for this feature alone. Work through reversible blockers and test through Profile → Appearance, recording what hasn't been verified.

## 27 Dec developer update — response to the 10:17 and 10:22 founder notes

- ☑️ **Choose your colours (Profile → App → Colours).** Four palettes with a preview card each (name, colours, a sample button, selected tick): **Forest** (the original, default for everyone and kept on upgrade), **Coastal** (ocean blue and sand), **Outback** (terracotta and warm gold), **Sunset** (plum and burnt orange). They recolour the shared theme tokens (header band, buttons, calls to action, paper tones, the floating tab bar), so every screen follows. The logo, typography, layout, map road and purpose colours, the recording red and real photos are not changed. Light/dark/automatic is a separate setting and still works with every palette. The choice is saved on the phone like the light/dark setting; it touches nothing else. Tested automatically: Forest is unchanged, readable contrast for every palette in light and dark (body text 7:1, buttons and labels 4.5:1), saving and changing back. Not yet seen on a phone or in screenshots; home-screen widgets stay Forest for now.
- ☑️ **Driving time is core and free.** Each journey now has its own driving time worked out from its recorded fixes: parked stops of 3 minutes or more are left out (traffic lights and queues stay part of the drive), and where the GPS was missing while the car moved on, that time and distance are counted and labelled "estimated". Shown on the journey (driving time · stopped · start to finish, plus the estimated part), on each day in Journeys, in the Journeys header totals (which now follow the Work / Everyday / Adventure filter), and in "My life mapped". Journeys recorded before this get their driving time filled in from their own fixes after start-up; nothing about an existing journey changes (tested: distance, times, route and points identical before and after). A journey with no fixes counts its start-to-finish time, marked as estimated. Included in the data export. Not gated behind Wanderer. 🟡 Still to do: overlapping journeys aren't merged in the totals yet, and per-leg times within an outing.
- 📋 **Secret Spots / on-arrival discoveries.** Not started in this session; needs a small verified sample with access notes first. The plan: a compact section on the place page (teasers plus a count), a deliberate check-in at the public visitor spot (never while driving) with a manual alternative, and moderation before anything user-suggested is shown. Kept test-only until a live backend is approved.
- 📋 **Work summary and export.** Waits for proven Samsung accuracy, as asked. It will start as a synthetic-journey prototype for your review: no outreach and no compliance claims.
- **iPhone family testing: update (27 Dec).** 🟡 In progress.
  - Done: Apple membership active; the founder added the App Store Connect API key as GitHub secrets; `app.roadlesstravelled` and `app.roadlesstravelled.widgets` registered with App Groups; the founder created the App Store Connect entry, named **Road Less Travelled: Explore** (the name under the phone icon stays "Road Less Travelled").
  - ☑️ **Signed build 1.0.109 is uploaded and Apple has processed it (27 Dec): valid and ready for private (internal) testing.** The App Group is in the signed app and its widgets. It has not been opened on a real iPhone yet, and nobody is invited yet: the founder adds the testers in App Store Connect. Nothing was sent to App Store review or made public.
  - Next: Apple processes the build, the founder adds herself and her daughters as internal testers, then a first test on a real iPhone. No App Store review or public release without the founder's approval.
  - Google Play: personal account, so a closed test with at least 12 testers for 14 days is required before any public release.
- **Build 1.0.113 results (emulator, not a real phone).** Recording passed again (first fix 9 s after sensing). Review found and fixed two app faults, ☑️ in build 1.0.114: an old first GPS fix could make a drive's or walk's distance 0 or far too long (the GPS points themselves were always kept; journeys already saved keep their old numbers for now), and Feed search results needed two taps. 526 automated tests pass.
- **Build 1.0.112 results (emulator, not a real phone).** ☑️ Palettes and driving time display correctly. All four expected drives recorded; after a force-close, the first fix was saved 9 s after driving was sensed. Open: two 0 km "Short trip" entries appeared in the 14 journeys; kept, and to be investigated. About 80 walkthrough steps missed because of test-script faults, fixed for 1.0.113.
- **iPhone family testing: what was blocking it.** The iPhone build itself works (CI build 98 passed and produced an IPA). An installable TestFlight invitation needs the **Apple Developer Program (US$99 a year)**, which needs your approval and your Apple account. Without it, the only route is sideloading the unsigned IPA (SideStore/AltStore), which re-signs every 7 days on a free Apple ID: workable for one keen tester, not for the family. Nothing has been bought or published.

## 26 Dec 19:41 founder design request — floating bottom navigation

Kara explicitly wants the floating bottom bar she sees in modern apps: a rounded horizontal capsule, inset from both sides, with content visible around/beneath it instead of a full-width rectangular footer. Use that interaction pattern with our own Road Less Travelled outdoor brand (not an Instagram copy). Apply it consistently across all primary tabs in the consolidated build, no separate download.

- Current implementation: `src/app/(tabs)/_layout.tsx` uses a solid full-width tab bar. Replace with a polished floating pill, ivory in light mode, deep forest in dark mode, subtle elevation/shadow, restrained forest active segment with ivory icon/label (or equivalent high-contrast tonal active pill), amber only as a purposeful accent. Use the approved typography/brand colours. Avoid flashy glass blur or generic glossy styling.
- Keep all six existing destinations (Home, Journeys, Feed, Discover, My Pins, Profile), their readable small labels and recognizable icons. My Pins remains first-class; Passport stays in Journeys/Profile. Preserve recording dot, tab reselection, accessibility labels and selection state, navigation history and existing deep links. Don't remove a tab to fit. Responsive inset/spacing and labels; preserve adequate tap targets at narrow Samsung screen widths, large text and iPhone widths, use a compact accessible fallback if necessary.
- Float above the real bottom system inset for both Samsung three-button and gesture navigation, and iPhone Home indicator. Content extends behind the bar visually but has enough bottom padding to scroll its final card/action clear of it. Map attribution, location recenter, wandering/recording controls, Start/Pause/Finish, planner and Save a place here must remain fully reachable and separate; use a shared bottom clearance rather than a fixed guess. Hide/adjust for keyboard and full-screen media/modal appropriately; no flicker or obscured inputs.
- Verify all six tabs, map controls while recording (without stopping recording), Feed scroll to last card, Discover CTA, My Pins, large text, dark/light, landscape/narrow layout, Android three-button/gesture and iPhone safe area. Capture actual full-screen Home/map, Feed, My Pins and active-recording screenshots. Ensure accessible hit targets, contrast, no overlap and no scrolling regression. Work through reversible blockers, test the real entry point and state what couldn't be verified.

This is a UI polish requirement, not permission for another interim APK, data deletion, or production publish. Continue the other consolidated quality/recording/photo work in parallel.

### Developer update (26 Dec, night): verified photos in the app, build 1.0.107 reviewed

- ✅ **Photos (shipped counts).** Every harvested photo was checked by eye on contact sheets before use: 119 of 154 places accepted in round 4; rejected were other places with the same name, plaques, signs, vehicles, insects, old archive prints and portraits. Only Wikimedia Commons photos with their licence and author are used, and one photo never appears on two places. **In the app now: 821 photos on 383 of 2,423 places (16%); promoted places with a photo 275/552 (50%, was 43%).** By region (places / with a photo): Adelaide 227/29, Fleurieu 118/21, Kangaroo Island 81/17, Flinders 40/13, Eyre 92/14, Victoria 282/59, NSW 165/32, Tasmania 193/36, Queensland 177/29, Bali 143/13, Italy 167/31, Croatia 181/24, NZ 158/9, Norway 94/4. **Round 5 reviewed: 77 more places accepted (WA, Queensland, Bali, both NZ islands). Now in the app: 1,027 photos on 456 of 2,497 places.** Rejected examples: a different temple for Lempuyang, a creek for Lake Marian, generic national-park shots. **Round 7 reviewed: 68 more places, 280 photos (Italy, Croatia, Norway, NZ, Sunshine Coast, Dolomites). Now in the app: 510 of 2,543 places with a photo.** Rejected examples: rugby matches for Maroochydore Beach, sea shells for Cooks Beach, a cathedral interior for Lokrum. **Round 8: all 647 requested places looked up; 16 Norway places added (64 photos). Now: 526 of 2,556 places with a photo.**
- ☑️ **Mount Barker Summit** no longer uses its only open photo (mostly hazy sky, 960 px): it made a poor Home hero. It shows no photo until a better one is found.
- ✅ **Recording wake-up timing (emulator, simulated movement event).** First saved fix 10 s after the app sensed movement (40 s after moving off, of which 30 s is the test's deliberate gap before the event), last fix 121 s after, 33 fixes, journey saved and processed. Still not proof of real Galaxy detection.
- ✅ **Floating bar** seen in build 1.0.107 on every tab, scrolled to the end, light and dark, and over the recording map: nothing hidden behind it. ✅ The readiness screen with Physical activity refused says "Not ready: 1 thing to fix".
- **Walkthrough honesty.** 80 automated taps missed in 1.0.107. All were traced to the test scripts (for example, a board card's centre is its cover photo, which opens the gallery). Fixed for 1.0.109. One real finding for later (📋): inside pop-up sheets, while the keyboard is up, the positions Android reports to accessibility tools such as TalkBack are about 750 px off. Ordinary taps work.
- **CI.** GitHub refuses to tag a release on a commit that changes a workflow file, which lost three builds' downloads today. Releases now tag the default branch in that case and are made before the previous one is removed.
- ⚠️ **For your decision:** the source repository is currently public. iPhone test builds rely on GitHub's free macOS minutes for public repositories; making it private (as you asked earlier) would need a paid plan or another free route for iPhone builds. Nothing has been changed.

### Developer response (26 Dec, after 19:41): floating navigation and the evening QA items

Marks: ✅ tested (automated), ☑️ built and in the next walkthrough, not yet seen on a phone, 🟡 partial, 📋 planned.

- ☑️ **Floating bottom navigation.** All six tabs (Home, Journeys, Feed, Discover, My Pins, Profile) sit in a rounded capsule inset 12 px from each side and floating 8 px above the system navigation (Samsung buttons or gestures, iPhone Home indicator). Light: ivory bar, forest active segment with ivory icon and label. Dark: deep forest bar, ivory active segment. Soft shadow, no blur. Recording dot, labels, deep links and history kept. The bar hides while typing. Every tab screen keeps one shared clearance (`useTabClearance`), so the last card, Save a place, the map's follow/record controls and the map credit stay clear of the bar. Walkthrough screenshots 97-* cover every tab, scrolled to the end, dark mode and the map while recording. Not verified: iPhone safe area on a real phone, landscape.
- ☑️ **Keyboard.** On Android every bottom sheet with a text box (start/finish search, new board, note, report) was behind the keyboard; the 1.0.98 walkthrough showed the Goolwa and Lorne results hidden. Sheets now sit above the keyboard, and closing a sheet closes the keyboard.
- **Motion.** Agreed: it proves the wake-up path when an event arrives, not real Galaxy detection. The test now records the device time of moving off, of sensing and of the first saved fix, plus the drive's last fix and fix count. It also checks the readiness screen with Physical activity refused. Nothing tries to override Force Stop or Samsung deep sleep, and the app says so rather than promising. The movement drive starts 30 s before the simulated event, so the first 30 s are not claimed as captured.
- ✅ **Data.** The restore message now says plainly that a backup file lists your own photos but doesn't contain them; covers whose file isn't on the phone are left out and counted. No claim of photo backup or cloud sync. New test (synthetic data only): a build installed over the top re-runs its upgrade steps and keeps boards, pins, notes, days, links, waiting shares, cover and trip photo files, journeys and routes, once each; restoring a backup afterwards adds nothing twice. 📋 Still open: portable backup including the photo bytes.
- ✅ **Ubud, 3 hours.** Campuhan Ridge Walk added as a curated destination from your sources (Ministry of Tourism page; the Commons photo you chose, CC BY 2.0, Fabio Achilli). Its start is estimated to about 100 m beside Warwick Ibah, on foot only. The 75-minute there-and-back walk is an estimate, not measured. The planner now lets a close place be the outing when its own reviewed walk fills a third of the time. Central Ubud, 3 h: Campuhan Ridge Walk, 1 h 45 min (10 min there, 90 min at the walk). 45 min stays honestly empty: no short section has been checked. The photo's subject is to be confirmed in the build screenshot. Kajeng rice-field walk is pending only until public footpath access and the start are confirmed.
- ✅ **Collaborative planning.** Test: two synthetic people bring Bali pins to one shared board. Gitgit under two records stays one, each person is credited for what they added, and no notes or private photos reach the board. The combined board then splits into 3 days from Ubud with nothing left out. Real shared boards stay test-mode until a backend is approved.
- **Coverage, as you say.** The share fell to 12% because the catalogue doubled: 269/2334 places have a photo, promoted 199/489, SA still 115, Bali 11/143. None of the harvest is in the app yet. The first harvest stalled for 4.5 h on one request with no time limit. Every request now times out, the run stops itself before its limit and keeps a cache, and it is running again. Shipped counts will be reported only from what is accepted and bundled.

## 26 Dec evening — independent QA evidence and concrete Bali content leads (download pause continues)

Current 1.0.100 APK exists; [exact Android CI](https://github.com/Mystic-cyber-beep/Road-Less-Travelled/actions/runs/51915153582) passed package, privacy and unit jobs (468 passed, 15 skipped), walkthrough still running at this check. Don't request installation. The following are targeted finish-line tests/content, not a new design round.

- **Motion:** [prior walkthrough](https://github.com/Mystic-cyber-beep/Road-Less-Travelled/actions/runs/51898771397/job/160457477624) shows the first drive after OS process death without a motion event was missed, but after a simulated activity transition the watcher recovered in seconds and recorded/saved a later drive; reboot drive also recorded. This proves the wake-up path when the event arrives, not real Galaxy detection or capture from first movement. Measure latency and persisted first/last fix, no overlaps/zero-duration, real permission-denied fallback. Android [Force Stop](https://developer.android.com/about/versions/15/behavior-changes-all#package-stopped-state) is intentional user action; Samsung [deep sleeping](https://developer.samsung.com/mobile/app-management.html) also prevents background work. Don't promise automatic tracking in those states or attempt to override a deliberate stop. Prefer an equivalent internal Galaxy device before one final, parked-check-only owner pass.
- **Data:** Current `pinsRestore.test.ts` deliberately proves the pin returns without the private own-photo cover when its local file is absent; export has references, not the photo bytes. Do not call this full portable photo backup or cloud sync. Add a synthetic older APK → new APK in-place upgrade with saved routes, boards, links, notes, days, existing trip photos and pin cover files intact and no duplicates. Test independent empty-device portable backup including authorised private cover image bytes (or explicit missing-image warnings until implemented) and additive restore. Use fixtures only, never owner data. Maintain real storage constraints.
- **Coverage:** 164 → 269 photo-bearing places is worthwhile but total 1,192 → 2,334 means share fell 14% → 12%. Promoted: 199/489 with photos. SA still 115 photographed; Bali 11/143. Current harvest/build artifacts are not reviewed or installed recommendations. Get actual accepted imagery and precise public entrances into the app; report exact shipped counts and examples rather than celebrating more mapped candidates alone.
- **Make Ubud useful for the 3-hour planner:** current `plannerScenarios.test.ts` asserts an empty 3-hour result in central Ubud. Two real candidates with exact usable photo sources:
  1. **Campuhan Ridge Walk** — [Indonesia Ministry of Tourism](https://www.indonesia.travel/id/id/travel-ideas/adventure/15-destinasi-instagrammable-di-bali-yang-harus-sobat-pesona-kunjungi) describes ~2 km pedestrian ridge trail between rivers, signed lane alongside Warwick Ibah, accessible on foot from central Ubud within roughly 5–10 min. Add entrance/actual walking route and measured out-and-back durations, no driving onto footpath. [Exact Commons photo](https://commons.wikimedia.org/wiki/File:Campuhan_Ridge_Walk,_Ubud,_Bali_(15003625958).jpg) author Fabio Achilli (Flickr travelourplanet.com), CC BY 2.0, licence reviewed on Commons.
  2. **Kajeng rice-field walk** — [recent firsthand route description](https://igoa-adventure.com/kajeng-rice-field-ubud-market-tukad-cepung/) describes central Jalan Kajeng starting point and easy rice-field/Sweet Orange loop, estimated 40–60 min before approach/stops. Candidate, verify public footpath access with local/official source and actual route before recommending; don't include slippery jungle/waterfall extension in short itinerary. [Exact Commons photo](https://commons.wikimedia.org/wiki/File:Kajeng_rice_fields,_Ubud_,Bali.jpg), photocon, CC BY-SA 4.0, geotagged -8.501580,115.261742 (photo position, not entrance). Review visual quality, resize, credit and licence; check canonical record/aliases first.
  Make positive 3-hour test from central Ubud when access and budgets are confirmed; if 45 minutes is proposed, use separately validated short section with whole travel/walk/stop buffer, not the entire loop. Add walking-mode/short transfers if needed. For future-trip planner, test two synthetic contributors bringing separate pins into a shared Bali board, preserving attribution/privacy and de-duplicating the same place, then splitting combined pins into days. Single seeded board tests alone don't prove collaborative planning; real shared boards remain test-mode pending approved backend.

## 26 Dec midday — execute the remaining work, no interim installs

Kara wants everything above fixed, not another list of work done in isolation or another phone download. The 1.0.94 Android build and all its CI jobs were independently checked; 433 passed, 15 skipped (448 total), and the walkthrough includes Instagram import, source reopening, gallery swiping and keyboard. 12 actual licensed scenic-drive photos were integrated across eight routes; own-photo pin covers are now built. These are valuable gains, but do not meet the consolidated release gate. The catalogue remains 164/1192 photo-bearing places (14%) and 99/259 promoted (38%); recording still misses a drive right after Android kills the process. The 1.0.94 suggestion to install is superseded by the founder's 21:40 download pause.

**Work in this order, in parallel where practical, and keep implementation moving:**
1. Fix recording reliability as a release blocker: investigate the restart delay and late location wake using supported Android background mechanisms, test successive automatic drives and walks, background, process death and device restart, save/stop and historical journey overlap. No fabricated points or permissions bypass; make limitations explicit. Re-run first-drive-after-kill regression and check data preservation, map by date and recording while browsing Pins/planner. Real Samsung validation stays pending until the single consolidated build.
2. Make a real photo/content pipeline that survives source outages. Commit the 88-place shortlist (public place/source IDs only) rather than keeping it in a scratchpad. Batch and cache exact Commons matches and use permitted source alternatives (Wikidata-linked files, openly licensed government/park media, user-authorised media); obey rate limits and retry/backoff. CI successfully bundled 37/37 reviewed place assets in 1.0.94, so use its legitimate build-time asset workflow for verified candidates, not repeated blind retries. Verify render, subject, credit and license. Target a real photo on every editorial/featured/recommended card and substantial gains in the promoted catalogue, prioritising the 160 promoted places with no photo. Do not reach coverage targets by hiding places or counting duplicates; compact honest unphotographed records remain searchable.
3. Expand real quality globally: actual worthwhile hidden gems and scenic, sunrise/sunset, food, nature and thrifting outings across SA, other Australian states, Bali, NZ, Italy, Croatia and Norway as initial proof regions. This is not a restriction on worldwide search. Use region-agnostic discovery with scalable source-backed enrichment and clear distinction between verified recommended destinations and raw mapped results; show actual photo and access coverage by region. Verify public entrance/parking, walking time, suitable road access, closure uncertainty, actual route and time budget (include travel, stops and return or chosen finish). Test the real user task: unfamiliar location + 45 min/3 h + start/finish/board → attractive, credible plan. No generic halls labelled lookouts, duplicate destinations, fabricated photos or unverified sunset claims.
4. Finish the existing UX rather than inventing new menus. Confirm Home's photo/map, prominent My Pins, swipeable and zoomable galleries, visible keyboard, source links, location search, flexible planner, board itineraries, regional Feed and proper Passport brand style. Add private pin source/cover persistence and restore tests; iOS share flow and signed beta requirements where practical. Benchmark competitor tasks and fix roughness. Keep live community and shared boards clearly test-mode until an approved backend is connected; prepare staging/launch checklist without spending or applying production changes.
5. Run full CI and end-to-end walkthrough against the integrated APK. Provide before/after counts by region, screenshot proof of actual imagery and complete flows, real test outcomes and exact unresolved blockers. No more APK links to Kara until a substantial integrated package meets the gate; only one focused device pass then. Preserve her data, existing installation and backups; no production publish, merge, paid service or live migration without approval. Do not pause merely to write another plan; work through available tasks and report only genuinely unavoidable blockers.

### Developer response (26 Dec) to "execute the remaining work": what is built, what is proven, what is still open

No download links until the consolidated build passes its full walkthrough. Status marks: ✅ tested, ☑️ built (automated tests pass; emulator or phone proof pending), 🟡 partial, 📋 planned.

**1. Recording after Android or Samsung closes the app (release blocker)**
- **Cause, from the 1.0.92/1.0.94 emulator logs:**
  - after the process was killed, Android scheduled the location service's restart **32 minutes** later;
  - a closed app gets only a few background location updates an hour;
  - so the geofence woke it 7½ minutes late, after the test drive had ended.
- ☑️ **Fix: movement sensing (Android activity transitions).**
  - Google Play services tells the app "in a vehicle" or "walking" even while the app is closed. Android then briefly allows the app to start its location service; this is a documented exemption.
  - A small native module (`modules/rlt-motion`) restores the app's location tasks and starts the watcher. The watcher then starts recording from real GPS fixes, exactly as when nothing was closed.
  - It registers again after a phone restart or an app update.
- **Permission:** an optional "Physical activity" permission is asked for when automatic recording is turned on. There is a readiness row for it and log entries ("the phone sensed you setting off and woke automatic recording").
- **Privacy:** only the kind of movement and its time are kept, never a position.
- ☑️ **Emulator regression added:**
  - drive 3b: kill the app, then simulate "driving started" with the same short allow-listing Play services gives (test build only);
  - a journey integrity check (no overlaps, no zero-minute or empty journeys, points inside their journey's times);
  - a recording-while-browsing check read from Android's notification and the database (the ticking clock made the screen unreadable to the test).
- 📋 **Needs your phone:** Play services' real detection while driving can't be produced on an emulator, so the Samsung drive is the final proof.

**2. Photos and place verification that survive source outages**
- ☑️ **New CI harvest** (`tools/harvest`, `.github/workflows/harvest.yml`), run on GitHub's machines because this development container is rate-limited by Wikimedia and Openverse. For every requested place it fetches:
  - Wikidata: existence, coordinates, image, Commons category, official website, with a name search within 15 km when no ID is known;
  - an OpenStreetMap name match within 3 km;
  - Commons and Openverse (Flickr etc.) photo candidates, with licence and author from the source;
  - the nearest public car park, trailhead or entrance, for arrival points.
- It outputs contact sheets so each photo is looked at before use. Nothing reaches the app until accepted.
- **Requests committed:**
  - the 88-place priority list;
  - 177 photo gaps: all 160 promoted places with no photo, plus 17 curated destinations;
  - 380 proposed worldwide places (195 hidden gems, 17 sunrise and 25 sunset spots, each with the physical reason).
- Credits now name the real source (for example "via Flickr").

**3. Worldwide places**
- ☑️ **12 new pilot regions** in the open-data catalogue build, with the same rules as SA (no chains, private, closed or building "lookouts"; duplicates merged): Blue Mountains, Hobart & kunanyi, Sunshine Coast hinterland, Margaret River, Queenstown/Wānaka, Coromandel, the Dolomites, Cinque Terre, Split/Trogir/Omiš, Plitvice, Lofoten and Geirangerfjord. Running in CI now.
- Everything starts as a candidate. "Recommended" still needs verification.
- 📋 9 proposed scenic drives outside SA are waiting for their sources and road positions to be checked.

**4. Planner** ☑️ (13 new scenario tests on the real planner)
- **Results:**
  - Ubud full day: 2 stops, 5 h.
  - Adelaide → Victor Harbor in 5 h: 3 stops, 4 h 45 min.
  - Adelaide round trip in 45 min: Norton Summit Road, 40 min.
  - Nullarbor: an honest "nothing checked within 150 km".
- **Fixed:**
  1. one-way "alternatives" that repeated the same stops;
  2. zig-zag stop orders (every order of up to 7 stops is now tried);
  3. Bali, Norway, NZ and Croatia drive times far too short;
  4. reviewed walking time left out of the time at a stop;
  5. long budgets sending you far for one stop;
  6. the same place pinned twice being planned twice;
  7. misleading reasons;
  8. an empty state that blamed your time budget.
- **New:**
  - Plan from this board: one outing, **split into days** (stay in one place, or move on each day), or your own days, each with its drives and a route preview;
  - "Put these days on the board" only adds, and never overwrites your days.
- **Weak:** too few reviewed places near Ubud and Lorne, so short budgets there are often empty. The harvest is the fix.

**5. Pinboards, feed, galleries, brand**
- ☑️ **Found and fixed: restoring a backup was silently dropping all of My Pins.** It now restores:
  - boards, pins, days, private source links, waiting shares and own-photo covers;
  - without changing anything already on the phone and without duplicates.
  - 5 new round-trip tests.
- ☑️ **Gallery:** pinch, double-tap zoom and drag on Android too; swiping pauses while zoomed; a dark header.
- ☑️ **One visual language:** shared empty-state cards, eyebrow headings, brand tiles, and icon rows in the pin menu.
- ☑️ **Feed:** "Regions with posts" chips. ☑️ **Passport:** a My Pins card.
- 📋 Screenshots of all of this come from the next walkthrough.

**Still needs your approval (kept separate, not blocking):**
- a live shared community backend;
- iPhone TestFlight;
- store listings;
- an Openverse API key, which would raise the photo search quota (free, but needs an account).

## 21:40 founder instruction — stop repeated phone downloads; deliver one substantial integrated build

Kara explicitly asked: get Claude onto **all of this before she keeps downloading more**, because her Samsung storage is very backed up. **Do not ask her to install intermediate patches or do another test after every small change.** Her phone is not our primary QA environment. Continue building/testing freely on the existing test branch, but combine completed improvements into one meaningful install-ready Android build and finish internal/emulator testing before inviting her to update. She can keep using her current installed version in the meantime. No deletion of app, app data, boards, photos, recordings, SQLite history or backups; install over existing app only. No production merging/publishing, paid service or live backend changes without approval.

Next consolidated package should materially address the accumulated brief, not merely rename screens:
1. **Actual photo-rich content**: use the 14 licensed scenic photo leads below to make the five new drive cards and existing applicable routes beautiful and accurate, check all downloaded photos really render with attribution and gallery opening. Fill broader verified place-photo gaps substantially across SA and non-SA regions, including correct Mount Barker Summit actual site photo if licensable; report distinct real counts by region/category and known gaps. Use authorized sources, don't just retry the same failing search, and don't use fake or generic illustrations as a substitute. Where blocked, specify exact scope and alternate available sources/inputs; do not call unchanged counts progress.
2. **Real worthwhile discovery/route coverage**: meaningful worldwide curated destination batches, independent/correct access, real public entrance separate from attraction, time budgets include walking and travel, scenic/sunrise/sunset/short loop picks based on evidence and actual roads, useful in unfamiliar as well as familiar areas. Expand beyond the initial ten routes; no bogus lookout, questionable routing or private places. Keep worldwide source search and the global basemap, honest coverage and empty states. Continue the regional feed and editorial inspiration (clearly distinguish local simulated community from a live public service).
3. **Finish the founder UX**: My Pins first-class, imported source link opens original, photo tap + 1/5 opens gallery and real swipe, keyboard focus visible on all fields and scroll, plan from board and start/finish, no loss of existing data. Verify active recording still works through all these flows. Show actual end-to-end screenshots/videos and commit evidence; internal test the Samsung-like screen size and keyboard before asking Kara.
4. **Recording and map reliability**: prevent overlapping/zero-minute journeys and missed auto-start/stop; verify repeat drives, pause, background startup, recovery, daily/range map and lifetime data preservation with real tests, no fabricated missing points. Explain physical Samsung validation still needed without asking her to run a separate interim build. 
5. **Quality and launch**: complete the competitor-based fixes, run meaningful regression tests/visual walkthrough, check the final downloadable Android APK is the integrated version (not a documentation-only commit). Report exactly which feature works, what proof exists, what still needs the real phone or a specific owner decision. Larger worldwide coverage and live shared community may need multiple content passes/approved production steps; don't mislabel them complete or launch-ready. 

**Release cadence:** do not send a new download link for each internal increment, minor fix or version bump. Give one concise readiness report with genuine visual/content/quality progress, and an integrated build for one focussed on-device pass only when meaningful accumulated work is done and build/CI prove it is ready. Owner storage constraint is real; avoid prompting more downloads until that quality gate is met. If APK size grows disproportionately due to photos, use sized thumbnails/cache and licensed on-demand originals; keep app data intact. Continue actual implementation, not only plans. 

### 20:59 ChatGPT photo research — unblock the scenic collection with explicit reusable files

1.0.91 has 5 new routes and no drive photos. I independently checked the original Commons file descriptions, creator and license metadata for the following *specific* images; they are not scraped Instagram images and no new photo is claimed installed until downloaded, viewed for actual attractiveness, and integrated. This is a concrete ingest manifest to avoid stalling on inaccessible official tourism photo sites. Use the photos for the named road, featured stop or actual route endpoint with the precise caption below, never imply a shot of a stop is the entire road. Reuse canonical destination gallery assets where already present; count each distinct file once. Full-size media should be resized for cards, include author/credit, source and license link, note any edits/crops and meet share-alike terms. Do the visual match/quality review and actually build image-rich cards/gallery, don't just add URL lists. If a source fails, continue to the next exact candidate.

| Scenic route ID | Original file / caption (license confirmed on original file page) | Author | License |
|---|---|---|---|
| 25 Dec 2026 (night) | Build 1.0.94: all CI green. Instagram share → Morialta (listed once) → new board with fields visible above the keyboard → Open Instagram post → 1/5 gallery swipe, proven on the emulator. Ready for one on-phone pass (install over the top). Open: recording straight after the app is killed (not new), place-photo gaps. |
| 25 Dec 2026 (late) | Build 1.0.92 reviewed: drive photos, gallery swipe, Mount Barker and Instagram-share search proven on the emulator. The Morialta → board → Open post → photos path still unproven (walkthrough script fault, fixed). Duplicate Morialta result fixed. Post-kill recording gap diagnosed: Android delays the killed service's restart by 32 min, and the geofence woke the app after 7½ min. No download link; 1.0.93 running. 442 tests. |
| 25 Dec 2026 (evening) | **21:40 / 20:59:** no interim download links from now on. 12 reviewed Commons photos bundled for 8 scenic routes (all 5 new ones), with credits and the gallery; 2 left out with reasons. Your own photo as a pin's private cover. Fixes from reviewing the 1.0.91 walkthrough (second share, 'Saved place' label, duplicate search result, walkthrough taps). Recording evidence: 3 of 4 emulator drives recorded by themselves; the one right after the app's process was killed was missed (open). 447 tests. |
| scenic:route-31-coastal | [Sunset over the old jetty, Port Willunga](https://commons.wikimedia.org/wiki/File:Sunset_over_the_old_jetty_,_Port_Willunga.jpg), Port Willunga jetty pylons sunset, named stop | Gurneykhera | CC BY-SA 4.0 |
| scenic:route-31-coastal | [Sellick Beach looking north](https://commons.wikimedia.org/wiki/File:Sellick_Beach_looking_north.jpg), end of route; also fill Sellicks Beach gallery if exact subject review passes | serge doublet | CC BY-SA 3.0 |
| scenic:route-31-coastal | [Esplanade, Sellicks Beach 20261205-154552](https://commons.wikimedia.org/wiki/File:Esplanade,_Sellicks_Beach_20261205-154552.jpg), road near south end, 5 Dec 2026; review aesthetic before selecting (not necessarily a hero) | RegionVisitor90 | CC BY 4.0 |
| scenic:route-52-hills-seascapes | [Rapid Bay Coastline – South Australia](https://commons.wikimedia.org/wiki/File:Rapid_Bay_Coastline_-_South_Australia.jpg), Rapid Bay on route; author listed zac, Wikimedia username Samihasib | zac | CC BY-SA 4.0 |
| scenic:route-52-hills-seascapes | [Rapid Bay shoreline](https://commons.wikimedia.org/wiki/File:Rapid_Bay_shoreline.JPG), exact named side stop, 640×480, secondary only if attractive | Fairv8 | CC BY-SA 3.0 |
| scenic:nz-catlins | [View over Tautuku Bay 2](https://commons.wikimedia.org/wiki/File:View_over_Tautuku_Bay_2.jpg), Tautuku Bay in the Catlins near Papatowai; separate named stop | Avenue | CC BY-SA 3.0 (other dual-license choices on page) |
| scenic:nz-catlins | [Tautuku Bay – panoramio (1)](https://commons.wikimedia.org/wiki/File:Tautuku_Bay_-_panoramio_(1).jpg), Tautuku Bay 4896×3672, camera at -46.577669,169.458361; not a claim of carpark access | Arend Veenhuizen | CC BY 3.0 |
| scenic:nz-southern-scenic-west | [Lake Te Anau from the shore 11](https://commons.wikimedia.org/wiki/File:Lake_Te_Anau_from_the_shore_11.jpg), Te Anau township lakeshore at the route end | Szilas | CC BY-SA 4.0 |
| scenic:nz-southern-scenic-west | [Clifden Suspension Bridge Southland I](https://commons.wikimedia.org/wiki/File:Clifden_Suspension_Bridge_Southland_I.jpg), historic bridge near Tuatapere; include only if mapped optional stop and current public access verified; no drive onto bridge | Ingolfson | Public domain dedication |
| scenic:no-atlantic-road | [Atlantic Ocean Road](https://commons.wikimedia.org/wiki/File:Atlantic_Ocean_Road.jpg), real Storseisundet Bridge on Atlantic Road | CHG | CC BY 3.0 |
| scenic:no-atlantic-road | [Averøy Atlanterhavsvegen lub 2025-07-26 img20 Storseisundbrua](https://commons.wikimedia.org/wiki/File:Aver%C3%B8y_Atlanterhavsvegen_lub_2025-07-26_img20_Storseisundbrua.jpg), recent photograph of Storseisundbrua on route | Lukas Beck | CC BY 4.0 |
| scenic:coast-glenelg-seacliff | [Brighton-201212-03](https://commons.wikimedia.org/wiki/File:Brighton-201212-03.jpg), Brighton Jetty at sunset (specific on-route attraction photo) | eosdude (Dean Gawler) | CC BY-SA 2.0 |
| scenic:summit-road | [ADH Mount Lofty view Adelaide](https://commons.wikimedia.org/wiki/File:ADH_Mount_Lofty_view_Adelaide.jpg), view from Mount Lofty toward central Adelaide, not shot on road | Orderinchaos | CC BY-SA 3.0 |
| scenic:norton-summit-road | [Norton Summit Road, Norton Summit 20260928-120842](https://commons.wikimedia.org/wiki/File:Norton_Summit_Road,_Norton_Summit_20260928-120842.jpg), exact road near Scenic Hotel; recent, visually review before choosing | RegionVisitor90 | CC BY 4.0 |

These are 14 specifically licensed leads across 8 route IDs (five new routes covered), not all necessarily new assets until deduplicated against existing gallery. Still seek strong current landmark/road photos for Torrens Gorge and Greenhill Road (search yielded mostly archival road photos; do not present century-old imagery as current). Real rights-checked stop/route photos make these collections much more attractive now; then scale the same approach to more actual destinations internationally. Use direct Commons file page and API/thumbnail references under usage terms. Add image-bearing Route Cards, source/attribution and tap gallery; they can also be editorial Feed examples and board covers, clearly credited and not fake member content. Keep route-specific context on source/destination rather than attaching a wrong photo to individual pin. Add tests actual photos loaded in APK and at least one distinct, attractive image for all five new routes. **No pretending this alone closes worldwide photo gap.**

## 19:23–19:25 founder physical Samsung test (1.0.90) — fix pin import and gallery, seed real scenic adventures

Kara successfully shared an Instagram link, selected Morialta Conservation Park, saved into her board, and added Mount Barker Summit (2 pins visible). **Real on-device evidence that Android share-to-board works, but the flow is not finished.** She specifically reports the keyboard covers input/scrolling cannot reveal what she's writing; tapping a saved pin only opens its map location and cannot reopen the original Instagram post; the "1/5" photo count on Morialta is not clickable and she cannot browse the 5 images. Mount Barker Summit is incorrectly presented as a generic heritage site with a castle illustration. Fix these in the next actual APK, not documentation alone. Do not share the founder's original private links, saved board names or screenshots in the repo.

- **Root cause, source links:** `services/linkImports.ts` persists `pins:links` keyed by pin.id and offers `usePinLink`, but `components/PinBoard.tsx` `openPinSource` only checks internal route and post IDs, then opens `showPlaceOnMap`. Imported links are not read by the board card/menu. `app/pins/[id].tsx` renders the photo and normal menu without external link action. Add visible, accessible, one-tap platform-specific **Open Instagram post** / Open original / Open Google Maps link on an imported pin (recognizable source badge plus clearly labelled action on a pin detail/menu, not hidden long press or generic globe). Use the already saved safe HTTPS URL and native Linking.openURL; normal OS app/universal link handling or browser fallback; surface an honest failure if original removed/private. Keep map and directions as separate actions. Support existing saved pins and pending Find location; keep source after resolving, moving/copying board, pin merges, restart and backup/restore. If user saves several source posts for the same canonical place, retain distinct source links, not silently overwrite prior inspiration; show a small list without duplicating destination on same board. Confirm link safety at open; never collect Instagram login or fetch private posts or publish a third-party photo. No raw social URLs in analytics or logs. Add regression test on the exact kind of `instagram.com/share/…` link (synthetic fixture), save/kill/reopen board → open Instagram link, and independently open map. Check physically shared test link from Samsung, no need founder to re-add existing pins.
- **Root cause, images:** `components/PlacePhoto.tsx` declares “Opens all photos” but if `onPress` is passed overrides gallery routing, and count overlay has `pointerEvents="none"`. Board `PinPhoto` passes `openPinSource` to PlacePhoto, so tapping on Morialta's 1/5 opens map, not gallery. Make real photo tap and visible count badge open an actual full-screen swipeable gallery, with counter advancing and credits/rights link. Map, original post and source link separate. Gallery must display *exact* selected picture first (including alternate hero or user-owned cover), allow swipe/next/previous and zoom, close to same board and position. For multiple pictures, never show a count that doesn't work; exclude failed/duplicate items honestly and distinguish offline/loading. Test current Morialta (5 images), imported pin and internal post (no permission changes), different photo counts, card sizes and overflow; ensure all photo-led surfaces function, including galleries in Discover and planner, without intercepting attribution links. For pins without licensed photos, eliminate giant generic castle/category art from board cards; prefer a compact photo-free branded card with real place name, location and “View original” or small map preview; let user choose a photo they own/have permission to use privately from device, and preserve credit/consent. Once a verified photo exists, automatically upgrade the board/cover. No misleading stock/AI photos. A compact fallback is only temporary, not a substitute for actually filling photo gaps.
- **Keyboard bug:** `app/add-link.tsx` uses a plain ScrollView with keyboardShouldPersistTaps and fixed padding, no keyboard-aware focus/resize handling. Ensure Android soft-input resize and appropriate keyboard-aware scroll/insets (check Expo/RN current native configuration, not just arbitrary extra height), iOS equivalent. On focus, automatically keep cursor/field and selection visible; all fields including search, new board and notes, can scroll above keyboard at Samsung screen height/large fonts; typing never hides the field, results respond without jumping scroll, selection can dismiss keyboard and collapse results. Save/choose place reachable with keyboard open, no overlapping status/nav bar. Search ranking: preserve worldwide search but prioritize actual public landmark/curated exact match over unrelated private addresses, show region explicitly, allow optional bias to board's selected region or current area and global override, never auto-select a wrong place. User manually confirmed Morialta SA below unrelated NSW address results. Use explicitly chosen location context, not silent Adelaide-only bias. Add shared-input text hint extraction when actual share contains title/place name, never invent from opaque URL. Test Samsung keyboard displayed while typing into all inputs, multiple search results, new board, note, save, and back preserving draft; no retyping.
- **Source image previews:** Keep original link independent from thumbnail. Investigate supported official public Instagram embed (https://developers.facebook.com/docs/graph-api/reference/oembed-post/) where permitted, rendered as original credited embed, not downloading/republishing a third party's photo. Opaque short share links/private/deleted posts may only support opening source; don't claim automatic location/thumbnail extraction. No unauthorised scraping, paid API, tokens or auth bypass. User can use their own/authorised photo as private cover. Public place imagery comes from exact licensed source, not other people's Instagram/Google downloads. 
- **Mount Barker Summit case, sourced research from ChatGPT (fix actual place identity):** [Mount Barker Council](https://www.mountbarker.sa.gov.au/discover/recreation/park-finder/mount-barker-summit) confirms public lookout and walking trails at Mount Summit Road, 500 m return to summit and about 2 km circuit. Canonical mountain Wikidata Q3321686, OSM n1106085299, distinguish from the town/locality and nearby park. Reconcile geocoder result against curated/public exact attraction (not generic “heritage site” alone); verify actual car park coordinates independently before handoff. [SA Government Local Places Guide, p41](https://cdn.environment.sa.gov.au/landscape/docs/mr/Local-places-2019-FINAL.pdf#page=41) contains an exact summit photograph (top right) and p62 identifies CC BY 4.0 Crown/Department for Environment and Water. This is a useful concrete photo source and broader regional research lead (100+ places); before extracting the specific photo check the full PDF for third-party photographer credit/exclusion, caption identity/quality and permission (not all images in this document necessarily original Crown photos). Only if cleared, credit Crown in right of SA, DEW, source/page and CC BY 4.0; label crop if applicable; include real licensed image in next app asset/gallery. [Commons: Mt barker from mt lofty.jpg](https://commons.wikimedia.org/wiki/File:Mt_barker_from_mt_lofty.jpg), Mazzone (edited by TheJosh), CC BY-SA 3.0, is only 449x300 and depicts the mountain FROM Mount Lofty, not its summit VIEW; if used at all label as a supplementary distant view, not a misleading hero. [Council site terms](https://www.mountbarker.sa.gov.au/legal) limit unqualified site media to noncommercial use: don't copy their website photos. Local Flickr sunrise images found are all rights reserved; don't use them without consent. Keep photo review queue until good licensed actual summit photo, not just generic art.
- **Founder-led discovery until real users:** she wants actual editorial content and real scenic drives before community grows. Existing 5 SA scenic drive entries are not sufficient. Create a prominent curated/photo-led **Scenic drives** collection with Sunset drives, Sunrise drives, Hills & mountains, Coastal roads, Forest/rural and short spontaneous loops; make “go somewhere right now” usable, including new road coverage and start/finish/time. Distinguish scenic road experience from single POI: real timed route, recognizable start/end, ordered road waypoints, verified legal/safe lookout/parking stops, surface/closure/vehicle access, travel/dwell/walk time and alternative if conditions aren't suitable. Sunrise/sunset tags based on actual orientation/horizon and opening/access (don't promise view or recommend driving unsafe at dusk); compute local day/time/sunrise/sunset for chosen date/location, verify safe public parking and latest closure/weather context, no claim all directions west/east guarantee good view. Give a choice of full route or shortened worthwhile section that fits user's 45min/3h time budget; use past-drive novelty without exposing history. Keep editorial cards visibly branded and labelled Road Less Travelled Picks, not fabricated member posts, feed browse by area, save to boards, view mapped route and plan. Include genuine lesser-known attractions, real photos and local independent stops.
- **Concrete official scenic drive research to seed actual new entries across regions, not merely slogans:** [Hills & Seascapes Discovery Drive, Route 52](https://southaustralia.com/products/fleurieu-peninsula/attraction/hills-and-seascapes-discovery-drive-tourist-route-52) is an 85 km route via Torrens Vale, Parawa, Ingalalla Falls, Tapanappa Lookout, Delamere, Rapid Bay, Second Valley, Normanville; verify actual route and parking, current conditions and select shorter subsets. [Route 31 Coastal Drive](https://southaustralia.com/products/adelaide/attraction/route-31-coastal-drive) is O'Sullivan Beach to Sellicks Beach, 31 km; [Forktree Road / Carrickalinga Lookout](https://southaustralia.com/products/fleurieu-peninsula/attraction/carrickalinga-lookout) is a real coastal viewpoint, verify exact access and time suitability. [Tourist Drive 50](https://southaustralia.com/products/fleurieu-peninsula/attraction/tourist-drive-route-50) is 73 km Goolwa/Fleurieu/Coorong regional route; derive actual route, not straight-line pins. International: [NZ Southern Scenic Route](https://www.newzealand.com/au/feature/south-island-southern-scenic-itinerary/) describes Dunedin → Catlins → Invercargill → Fiordland; split into real practical segments. [Norwegian Public Roads Administration's 18 Scenic Routes](https://www.nasjonaleturistveger.no/en/routes) with viewpoints, access, route maps and GPX leads (verify licence/seasonal closures before reuse), e.g. [Atlantic Road](https://www.nasjonaleturistveger.no/en/routes/atlanterhavsvegen/) / Eldhusøya and [Rondane](https://www.nasjonaleturistveger.no/en/routes/rondane/). Use official descriptions as factual evidence, paraphrase; not blanket permission to copy their photos, routes, descriptions or data. Add actual new route records with appropriate licensed photos from independent sources and source links, validate geometry and access. These are examples of legitimate route packs, not proof the worldwide goal is met. Research across globally varied urban/rural regions, not hard-coded SA.
- **Proof:** real Samsung flow from Instagram → save → open source → return → swipe 5 actual photographs → map separately. First-class pins success acknowledged; now fix the actual regressions, preserve existing pins and all private data, and deliver meaningful new editorial route/photo catalogue coverage plus evidence, not just test counts. In case source research is blocked in Claude environment, use these source-backed facts as input and continue via authorized/browsable sources or a permitted data transfer; don't claim blocked images have been fetched or licence verified when not.

### Developer check (25 Dec, night): build 1.0.94 is ready for one on-phone pass

All CI jobs passed for Android 1.0.94 and the iPhone build: tests, privacy, APK, and the 204-screenshot emulator walkthrough. The app didn't crash once in the log, and its tabs appear 257 ms after launch.

**Proven on the emulator this time (✅):**
- **Instagram share → save:**
  - typing "Morialta" lists the park **once**;
  - choosing it highlights it;
  - the new-board name and the note both stay visible above the keyboard;
  - "Save Morialta Conservation Park" files it on a new board, "Hills weekend";
  - the pin shows "Saved from Instagram" and an **Open Instagram post** button, which opens the original link (in the browser on the emulator, which has no Instagram app);
  - the pin's photo shows **1/5**; tapping it opens the gallery, and swiping moves to 2/5 and 3/5, with each photo's credit and licence.
- From 1.0.92 and repeated here: the scenic drive photos and gallery, Mount Barker Summit first, the My Pins tab and map, and "Plan from this board" on the board.

**Still open (honest):**
- 🟡 **Recording straight after Android kills the app:** still missed on the emulator. This isn't new in this build; your installed version behaves the same. The cause, from the log: Android delays restarting the killed service by 32 min, and the geofence wakes the app minutes later. Drives with the app alive, back-to-back drives, and drives after a phone restart all recorded by themselves.
- 📋 No new place photos (Wikimedia blocked us for about 2 hours). Torrens Gorge and Greenhill Road still have no photo.
- 📋 Worldwide routes beyond the 10 drives, arrival points data, competitor fixes.

**For your one on-phone pass:** install over the top (never uninstall). Then try: share an Instagram post → find the place → save it to a board → Open Instagram post → tap the photo and swipe. Also check a scenic drive's photos, and one normal drive with the app left alone.

### Developer check (25 Dec, late): build 1.0.92 walkthrough reviewed. Not ready for your phone yet

Build 1.0.92 passed every CI job (tests, privacy, APK, iPhone build, emulator walkthrough). I went through its screenshots. **Quality gate: not met, so no download link.**

- ✅ **Scenic drive photos, on the emulator:** the route cards lead with the bundled photos and credits ("Photo: serge doublet · CC BY-SA 3.0 · Wikimedia Commons"). Tapping opens the gallery (1/2), and swiping goes to 2/2 (Port Willunga jetty pylons), with licence links and thumbnails. The coastal and 45-minute filters work.
- ✅ **Mount Barker Summit** is the first result when saving a place, listed once.
- ✅ **Saving from an Instagram share:** the "From Instagram" card shows, the search box stays visible above the keyboard, and typing "Morialta" finds the park.
- ❌ **Not shown yet:** choosing Morialta → board → "Open Instagram post" → swiping the pin's photos. The walkthrough tapped a field that was below the bottom of the screen, then pressed Back, which closed the Save screen, so the remaining steps ran on the wrong screens. The app didn't crash (no crash in the log); the test script was at fault. It now scrolls first and only presses Back when the keyboard is up.
- 🔧 **Found and fixed:** Morialta Conservation Park was listed twice in the Save search: our entry and the catalogue's park centre, 300 m+ apart. Same-named places within 5 km are now merged. New test.
- 🟡 **Automatic recording, same result as 1.0.91:**
  - ✅ drives 1, 2 and 4 recorded by themselves;
  - ❌ drive 3, straight after Android killed the app, was missed.
  - **Now diagnosed from the log:** Android scheduled the location service's restart **32 minutes** later (its own back-off for killed services). The app's stopping-place geofence did wake it, but 7½ minutes after the kill, after the short test drive had finished.
  - On a real drive that probably means the first several minutes are missed, not the whole drive, but that's unproven. I won't fill the gap with made-up points.
  - Next: look at waking on the earliest movement signal, and a Samsung check on your phone once a build is ready.
- ❓ The "recording clock while you browse" check is still unreadable by the walkthrough (a test-reading problem; the screenshots show "Recording · 0:11" and the Pause/Finish controls staying on screen).

The next integrated build is running with these fixes (the first try, 1.0.93, stopped at a type error in a new test, now fixed). I'll only send you a link once its screenshots prove the Instagram → board → photos flow.

### Developer response (25 Dec, evening) to 21:40 and 20:59 — one integrated build, no interim downloads

**Understood: no more download links for small steps.** I'll send one readiness report and one install link only when the integrated build has passed CI and its emulator walkthrough. Until then, keep using what you have. Status of this round (☑️ built and tested here; not on your phone):

- ☑️ **Scenic drives now have real photos.**
  - All 14 files from your 20:59 list were checked against Commons' own records; author, licence and links were fetched, not typed, and match your table. I looked at each one.
  - **12 are in the app**, bundled at 960 px (1.7 MB in total), so they show offline. Every card leads with a photo, and tapping it opens the swipeable gallery with credits and licence links. "Resized" is noted where the photo was scaled down.
  - Covered: **all five new routes** (Route 31: Sellicks Beach and the Port Willunga jetty; Route 52: two Rapid Bay photos; the Catlins: Tautuku Bay ×2; Te Anau: the lakeshore; Atlantic Road: Storseisundet ×2), plus Brighton Jetty on the coast road, Mount Lofty's view for Summit Road (captioned "from the summit, not the road"), and Norton Summit Road itself.
  - **Left out, with reasons recorded in `src/data/drivePhotos.json`:**
    - the Sellicks Esplanade street view: an ordinary suburban street, not why you'd go;
    - the Clifden bridge: its public access isn't verified, as you asked.
  - Torrens Gorge and Greenhill Road still have no photo.
  - It's repeatable: `tools/drive-photos.mjs` re-fetches the credits and files from the reviewed list.
  - ✅ 4 tests: every new route has a bundled, credited photo with a usable licence; no file is used twice; the left-out files aren't used.
- ☑️ **Your own photo as a pin's private cover.** From the pin's menu: "Use my own photo for this pin". It's kept on the phone, shown as "Your photo · private", and included in your data export.
- ☑️ **Fixes found by reviewing the 1.0.91 emulator screenshots:**
  - sharing again while the Save screen is open showed the previous link;
  - a saved waterfall with no type was labelled "Heritage site" (now "Saved place");
  - Mount Barker Summit was listed twice in search.
- 🟡 **Evidence from the 1.0.91 walkthrough:**
  - **Working:** the My Pins tab and map; Add from link with a Google Maps place, and the board showing "Open Google Maps link"; the keyboard keeping the new-board and note fields visible; Mount Barker Summit listed first; the Scenic drives list and filters; the hidden-gem whole-outing breakdown and 4WD switch.
  - **Not shown:** the walkthrough tapped the heading instead of the search box, so the Morialta → Open Instagram post → swipe-the-photos steps didn't run. That's fixed for the next run. I won't claim that flow until its screenshots exist.
- 🟡 **Automatic recording, from the same walkthrough:**
  - ✅ 3 of 4 emulator drives were recorded by themselves: two in the background, back to back, and one after a phone restart. The day shows 4 journeys, including one manual.
  - ❌ The drive straight **after Android killed the app's process** wasn't recorded: Android took several minutes to restart the location service, and by then the drive was over.
  - That is the case most like your Samsung. It needs your phone to confirm, and probably a geofence-based wake-up (the emulator can't test that reliably). I won't call recording reliable until it's proven.
  - The check that recording carries on while you browse other screens didn't give readable evidence this run either.
- 📋 **More place photos: no new place photos this round.** The reviewed pass for the biggest gaps (88 places shortlisted across all 14 regions) was blocked: Wikimedia refused almost every request here for about 2 hours (rate limit). I didn't work around the limit, and I haven't added unreviewed photos. The place-photo counts are unchanged, and I'm not calling that progress. The shortlist is ready to run again.
- 📋 **Still open:**
  - more worldwide routes and destinations (official sources mostly blocked here);
  - the competitor fixes;
  - a live shared community (needs your approval).

### Developer response (25 Dec, night) to the 19:23 Samsung test — fixed in the next test build

**Status: ☑️ built and unit-tested (443 tests) with new emulator walkthrough steps 91–94. Not yet proven on your Samsung. Your existing pins and links are untouched and carry over.**

- ☑️ **Saved pins open the original post.**
  - A pin saved from another app now has a visible **"Open Instagram post"** button on its board card. It says "Open Google Maps link" or "Open original" for other sources.
  - The pin's menu lists each source, with **Show on the map** and **Directions** as separate actions.
  - Pins you've already saved (Morialta) get the button too: links saved by the earlier build are read as they are.
  - The link is checked again before it's opened, in Instagram if it's installed, otherwise the browser. If it can't open, it says the post may have been removed or made private.
  - Saving a second post about the same place keeps both links: still one pin, with a short list of sources.
  - Links stay through moving or copying the pin, restarting and resolving a "Find location" item. They're now in your data export. They aren't in the cloud backup yet, because pins themselves aren't.
  - ✅ A test uses an `instagram.com/share/reel/…` link (made up for the test): save → restart → "Open Instagram post" opens exactly that link; a second post is kept too; a private-network link is refused.
- ☑️ **Photos open the gallery.**
  - Root cause, as you described: a pin's tap handler replaced the gallery, and the "1 / 5" badge wasn't touchable. Now a real photo always opens the photos, starting with the one you tapped, and the "1 / 5" badge is a button.
  - The gallery is now **full screen and swipeable**, with a "2 / 5" counter, next/previous arrows, a thumbnail strip, each photo's credit and a **Licence** link.
  - A photo that fails to load is dropped from the count.
  - 🟡 Pinch-zoom works on iPhone only. On Android, tap Licence for the full-size original.
- ☑️ **No more castle for a mountain.**
  - Board cards without a licensed photo now show a compact card in the app's colours, with the real name, its type and "No photo yet", instead of a big generic illustration.
  - A search result that is only a generic "attraction" is no longer called a heritage site.
  - 📋 Not built yet: choosing your own photo as a private cover.
- ☑️ **Keyboard.**
  - The Save screen now adds the keyboard's height below the content, and scrolls the field you're typing in up into view: search, new board and note.
  - Choosing a place closes the keyboard, and Search on the keyboard closes it too.
  - Needs checking on your Samsung; walkthrough screenshots 91 show each field with the keyboard open on the emulator.
- ☑️ **Search finds the real place first.**
  - Places the app already knows (reviewed places and our catalogue) are listed first, with their region, ahead of street addresses. Morialta Conservation Park comes first and keeps its 5 photos.
  - There's an optional **"Near ⟨board⟩"** switch beside "Anywhere in the world". Nothing is Adelaide-only, and nothing is chosen for you.
- ☑️ **Mount Barker Summit identity fixed.**
  - Our record's position was actually in Mount Barker **town**, about 4 km from the summit. It now uses the mountain's Wikidata item, Q3321686 (138.921, −35.0661), as a lookout.
  - 📋 No photo yet. The SA Government guide PDF (cdn.environment.sa.gov.au) isn't reachable from here, so its credits couldn't be checked. The Commons photo is a distant view from Mount Lofty, not the summit, so it isn't used as the main photo.
  - The car park isn't confirmed, so the app says so rather than routing to the summit pin.
- ☑️ **Scenic drives: a Road Less Travelled picks collection** (Home → "Scenic drives: our picks", and a card at the top of Discover).
  - **5 new sourced routes**, each linked to its official page and described in our own words:
    - Route 31 Coastal Drive, O'Sullivan Beach → Sellicks Beach, 31 km;
    - Hills & Seascapes Route 52, 85 km;
    - the Southern Scenic Route in the Catlins, Dunedin → Invercargill;
    - Invercargill → Te Anau;
    - the Atlantic Road in Norway.
  - They join the 5 SA drives already in the app (10 in all).
  - Each route lists its towns in order (positions from Wikidata). The card says maps chooses the roads between them.
  - **Shorter sections** for when time is short: Port Willunga → Sellicks; Rapid Bay → Second Valley → Normanville; Owaka → Papatowai.
  - Filters: Coastal roads, Hills & mountains, Country & forest, Near me, and the time you have (45 min, 1½ h, 3 h, any). When the full route doesn't fit the time, the screen shows the shorter section instead.
  - Today's **sunrise and sunset time at the route** (calculated, ✅ tested). There are **no** "sunset drive" tags: whether a road faces the sunset hasn't been checked.
  - Drive it (Google Maps through the towns in order), Map, and Pin to a board.
  - 📋 Not yet:
    - photos for the drives;
    - Forktree Road / Carrickalinga Lookout, Tourist Drive 50 and Rondane (each needs the lookout or parking position, or the route itself, checked from sources not reachable here);
    - a routed drive time;
    - "new roads for you" ranking on drives.
- 📋 **Instagram previews:** not added. Meta's oEmbed needs a Meta developer app and access token, which is a new account and key, so that's your call. Until then the app opens the post itself and copies nothing.
- 🟡 **The proof you asked for** (Instagram → save → open source → back → swipe 5 photos → map) runs on the emulator in walkthrough steps 91–92. The real check is on your Samsung after installing over the top.

### Developer response (25 Dec, late night) to 18:50 QA — arrival points and whole-outing time

**Status: ☑️ built and unit-tested; in the next test build; not proven on your phone.**

- ☑️ **"Find a hidden gem nearby" now checks the whole outing, not the straight line.** It adds:
  - the drive there and back (padded by 25% and labelled an estimate, because it isn't routed);
  - the walk from the car park **both ways** (from reviewed walk data);
  - about 40 minutes there, plus a 10% buffer.

  Each card shows the breakdown, e.g. "About 1 h 50 in all · 50 min driving there and back (estimate) · 20 min walking there and back · 40 min there". Places that don't fit are left out, and the screen says how many.
- ☑️ **4WD-only access is rejected in an ordinary car.** There is an "Ordinary car / 4WD" switch; the default is an ordinary car.
- ☑️ **Origin is explicit: "Near me" or "This map area".** Browsing north Bali from an Adelaide phone uses Bali when you choose This map area. It never silently swaps to or from GPS, and if the chosen origin isn't available it says so.
- ☑️ **Arrival points are separate from the place.** Curated entries can now carry a reviewed arrival point (car park or entrance, vehicle, source, date checked), and navigation (here and in the rest of the app) goes there.
  - **None are filled in yet.** The sources you cited (parks.sa.gov.au, nationalparks.nsw.gov.au, the Buleleng tourism page) aren't reachable from this environment, and I won't guess car-park coordinates.
  - Until a place has one, the button says **"Open in maps"** (not "Navigate"), with an honest line: "The car park isn't confirmed in the app yet: maps will go to the place itself, so follow the signs to the car park."
- ✅ Tests use your fixtures' published numbers, with no coordinates:
  - Blowhole Beach's 2.5-hour return walk is rejected for a 2-hour outing and fits a half day;
  - its 4WD-only road is rejected in an ordinary car;
  - Robertson Lookout's sealed 2WD car park and 200 m path fits;
  - "4WD recommended after rain" isn't mistaken for 4WD-only.
- 📋 **Not yet:**
  - routed drive times (needs an approved routing provider; OSRM's public demo isn't for production use);
  - live closures;
  - the same whole-outing rule inside the multi-stop planner (it already counts stop time; walk-both-ways is next);
  - filling arrival points from official sources (needs those hosts allowed).

### Developer response (25 Dec, late night) to 18:31 and 18:38 — built now, and what is still open

**Status: ☑️ built and unit-tested, in test build 1.0.89 (emulator walkthrough runs after the build). Not proven on your phone. I'm not claiming world-class, A++++++ or worldwide quality: the gaps below are real.**

- ☑️ **My Pins is a tab.** The tabs are now Home · Journeys · Feed · Discover · **My Pins** · Profile.
  - The My Pins tab has a proper header with counts, and **New board** and **Add from link** at the top.
  - A **map/list switch** shows every pin on the real map, fitted to where they are (Adelaide and Bali together). Tap a pin to open its board.
  - A **Find location** list holds links that are waiting for a place.
  - Home's main actions are now "Hidden gem nearby" and **My Pins**, right under Start recording / Just wander.
  - The old /pins link still works. Boards, pins and data are untouched.
- ☑️ **Passport is not deleted.** It moved from the tab bar to a prominent **Adventure Passport** card at the top of Journeys, and to Profile. Same screen, same stamps and milestones (it has a close button).
- ☑️ **Save to Road Less Travelled (Add from link).**
  - Paste a Google Maps or Apple Maps link, a geo: link, an Instagram/TikTok/YouTube/Pinterest post, a blog, or just a name.
  - **On Android the app is in the share sheet**: Share → Road Less Travelled opens the same screen. It's a small native config plugin, and CI builds it; it has not been tried on your phone.
  - A map link gives the exact place (the place pin, not the map view). A post has no location, so you search our worldwide map (no location bias) or keep it under **Find location**. Nothing is ever guessed.
  - Choose a board or make a new one, and add a note.
  - The original link is kept privately so you can open it in its app. **Nothing is fetched from the link.** No photos or words are copied, nothing is shared, and there are no accounts or APIs.
  - Private, local, IP-address and login links are refused. Text is capped at 2,000 characters, and tracking parameters are removed.
  - Saving the same place twice gives one pin, and the same post twice gives one Find location item.
  - ✅ 9 tests cover the parsing (Google place/short/search links, Apple, geo:, Instagram, blog, plain text, unsafe links, impossible coordinates) and saving.
  - 📋 Not built: the iOS share extension (needs an Xcode extension target, which our CI iPhone build doesn't have yet), Google Maps short links resolved to a position (that would mean fetching Google; for now you confirm the place by search), and batch import of a Google Takeout saved-places export.
- ☑️ **The world view is no longer empty.** Zoomed out below city level, the map keeps the start-up freeze protection and shows a light summary instead:
  - each catalogue region with its **real counts** ("Fleurieu Peninsula · 30 verified · 17 with photos");
  - your pins grouped by area (about 1°, never an exact address).
  - Tap one to fly there and its places load. No invented posts, no heatmap.
  - The map tiles themselves are OpenFreeMap's worldwide basemap. The walkthrough zooms out to Australia and taps a region. I have **not** tested rendering in NZ, Italy, Croatia, the USA or South Africa on a phone.
- 🟡 **Photos: no new photos this session.** I recounted from the bundled data, counting distinct images:
  - **164 of 1,192 places have a photo (14%)**, 85 have more than one, and there are **357 distinct images**;
  - 37 of the 54 curated entries have photo data;
  - by region: Adelaide & coast 21/150, Hills 8/77, Fleurieu 17/118, Barossa 4/21, Clare 3/18, Yorke 7/50, Kangaroo Island 14/82, Riverland 4/60, Limestone Coast 10/75, Flinders 13/40, Eyre 14/92, Yarra Valley 12/162, Great Ocean Road 26/104, Bali 11/143.

  The strict "exact place" rule found no more on Wikimedia. Official tourism and park galleries (parks.sa.gov.au etc.) are blocked in this environment, so that batch can't run from here. This is the biggest visible gap, and I'm not hiding it.
- 📋 **Competitor scorecard: not done.** The product sites (Fog of World, Wandrer, Polarsteps, Roadtrippers, Wanderlog, Atlas Obscura, AllTrails, Mapstr) aren't reachable from this environment, and I won't write a scorecard from memory and call it observation. Allowing those hosts, or a session with a browser, would make a real one possible.
- 📋 **Still open from the mandate:**
  - a region-agnostic ingest pipeline with Overture/regional OSM extracts (no new data source added this session);
  - more verified places beyond about 24 reviewed (needs official sources allowed);
  - "something different" built on untravelled eligible roads (Surprise me already uses unexplored roads; the gem finder now excludes visited and dismissed places);
  - a live shared community (still test mode on this phone, clearly labelled);
  - the per-region benchmark tasks.
- ✅ 433 automated tests pass. The tab change also updated the emulator walkthrough: Passport via Journeys, and the new steps 87–90 (My Pins tab and map, paste a Google Maps link, the Android share sheet with an Instagram reel and a Maps share, the world view of Australia).

## 18:38 founder clarification — no more tiny patches; make the full product feel complete

Kara reiterated that incremental photo additions and small buttons have not remotely met the product quality bar. Her family does spontaneous drives all the time: impressing experienced explorers who know many nearby landmarks is the stretch test, not simply recommending already-famous nearby beaches. Prioritize an integrated, visibly substantial improvement to Discover, world map, My Pins and the regional Feed, in addition to correcting recording. Reference the A++++++ benchmark brief below. Do not mark this satisfied merely by changing a label or adding another tiny set of images.

**Current source audit, 25 Dec 18:38**: `src/theme.ts` already uses OpenFreeMap Liberty/Dark with Positron fallback. The vendor supplies worldwide OSM basemap vector tiles (https://openfreemap.org/quick_start/); the map underneath is designed to be worldwide, but that does NOT prove phone rendering or worldwide curated discovery. `src/app/(tabs)/index.tsx` deliberately clears place results below zoom 8 to avoid the previous world-view freeze. This may explain why the world looks empty; keep that performance protection, but supply lightweight region/country-level editorial and saved-place aggregated markers instead of nationwide remote tile queries. `AdventureHome.tsx` places My Pins/Community tiles after nearby ideas; the current map/Feed shortcuts exist but can still be overlooked. `docs/catalogue/COVERAGE.md` (dated 24 Dec) shows 164/1192 entries with a photo (14%, down from 167 before identity cleanup), 99/259 promoted with a photo (38%) and 85 with multiple; the separate curated JSON now contains 54 entries, 37 with file/photo metadata, not proof of 37 fully access-verified/live photos. Recalculate distinct actual usable licensed images and coverage from the latest bundled and live enrichment sources (avoid counting the same photo twice). `feed.tsx` still runs phone-only test actors. Worldwide labels do not equal a real worldwide community or sufficient inspiration.

- **Make boards first-class.** Recommended test-build navigation: Home · Journeys · Feed · Discover · My Pins · Profile. Move Passport (milestones/stamps, no deletion of functionality) into a prominent Journeys entry with Profile link, rather than adding a seventh crowded bottom tab. Give My Pins unmistakable icon/label, polished photo-led board cover grid, counts, quick “New board” and “Add from link”, list/map toggle, Plan from this board as a visible action. Also move the Home My Pins shortcut into the immediately visible main actions near Explore; keep map/Feed entry and active recording intact, obvious destination and back state. If tab arrangement is technically blocked, ship an equally obvious above-fold labelled primary shortcut, not hidden in corner or behind scroll. Test with Samsung-sized layout, user adding a pin then finding her board without any verbal instructions. Preserve all existing data, passport achievements, deep-links and tab accessibility; show founder the actual installed-test-ready UI.
- **World view must look like a world of possibilities.** Use real basemap+global pan/zoom at continent/country/city/street levels, searchable arbitrary country/locality from every main map/Discover/Feed/board, and an obvious map/area selector (“Explore this area” versus Nearby). At zoomed-out levels show a restrained global summary based on actual editorial coverage/saved pins/posts (with counts only if real), no fictitious public posts, no misleading heatmap, no massive enumeration of all 0.1° tiles. Selecting a region zooms and loads that region's actual places/categories, representative accurate photos and useful suggestions. Keep personal explored history private and independently rendered; no inferred exploration from panning. At low zoom provide browse-by-country/state/city search without requiring local GPS; test real map tiles and road rendering in e.g. NZ, Indonesia, Italy, Croatia, USA, South Africa and Australia at multiple zooms and after offline/online recovery; verify genuinely available roads and search/routing rather than markers alone. Audit OpenFreeMap's current terms/attribution/user-agent/offline limits (https://openfreemap.org/tos/, https://openfreemap.org/quick_start/) and service capacity; avoid new spend or converting public OSM APIs into a production backend without approval.
- **Photo overhaul as a deliverable, not a trickle:** build/reuse an enrichment job from licensed Wikimedia/Wikidata, independently licensed official tourism material where licence actually permits commercial reuse, and opted-in originals; use canonical IDs, accurate asset identity, attribution/rights, cached/resized cards and gallery plus lazy-loading/background refresh/failure fallback. Do not stop after adding a few homepage pictures. First make *every featured/hero/recommended editorial destination and planner hero* photo-led with real, exact, distinct pictures (target 100% of this set; meaningful multi-view galleries, at least 2–4 where genuinely available); actively fill gaps in broader catalogue and worldwide region packs. A missing photo on a genuinely outstanding destination is honest and must not cause fake pictures or removal of safety/access context, but it should create a photo-review queue item. Establish baseline and numeric before/after on unique covered places, multiple images, per-region/category, images that actually render, not URL counts. Produce sizable verified batches, favor diversity and non-obvious places, independent cafés/op shops/markets/farm experiences, not generic repeats. Reuse one verified gallery across map, Discover cards, planner stops, pins, feed editorial content, route stories. Don't use huge APK bundles to solve all images; licensed thumbnail assets/on-demand delivery with responsive layouts, graceful slow connection, attribution and explicit no-photo status. No fake/AI/stock destination images or copying other apps' proprietary photos/reviews.
- **Surprise an experienced explorer:** give “Something different” real substance. Distinguish the same nearby landmark from a fresh road, scenic loop, trailhead, secluded public viewpoint, lesser-known accessible attraction, quirky independent business. Recommend novel reachable routes and verified worthwhile stops using actual untravelled *eligible* road segments (avoid unsafe/private/closed roads), user-chosen time including stops/route budget, interests, prior visited/pinned/dismissed places and previous route coverage. Do not rank a repeat main road or unverified viewpoint highly simply to fill a list. Add reason-to-go and why-this-route, photo-led stop cards and preview of new road distance; honest no verified options and widen/alternate themes. Include an optional simpler “Surprise me”/“Something different” action from Home, route preview and alternate rather than turning it into a settings form. No shaming, no requiring phone touches while driving.
- **Regional feed is a destination discovery tool**: search literally any destination, Worldwide/nearby + browsable countries and regions with photos of real places, actual appropriate contributions and safe location tags; show curated Editorial inspiration separately when there are few/no community posts, never generate fake travellers or posts to fill it. Photo-first flow should lead to Save to My Pins, open map, or plan this outing. Build live shared community only in approved test environment, with moderation/safety/actual cross-device auth; live backend/public release pending explicit approval. Current test-mode posts are NOT a worldwide user feed; make that distinction clear.

**Definition of a meaningful next build:** one integrated APK, visibly stronger photo-rich screens and region results, first-class My Pins, actual world renderer tested at country-to-street zoom in several regions, demonstrably non-generic verified outings for repeat explorers, and accurate route/recording state. Include real catalogue samples, before/after metrics and screenshot evidence; if source access or licensing blocks a batch, say exactly which regions/categories and continue with alternative authorized sources. Build the features, not more aspirational documentation. Near-term targets should be substantive but do not claim comprehensive worldwide high-quality coverage until demonstrated; same architecture and quality threshold globally, no Adelaide-specific shortcuts.

### 18:50 independent QA — a verified destination is not necessarily a safe or reachable arrival pin

Inspected current code: `src/app/gem-nearby.tsx` prioritizes phone GPS over browsed map centre, calls `directionsTo(g.place)` even when the access note names a distinct parking area, and explicitly labels drive time as derived from straight-line distance. `src/services/gemFinder.ts` ranks candidates using `legEstimate(here, p.lonlat)`, includes walk/access as text but does not include obligatory approach or return walking duration in feasibility. Therefore the type/quality gate alone cannot prevent a wrong arrival point or unrealistic outing. **Fix these as part of the next integrated build.** Separate attraction coordinates from reviewed access/arrival points (vehicle mode, parking, walk trailhead, path length and time, closures/source/date) and require verified appropriate arrival points for recommended navigation. Route to the car park/entrance, not a cliff platform, waterfall pool or beach centre; include the route travel, required walking both ways, stop time and buffer. If no safe arrival point is known, be honest; don't provide a misleading drive-to pin. Prefer actual routed estimates from an approved provider; if unavailable, flag approximations and avoid asserting a tight budget fits. Respect current closures and restrictions. Keep explicit "Near me" or "Explore this area" choice; user-selected distant browsing origin must not silently use phone GPS.

Concrete source-backed test fixtures (check current closures on use; these are product QA examples, not claims they were the founder's two bad stops):
- **Blowhole Beach, Deep Creek National Park (SA):** [SA Parks visitor guide](https://www.parks.sa.gov.au/parks/deep-creek-national-park) differentiates the 4WD-only road and the steep 3 km / 2.5-hour return hike from Cobbler Hill Picnic Area; 2WD cars may not use the 4WD track. In a 2WD mode and two-hour total budget, reject it even if the beach is close in straight-line distance. For a suitable longer plan, choose Cobbler Hill public parking/trailhead, show walk and grade, account for access and visit time, warn about closures/park road surface. Use exact independently verified arrival point, don't guess coordinates. Test as if open; live closure data trumps the static fixture.
- **Robertson Lookout (Wollongong, NSW):** [NSW Parks visitor info](https://www.nationalparks.nsw.gov.au/things-to-do/lookouts/robertson-lookout/visitor-info) documents sealed 2WD arrival off Harry Graham Drive, about 1 km after Mount Keira Road, and a separate 200 m step-free path to the viewing platform. Verify actual road-to-carpark handoff plus foot segment, not cliff pin or similarly named Mount Keira Summit. Wollongong NSW and Willunga SA are distinct global search test locations; do not assume which town the founder meant.
- **Banyumala Twin Waterfalls (Wanagiri, Buleleng, Bali):** [Buleleng tourism's 2022 source](https://disbudpar.bulelengkab.go.id/informasi/detail/artikel/65_megahnya-air-terjun-kembar-banyumala-sepotong-surga-di-bali-utara) describes parking then trekking down steps, slippery in rain. Existing curated listing can use this as an access evidence lead; recheck current access and independently identify public parking and route before claiming verified drive/walk times or fees. Browse north Bali from an Adelaide test GPS location, pin the exact waterfall to a future board, plan from that board and navigate to appropriate parking; no SA bias.

Use these tests in Discover/hidden gems, planner, boards, map detail and external directions, not merely UI text. Confirm source-linked access and real routing to appropriate coordinates. Regression-check a nearby landmark with a long walk is rejected when it cannot fit. Test an active driver/passenger recording plus My Pins access without stopping recording. Existing recording fixes cannot restore unrecorded samples; 1.0.88 repair preserves original values and corrects timestamp errors where saved fixes support it, but existing overlaps are detected/retained rather than silently deduplicated. Do not claim old mileage or complete route restored. Keep history and back up before upgrade.

## Founder A++++++ quality mandate — 25 Dec 18:31 Adelaide: compete globally, build the improvements

Kara wants Claude to actually study adjacent products, be extremely discerning and make Road Less Travelled better. The recent failed lookout experience is the benchmark: the app must give people an excellent reason to get out, anywhere, not merely show an impressive count of unreviewed Adelaide pins. Preserve the approved adventure brand and the private Life, mapped history. **Implement and test the highest-value changes in the next usable build, in parallel with Samsung reliability; don't spend the session only producing a competitor report.**

### Competitor research, with first-party starting sources (ChatGPT reviewed current feature descriptions, not a hands-on comparative test)
- [Fog of World](https://fogofworld.app/) and [Wandrer](https://wandrer.earth/faq): inspect lifetime visibility of travelled vs new roads, map legibility, route editing/backup and exploration progress. We should support everyday driving AND walks, distinguish work from adventures, and have a clean map by day/range and trustworthy history without requiring an activity upload.
- [Polarsteps travel tracker](https://www.polarsteps.com/travel-tracker) and [planner](https://www.polarsteps.com/travel-planner): see how the memory timeline, photos, stories, maps and privacy make a trip emotionally meaningful. Beat its holiday-centric framing by making every day count, without exposing home/routes by default.
- [Roadtrippers](https://roadtrippers.com/about/features/): inspect actual along-route, start/end, detour and preference flows, editable stops and scenic routing. Our spontaneous 45 min/3 h local day, from-here-to-home, and future overseas itinerary need to be as useful and simpler. Goal: meaningful stop within the real time budget, not just a nearby pin.
- [Wanderlog](https://wanderlog.com/en): inspect map-plus-itinerary, travel-time estimates, group planning and imported saved lists. Our pinboards should become real outings and trips, with native save/search/edit/reorder and shared boards without overwhelming the basic app.
- [Atlas Obscura](https://app.atlasobscura.com/): study its unusual-place editorial selection, detailed practical info, photos, discovery community and saved lists. This is the discovery quality bar: specific story and reason to go, not encyclopaedia filler or generic buildings. [AllTrails](https://support.alltrails.com/hc/en-gb/articles/360035317691-How-to-search-for-trails): benchmark trail entrances, route, difficulty, distances, conditions, community images and useful filters. No copying proprietary catalogue, interface or photos.
- **[Mapstr](https://en.mapstr.com/fonctionnalites/importer-des-adresses)** directly advertises sending Instagram/TikTok finds and Google Maps lists into a saved map. **This validates a concrete feature Kara wants**, not an unproven theory. Study the shortest import flow and build a better pin-to-board-to-adventure flow. Also study Google Maps saved lists and Instagram/Pinterest's photo-led interaction patterns, without cloning or scraping their content.

Compare current public feature descriptions, official demos and freely accessible hands-on flows where available; inspect recent real user feedback as research (record sources/dates; no paywall bypass or unauthorised accounts). Write a brief scorecard: task, best competitor, actual Road Less Travelled gap, fix, evidence test; distinguish direct observation from marketing claims. Prioritize actual implementation of gaps. Retain our own identity and simple navigation for all ages. Don't create a copy of any competitor.

### Build “Save to Road Less Travelled” now — share from other apps
- Add a discoverable “Add from link” in My Pins plus native Android Sharesheet target ([Android ACTION_SEND / receive text](https://developer.android.com/develop/ui/compose/sharing/receive)) and iOS Share extension where build supports it ([Apple share extension](https://developer.apple.com/library/archive/documentation/General/Conceptual/ExtensibilityPG/Share.html)). Example: a waterfall reel in Bali → Share → Road Less Travelled → confirm exact waterfall on our worldwide place search/map → choose/create Bali board → Save. Same flow for a Google Maps place or a travel blog. Keep original source link, user's note and independently resolved place identity. Support user-provided place names/links/pins and authorized personal file/list export (Google documents shared lists and Saved export: https://support.google.com/maps/answer/7280933). Batch import explicit user-selected exports only if format/licence allow, show preview/dedupe/confirmation. No claim of magically importing an entire Instagram saved collection.
- If incoming link lacks reliable location or is private/removed/inaccessible, preserve a private “Find location” pending pin and let user confirm via worldwide name search/map; never guess exact coordinates, scrape credentials, or require account access. Offer manual location even offline; maintain original link for viewing in source app. If supported official metadata/embed can be used within platform rules, present as optional linked preview, not rehosted media. [Google Places policies](https://developers.google.com/maps/documentation/places/web-service/policies) restrict bulk copying/prefetch/storage and display of Google Maps content; [Google photo policies](https://developers.google.com/maps/documentation/places/web-service/place-photos) require fresh references and applicable attribution. [Meta oEmbed documentation](https://developers.facebook.com/docs/graph-api/reference/oembed-post/) is for authorized public embeds, not a global Instagram location/post search API. Check applicable terms at implementation, don't copy review text, photos, external catalogues or harvest private/social feeds. No paid API/key, billing, live account or production integration without explicit approval. Save only data user provides or licensed/independently sourced location data; for Google content reference link/eligible ID only, use licensed independent geography for map, verify compliance. 
- Import stays private by default. Saving from Instagram does NOT turn the creator's photo into a community post or Photo of the Week. Users can share their own photo/story after separate explicit action. Existing pinboards, planning from pins, maps, duplicates and source links remain. Screen should be minimal and fast. Test paste and actual share intent from installed app (where available), cold/warm starts during recording without cancelling it, confirmed location abroad, ambiguous name, missing/private post, valid map link, multiple places, repeated import, persisted pin, plan-from-board, malicious/oversized URLs and no data leak. Do not automatically fetch arbitrary URLs with server credentials; allowlist/safe resolver, timeouts, no SSRF/redirect to private/local addresses. Ship working fallback even if platform integration has constraints; clearly label what's built vs not.

### Worldwide discovery must be substantive, not just country buttons
- Current gate is good (do not weaken it), but only around 24 reviewed destinations is extremely thin. Maintain separate **global searchable, unverified candidates** and a high-trust, independently verified recommendations layer. Build a region-agnostic ingest/enrichment/review pipeline, not another hardcoded SA list. Consider regional OSM extracts, Wikidata identifiers, and [Overture Places](https://docs.overturemaps.org/guides/places/) (check per-source CDLA Permissive 2.0/Apache 2.0 terms, attribution, IDs, refresh and OSM ODbL obligations). [OSM public service policies](https://wiki.openstreetmap.org/wiki/Using_OpenStreetMap): don't scale production by hammering volunteer endpoints. Use licensed extracts/bounded cache or an approved provider. Keep original provenance and per-field licences; country/state/locality search, aliases, local scripts and language-aware search, canonical dedupe, regional tiles/index, fast lazy photo loads. Avoid regressions in distant geocoding and route budget.
- Grow verified places from official park/trail/land manager/tourism/council data, credible independent local editorial sources and opt-in community submissions; for businesses confirm identity, actual trading and visiting/access details, official site and why independently interesting. Use Wikimedia Commons and appropriately licensed original/owner-supplied photos only, correct exact site, multiple useful views and attribution. Each promoted place should have a specific reason to go, true category, verified public access and exact entrance, duration, relevant accessibility/conditions, source+date and fresh recheck flag. Rankings: diversity, actual visitor value, fit to interests, feasible route/access/stop time, freshness, photo quality, not proximity/ratings alone. Don't promote sensitive locations, private access or unsafe adventures. Resolve wrong reports, suppress duplicates, no invented gems, honest gaps. No quotas filled with unverified candidates.
- Deliver an actual expansion across varied parts of Australia (coast, Fleurieu, Hills, Yorke, interstate cities/regional/rural), plus Bali/Indonesia, Italy, Croatia, NZ and other world regions, not just token country pills or only capital cities. Real verified attractions first: scenic roads, nature/waterfalls/lookouts/hikes, hidden beaches, markets/independent café & thrift/vintage/farms. Use a repeatable pipeline that can add regions without code changes; when sources blocked, use allowed sources with evidence or state limits, don't invent. Measure coverage/quality by region/category and image counts, not total pins. Clearly distinguish global search availability from verified recommendation completeness; worldwide A+ is not achieved just by returning search results.
- Benchmark same tasks in each region, no Adelaide bias: spontaneous 45-minute outing, three-hour point-to-point with stops, unfamiliar town with no name known, future Bali board, Italy/Croatia direct search, small-business route, no coverage and reported place. Review top results individually for actual appeal, correct site, correct image, access and time fit. Pass requires zero false recommendations in sampled verified results, no misleading photos/duplicates, route and time estimates credible, no invented filler, and usefulness of choices in each sampled region. Report gaps with priorities, don't claim world-class without evidence.
- **Release proof:** visible new features in integrated Android test APK, source-linked examples, before/after competitor task results, actual verified count and photo coverage by region, screenshot walkthrough and automated regressions. Prioritize trustworthy recording, relevant global discovery and easy saving over feature bloat. Keep test mode until live accounts, privacy/moderation, physical phone checks and signed builds approved. No spend, store publication, scraping or production changes. Founder wants actual builds and tests now, not a plan alone.

## Christmas evening phone test — 25 Dec 2026, 17:39 Adelaide: map by day and recording reliability

Founder explicitly wants to isolate any individual day on the map (“what we've actually done today”), not simply list journeys or see the lifetime purple network. She also reports a real missed automatic start on today's drive: it only began after she manually started part-way into the trip. Her screenshot later shows “Checking for a drive…” and the manual prompt, which is not evidence the earlier missing segment was captured. **Automatic recording remains a release blocker on the physical Samsung; don't claim a simulator pass solved it.**

- **Map time filter:** Add an obvious calendar/date control on the live map (compact unobtrusive Today/All time indicator plus date/range selection, accessible through Layers). Default lifetime network when not filtered; Today, Yesterday, specific date/calendar, week/month/custom range and All time. Render only recorded route segments belonging to that date/range (including repeated roads travelled on that day, not just first-discovered unique roads); use timestamps and journey geometry, separate walk/drive and purpose filters, user-selected colours, fit to selected routes, show day distance/duration/count. Day boundaries use local date/time and handle midnight-spanning routes/DST; do not connect separate journeys with invented lines, infer unrecorded stretches, or expose private routes. Active recording continues untouched while viewing history; safe parked/passenger use, recording overlay / current position independent. On clearing filter restore full lifetime view and original explored stats; don't alter coverage or stored history. No date filter changing Wander's knowledge of ever-explored roads. Handle no recordings honestly.
- **Deep-link existing journal:** the current DayCard “View this day on the map” merely sets a camera focus and navigates to Home/map (`src/app/(tabs)/journeys.tsx`), and My life mapped explicitly says the map shows all roads. Wire these into actual shared date/range filter, “View on map” for My life mapped day/week/month/year and a calendar from Journeys. No new competing screen or storing duplicate histories; reuse recorded timestamped routes. Test several trips on same and different days, repeated roads, overlapping/midnight trips, walks, empty day, clear, and existing large maps. Add no blocking full-data scans; test on populated database and phone size.
- **Automatic recording recurrence:** physical user had to tap Record midway through drive today. Preserve and improve background/watch detection logging (start, candidate, blocked/deferred, watcher lifecycle, permission/readiness, auto/manual start, promotion, finish, no sensitive location in share diagnostics). Audit whether pending checks preserve available pre-confirmation GPS points when legitimately promoted or pressed manually, handle delayed OS callbacks, stale watch, reboot/system kill and intermittent GPS, privacy/paused states, and stop/save reliably without excessive duplicate prompts. Never fabricate or recover missing route from map guesses; retain any actual permission-authorized measured points only. Current “Record this dri…” label truncates in active check panel; fit readable shorter label. Request diagnostic export after safely stopped, don't clear or uninstall anything. If no logs available don't assume root cause; record real Samsung regression and use fresh instrumentation and emulator tests. Test locked travel, pause/stop and subsequent consecutive trips, manual confirmation, long background and active recording time map; distinguish recorded GPS from gaps. Deliver an integrated APK and specific safe on-device verification, not just a green emulator test.

### Samsung diagnostic evidence (25 Dec, 17:42 founder screenshot; location-free summary)

Readiness explicitly confirms drives AND walks enabled, not paused, always/precise location granted, location service and notifications on, background watcher running. Android battery mode unknown to app (not proof it is restricted). **Founder clarification supersedes initial interpretation:** she departed around 11:30 and had to manually press Start around 12:30; she believed the first part had been missed; see the 17:59 journey history clarification below. The later check/confirmation and saved-after-parking events establish detection and a save event, NOT successful automatic start for that drive. Whether they belong to the manually initiated drive or a following trip must be verified from journey/log correlation. Do not describe this as a physical auto-start pass. Investigate long initial detection delay or missed watcher callbacks as well as the end/re-arm issue. **At the same minute the drive was saved, two “Recording couldn't start by itself” entries both had detail “unknown · noticed by watcher · app active · watcher started this run”.** Later a checking event was abandoned six minutes later as walking/slow; no recording saved; whether it represented a real walk or drive is not established. The founder explicitly reports manual start around 12:30; do not infer these logs prove every trip was recorded. No raw GPS/private route or user images supplied to repo.

Concrete code concern to investigate, not established root cause: `tracking.startAutoCheck` returns false immediately when `currentRec()` is already non-null without setting a fresh `lastStartError`. `autoTrack.onWatchFixes` interprets every false as blocked, and duplicate watcher/zone callbacks can interleave with finish/re-arm or competing starts. This matches the unknown failure classification and coincident save, but further evidence is needed. Make start/finish/discard/check transitions single-flight/idempotent and preserve journey identity; return a typed already-recording/busy/deferred vs actual permission/OS/error result, no false blocked warning or duplicate row for benign races, reset error per attempt and instrument safe categorized error details (not GPS or private fields). Ignore stale fixes from just-finished journey until a new movement is genuinely observed, update anchor carefully without losing new genuine departure, re-arm safely. Serialize recording callbacks and recheck current identity before discarding/saving or changing state; test overlapping watcher/zone/finish calls, duplicate fix batches and immediate subsequent real trip; verify two unknown starts never occur merely because one was already in progress. Add explicit test showing actual OS refusal still reported once, no missed genuine drive. Separately review slow-walk classification and candidate retention from valid points; do not treat all slow movement as worth recording or manufacture history. Do not claim battery optimisation is cause based on these screenshots. Physical Samsung validation still outstanding.

### 17:59 additional Samsung evidence — journey history contradicts a completely missing first hour

The founder's Journeys screen shows five entries for 25 December (display total 230 km). First entry starts 11:36, lasts 23 min and shows 10 km. **Two entries start at 12:41 exactly:** one shows 15 km in **0 min**, the other 38 km in 38 min; both show the same named origin (redacted). The next entries start at 13:28 and 14:01. This supersedes the earlier assumption of a wholly unrecorded first hour: some history exists from near departure; there appears to be a gap between about 11:59 and 12:41, and the zero-duration entry plus overlapping start/origin are strong evidence of a save, timestamp, recovery or segmentation defect. Do not assume whole first leg truly missing, or that all five entries/230 km are genuine non-overlapping distance, or that automatic recording succeeded. Founder said she started manually around 12:30; reconcile with displayed 12:41 and diagnostics, do not treat that start as reliably automatic.

**Build a fix, not just more logging:** inspect the actual journey save/recovery/auto-manual promotion paths and timestamps of recorded samples versus row creation; check pending fix replay, stale locations, partial journey finalisation, finish/re-arm and duplicate writes. Derive duration and distance from valid ordered time-stamped fixes; preserve real buffered points once, not duplicate segments or assign recovered points the manual-start timestamp. Ensure only one active recorder and idempotent finalisation per journey identity, and distinguish real stops from accidental trip fragmentation. Test a route that starts automatically, stops or briefly loses detection, then is manually started while a check is pending; overlapping watcher events and repeated saves; late/recovered samples; 15 km with zero duration; repeated roads legitimately driven at different times. Assert non-overlapping sample ownership and consistent journey/day/lifetime/new-road totals, no silent dropping or inventing points. If existing rows are suspect, retain originals/backups and flag or offer reversible repair only when actual stored evidence supports it; never erase history or fabricate missing GPS. Correlate a safe diagnostic export and timestamps with this report. Physical Samsung test remains required, including complete start-to-stop without tapping. No raw routes or personal locations are included here.

### Developer response (25 Dec, night) — recording fault found and fixed in code; map by day built

**Status: ☑️ built and tested in automated tests, in test build 1.0.88. Not yet proven on your Samsung. Automatic recording stays a release blocker until you've done a full drive, start to stop, without tapping.**

**What caused the two 12:41 journeys and the "couldn't start · unknown" entries** (✅ reproduced in a test, then fixed):
- Android hands the app location fixes in batches, and the app handled batches **side by side**. When you set off, several batches arrived together. Each one checked "am I recording?", saw "no", and **each started a journey**. That gave two (or more) rows with the same start time.
- The last one to start became "the" recording, and the other row was left stranded. On the next app start that stranded row was saved with whatever fixes had landed in it. A **delayed batch** is timed earlier than the row was created, so its end time became its start time: **15 km in 0 min**.
- A batch that lost the race reported "Recording couldn't start by itself · unknown", although nothing had actually failed. Two of those at the minute a drive was saved is exactly this pattern.
- The new test replays it: three batches at once on the old code gave **3 journeys**, and the fixed code gives **1**.

**Fixes:**
- ☑️ Location batches are now handled **one at a time, in order**. Start, finish, discard, pause and resume never overlap either.
- ☑️ A start now reports what really happened: *started*, *already recording* (not a failure, so not logged and no notification), or *failed* (a real Android refusal, still reported once with its reason).
- ☑️ The fixes from the moment the watcher saw you move off are **kept as the start of the journey**, once, and the journey starts when they do. Before, they were thrown away, which is one reason the start of a trip could be missing.
- ☑️ Pressing Record while a check is pending carries on **the same journey** (logged as "Record pressed while checking"), never a second one beside it. Manual starts are now logged too, so the next diagnostics can tell manual from automatic.
- ☑️ A late batch from a drive that has just ended can no longer look like a new departure.
- ☑️ A journey's start and end always cover its own recorded fixes, so there are **no more "0 min" journeys**. Points are never moved, added or dropped.
- ☑️ **Your existing history:** once, in the background after start-up, journeys whose times don't cover their own recorded points are widened to them. The original times are kept, so this is reversible (`undoJourneyTimeRepair`). Overlapping journeys are **only counted** in the recording log, never merged or deleted. Nothing is guessed or filled in for the 11:59–12:41 gap: if no fixes were recorded, it stays a gap.
- ☑️ "Record this dri…" is now **"Record it"**, which fits.
- 📋 Not yet known: whether the 11:59–12:41 gap was the watcher missing you, or those fixes landing in the stranded row (the 15 km). After this build, a diagnostics export (Automatic recording → share) from a real drive will show every start, and whether it was automatic or manual. Please don't uninstall: install over the top as usual.
- 📋 Slow-walk classification and long-delay detection are unchanged. The Samsung test drive (start to stop, locked, two trips in a row) is still needed.

**Map by day** (☑️ built; emulator screenshots due from the 1.0.88 walkthrough):
- A **calendar chip** on the map (shows "All time" until you pick) and a "When" row in Layers.
- Options: Today, Yesterday, This week, This month, This year, any day from a calendar, two taps for a range, All time. Calendar dots mark days you recorded.
- Only the routes **recorded in that time** are drawn: a road driven twice that day shows both trips, and walks are dashed. "By purpose" applies. The map fits to them.
- A card shows the journeys, km driven, km walked and time, with **All time** to go back. An empty day says "Nothing recorded in this time."
- Local days: a trip across midnight shows each part on its own day, and daylight-saving days are handled.
- Separate journeys, pauses and recording gaps are **never joined** by an invented line.
- Your explored roads, stats, Wander and history don't change. Wander always uses all time. Recording carries on while you look.
- **Journeys:** "On the map" on each day card now shows **that day only**, and a new calendar button sits next to Memories.
- **My life mapped:** "Show this week/month/year on the map".
- ✅ 422 automated tests pass, including new ones for:
  - the race (three batches, double Record press, finishing while fixes arrive, a stale batch, a real refusal still reported);
  - late batches and the reversible repair of existing rows;
  - day ranges across midnight, gaps, repeated roads, purpose filter, other accounts excluded, empty days.

## RELEASE-BLOCKING discovery failure — founder's real-world test, 25 Dec 2026 15:31 Adelaide

On an actual road trip, Kara followed TWO recommended “lookouts” that turned out not to be lookouts. She is frustrated because even in a familiar region the app cannot suggest a good place to head next. Exact place names are not yet known; do not guess or expose her private journey. This is the core product failure, not a cosmetic issue. **Fix the recommendation quality gate and populate genuinely useful hidden gems before treating discovery/paid planner as launch-ready.**

Current source check: `core/quality.ts` gives a mapped-only lookout 0.9 base appeal, so it readily passes `pickNext`'s 0.6 minimum; reviewed status can come from a photo or route alone. A raw OSM viewpoint tag plus non-building name is NOT proof of a public, worthwhile, reachable lookout. This explains why adding more pins or generic name heuristics is insufficient.

- Separate broad map/search candidates (clearly unverified and optionally exposed when explicitly searching) from **recommended worthwhile destinations** (Discover default, Home, widget, nearby suggestions and planner stops). Require independent evidence of the exact attraction's real type, public access and visitor appeal — official park/council/tourism/land-manager description and/or trustworthy corroboration, correct coordinates and access/trailhead, accurate subject-matched photos when available. A “reviewed photo” alone or bare Wikidata entry is not verified visitor access/category. No hallucinated lookouts, random halls, roadside non-attractions, private or inaccessible points. Apply a common gate at selection time including cached/raw/remote candidates; do not erase search data or existing user saves. When there are few good places, expand search sensibly (within chosen time/detour), show genuine alternative gem types, or honestly say there are no verified matches. Never pad the recommendation list.
- **Find a hidden gem nearby** needs to answer a spontaneous “we have a couple of hours, where do we go from here?” with a photo-led short list of actually worthwhile nearby spots, varied interests, distance and estimated travel, what makes each worthwhile, exact carpark/trailhead or safe access, walk duration/difficulty, opening/closure/season caveats and source link. One tap to navigate; “show me something different” excluding visited/dismissed and duplicates. No requirement to know the name before discovering it. For one-way planning prioritize on-route stops, not backwards. Keep free basic discovery useful everywhere.
- **Report wrong place** prominently on cards/details, reason “Not a lookout / wrong location / closed or inaccessible / duplicate / wrong photo”, hide for that user immediately (even old cached result), maintain persistent review queue with canonical/alias ID, source and safely optional user explanation, local test if live backend unapproved; update/reject canonical record and invalidate all recommendation surfaces. Keep exact historical visit/saved data. Do not expose location history or personally identifying data. Add regression fixtures using false viewpoint tags, hall names, unrelated photo, inaccessible area, duplicate tags and valid public lookout with official evidence; include real verified examples, low-coverage and no-candidate fallback tests. Investigate exact reported IDs once founder supplies them.
- SA research starter: National Parks SA ranger articles describe a genuine Punchbowl Lookout (Piggott Range Road, Gate 9 car park, trail about 2 km return), Sundews ridge, river gorge waterholes, wetland boardwalks; verify access/closures and each exact place before promoting. Sources: https://www.parks.sa.gov.au/parks/onkaparinga-river-national-park ; https://www.parks.sa.gov.au/insider-tips/ranger-tips-onkaparinga ; https://www.parks.sa.gov.au/insider-tips/5-treasures-onkaparinga . Official parks pages offer a CC BY 3.0 AU site licence but inspect specific image/third-party exclusions before using any image. These are examples of the type of quality evidence needed globally, not a claim these are the places she visited. Use official trail/park/council and local tourism sources in each launch region; give regional priority to Fleurieu, Adelaide Hills and a varied national/international pipeline, not just obvious beaches. The user's discovery needs are global; don't hard-code local exceptions or assume the 24 reviewed photos solve it.
- **Proof:** run actual Android test selecting recommended lookouts/hidden gems in several regions, include verified type, coordinates and public entrance for each, show map/photo/result, prove old faulty/cached pins are never automatically recommended and report/refresh works. Test that a low-density region offers genuine useful choices or a clearly stated coverage gap. Ship an actual improved catalogue and tested APK; count verified attractions and photo coverage by region, not raw tags. Hold launch/paid planner claims until founder can take a successful spontaneous outing.

### Developer response (25 Dec, evening) — what is built, and what still needs your phone

**Status: ☑️ built and unit-tested, in test build 1.0.87+ (emulator walkthrough running). Not yet proven on your phone. Launch and paid-planner claims stay on hold, as you asked.**

- ☑️ **One gate for every suggestion** (`src/core/verification.ts`, `src/services/recommend.ts`). Each place gets a verdict at the moment it's picked, so it applies to cached tiles and old saved results too:
  - **Verified**: a reviewer checked the exact place, its access and why it's worth going (the curated destinations and the reviewed scenic drives).
  - **Public park or beach, confirmed by two sources**: the map's tag and its Wikidata "instance of" agree. The Wikidata item stands at the place. The type is itself public: a declared national, conservation, recreation or state park, a beach, or a botanic garden. It is labelled "details not reviewed".
  - **Not verified**: the map alone. It is never suggested. Discover shows it only when you tap "Also show N unverified map places", labelled.
  - **Hidden**: reported by you, private or no access, or a hall/institute/oval/car park and the like.
  - **A lookout is never suggested unless a person reviewed it.** A viewpoint tag, a hill, a point or a suburb of the same name doesn't count. Neither does a reviewed photo on its own. The same goes for waterfalls, caves, gardens and heritage sites.
  - Search and the map stay complete. Nothing you saved or visited is removed.
- ☑️ **The gate is applied everywhere the app suggests a place**: the widget's Where to next, Home's nearby places and hero, Discover's default list, the planner's destinations and on-the-way stops, and the board's optional extra stop. Themed days (cafés, op shops, markets, farm gates) are exempt only when you choose that theme, and they stay labelled. The Feed's "no posts here yet" places are gated too.
- ☑️ **Never padded.** When nothing nearby is verified, the screen says so plainly: "No verified places of this kind nearby yet. Rather than suggest somewhere unchecked, nothing is listed." It also says how many unverified map places exist, and you choose whether to look at them.
- ☑️ **Find a hidden gem nearby** (a new button on Home, below Start recording / Just wander):
  - choose 1 hour, 2 hours or a half day;
  - you get three photo-led verified places at a time, of varied kinds, each with the estimated drive, why it's worth it, access and walk notes (for reviewed places), caveats and its source link;
  - Navigate opens directions in one tap; you can also pin it;
  - "Show me something different" skips the ones shown and the places you've already been;
  - "No verified places within reach yet" is stated honestly, with "Allow more time".
- ☑️ **Report wrong place** is on every Discover card, the map's place sheet, every planner stop and every gem card. The reasons are: not what it says (e.g. not a lookout), wrong location, closed/private/no public access, duplicate, wrong photo, or something else, plus an optional note.
  - The place is hidden from all your suggestions at once (cached ones too).
  - It goes into a persistent **Reported places** review queue (Profile → Reported places; test mode, on this phone), with its ids, source and Wikidata id. There you can confirm it (keep hidden) or dismiss it (show again).
  - Only the place and your note are stored, never your location or journeys. Saved pins and history stay.
- ✅ **Regression tests** (408 automated tests pass), covering:
  - a false viewpoint tag; "Grange Hall" and "Uraidla Institute"; a hill and a point named like lookouts;
  - an item at the wrong location; a suburb called "… Beach"; marine and game reserves;
  - private access (even with a photo); a valid reviewed lookout; a reported reviewed place;
  - the gate never padding; old cached faulty pins never reaching the widget; no-candidate fallback.
- ✅ **Counts by region** (bundled catalogue, places to explore only, after the gate):

| Region | Verified (reviewed) | Public park/beach, two sources | Not verified (never suggested) |
|---|---|---|---|
| 25 Dec 2026 (night) | **19:23 Samsung test fixed:** visible Open Instagram post / original on imported pins (several sources kept per place); photos and the 1 / 5 badge open a full-screen swipeable gallery with credits; compact name cards instead of generic illustrations; keyboard-aware Save screen; known places first in search with an optional Near-this-board switch; Mount Barker Summit moved from the town to the summit (Wikidata Q3321686). Scenic drives collection (Road Less Travelled picks) with 5 new sourced routes (Route 31, Route 52, Catlins, Invercargill–Te Anau, Atlantic Road), shorter sections, time filter, today's sunrise/sunset. 443 tests. |
| 25 Dec 2026 (late night) | **18:31/18:38 answered with builds:** My Pins is a tab (Home · Journeys · Feed · Discover · My Pins · Profile) with New board, Add from link, a real-map view of every pin and a Find location list; Passport moved to Journeys and Profile (nothing removed); Save to Road Less Travelled from a pasted link or the Android share sheet (Google/Apple Maps positions, social posts kept to find later, nothing fetched or copied, unsafe links refused); zoomed-out world summary with real region counts and pin areas. Photo coverage recounted honestly (164/1,192 places, 357 distinct images; no growth this session). Competitor sites, official tourism and park sources not reachable from this environment. **18:50 QA:** the hidden-gem finder counts the whole outing (drive both ways padded, walk both ways, time there, buffer), rejects 4WD-only access in an ordinary car, asks Near me or This map area, and navigates only to reviewed arrival points (none filled yet; says so honestly). 438 tests. |
| 25 Dec 2026 (night) | **Samsung recording fault found:** location batches ran side by side, so several could each start a journey (two at 12:41), a stranded row got a late batch (15 km in 0 min), and race losers logged a false "couldn't start · unknown". Batches and start/finish now serialised; typed start result; the departure's fixes kept; Record while checking keeps the same journey; times cover their own fixes; existing rows repaired reversibly, overlaps only counted. **Map by day:** calendar chip and Layers row, presets, calendar and range, only recorded routes, summary, Journeys/My life mapped links. 422 tests. Not yet proven on the Samsung. |
| 25 Dec 2026 (evening) | **Release blocker answered in code:** one recommendation gate for every suggestion (verified = reviewed; public park/beach confirmed by OSM + Wikidata type at the place; everything else never suggested, lookouts only when reviewed), applied to the widget, Home, Discover, planner, board extras and Feed empty state, including cached places; Find a hidden gem nearby; Report wrong place with a persistent review queue (test mode); per-region verified counts (lookouts: 8 verified, 239 held back). Also planner Start + Finish (one-way, future base anywhere, corridor stops, honest too-long), My Pins from Feed and recording, worldwide Feed search (250 countries, no location bias), photo identity fixes. 408 tests. parks.sa.gov.au is blocked in this environment. Nothing published, paid or migrated. |
| Adelaide & the coast | 1 | 13 | 27 |
| Adelaide Hills | 1 | 15 | 18 |
| Fleurieu Peninsula | 5 | 25 | 44 |
| Barossa & Gawler | 2 | 2 | 2 |
| Clare Valley & Mid North | 1 | 1 | 8 |
| Yorke Peninsula | 1 | 9 | 31 |
| Kangaroo Island | 5 | 24 | 47 |
| Murray River & Riverland | 0 | 9 | 29 |
| Limestone Coast | 4 | 17 | 40 |
| Flinders Ranges | 2 | 6 | 28 |
| Eyre Peninsula | 0 | 35 | 42 |
| Yarra Valley & Dandenongs (pilot) | 0 | 7 | 49 |
| Great Ocean Road (pilot) | 0 | 10 | 69 |
| Bali: Ubud & the north (pilot) | 2 | 1 | 61 |

  By kind: **lookouts 8 verified, 239 no longer suggested**; waterfalls 2 verified, 71 held back for review; parks 10 + 113; beaches 4 + 56; gardens 0 + 5; heritage 0 + 17 held back. The honest reading: only about **24 reviewed destinations** are truly verified, and outside parks and beaches **coverage is thin**. So the app will now often say "nothing verified nearby" rather than send you to a non-lookout. Filling that needs reviewed places region by region.
- 📋 **Official sources (parks.sa.gov.au) are blocked here.** The research host isn't in this environment's network allowlist, so I couldn't read the National Parks SA pages you listed. I did NOT add Punchbowl Lookout or other places from memory. To let the next session review official park and council pages and promote real lookouts (Punchbowl Lookout and others) with car park/trailhead and access, allow **www.parks.sa.gov.au** (and any council or tourism hosts you trust) in the environment's network settings.
- 📋 Still to do:
  - review the exact places you followed once you can share their names (privately, by name only);
  - grow reviewed destinations in Fleurieu, the Hills and beyond in batches;
  - put a live shared review queue behind your approval of the backend.
- ☑️ **Proof run:** the emulator walkthrough (screens 81–84) opens Find a hidden gem nearby at the Hills test location, a half-day option, something different, a report and its hidden result, verified-only Discover vs "Also show unverified", lookouts, and the review queue. It then repeats the gem screen from Victor Harbor, Kangaroo Island, the Riverland, Ubud and Alice Springs (a no-coverage area), so that region's empty state shows.

## Christmas afternoon phone feedback — 25 Dec 2026, 14:22 Adelaide (next implementation)

The founder has used the new Home and boards this morning. During an active passenger-recorded journey Home correctly opens the recording map, but she couldn't find My Pins. She also tried Adventure Planner while away from home and heading towards a different destination: the current planner insists on a return loop from the phone's current position. She wants to choose a start and end, and plan ahead for somewhere she has not arrived yet. **Implement and verify these changes, not just document them.**

- **Persistent My Pins entry:** keep the existing Discover header button and Home shortcut. Make My Pins obvious from the Feed and active map / recording mode as well (a clearly labelled, non-obstructive menu/shortcut; no extra bottom tab). Preserve active recording when viewing boards/planner and returning to the map; never require Finish, pause or a restart. Keep all existing boards/pins. No distracting driver controls; use when parked or as passenger. Test active recording → My Pins → back, unchanged recording ID/time and saved pins, both with empty and populated boards; do not hide it in an obscure long scroll or require prior knowledge.
- **Adventure Planner: Start + finish, not just there-and-back.** Add a simple section above time budget: Start (current location by default, or searchable town/place/selected map point), Finish (return to start by default, or a different searchable destination). Support planning from a future base anywhere globally, one-way on-the-way adventures, and the existing round trip. Make the actual start and finish visible/editable and use them in routing and candidate retrieval, not just labels. Make the time budget explicitly total trip including necessary travel, interesting stop time and contingency; optionally show direct journey time + available extra detour time so someone heading home understands what's feasible. Discover worthwhile verified stops along the route/corridor (not just within a circle of current position or at home), minimize backtracking, respect interests/themed stops, unsealed/road mode, public access and actual reasonable route estimates. If the direct trip already exceeds the budget, say so and offer a realistic budget, rather than produce fake stops or a loop; if no worthy stops fit, say so. Preserve selected endpoints and route mode on save/reopen/replan; use actual start/end in preview, directions and completion. Apply the same endpoint model to Plan from this board/itineraries, with a chosen distant starting base not the phone's location. Keep private end addresses and current position out of public feed/shared pins; no automatic publication or new paid API. Explain approximate route/time uncertainty. Plan safely from passenger/parked mode without disturbing active recording.
- **Acceptance:** (1) one-way from a Fleurieu Peninsula town to Adelaide with a 2 h total budget and Hills & mountains selected, useful on-the-way stops if feasible, never route back to origin (2) choose a future base in Bali and an optional different finish from Adelaide, local attractions/route correct, not SA (3) existing round-trip and 45-minute mode unaffected (4) a longer direct trip than available budget is rejected clearly (5) saved one-way plans reopen and directions finish at chosen point; no lost journeys or boards. Test actual UI from active map and parked Home, and attach screens and integrated Android APK. Current UI photo feedback also shows selected Hills & mountains label hugging the card edge and white status text against light planner background; centre/wrap and ensure readable contrast without changing features.

### 14:26 founder follow-up — photos throughout, not only the hero

Kara still sees too many illustration-only places. This is a release-quality visual/content problem, not an optional final polish task. The last catalogue report showed just 167/1,192 places with photos (14%), including 99/259 promoted places (38%); 24 newly curated destinations is a start, NOT enough. **Expand actual photo coverage and integrate it into the next working build.**

- Make real, accurately matched, commercially reusable photography the default across Discover (every category), Home and its nearby carousel, public place detail/gallery, Feed editorial inspiration, adventure result and every stop, saved outings and My Pins/itinerary covers and thumbnails. Reuse a canonical place's actual gallery across surfaces, never reuse a different place's photo or misleading AI/stock imagery. Include essential attribution/rights and honor user photo privacy; show a restrained honest no-photo state only where needed. Multiple different useful views per important scenic destination (aim 2–4), not the same photo repeated. Feature only truly reviewed places with real imagery; missing photos don't hide valid map search results or turn unrelated views into photos.
- First target: every featured/editorial and recommended planner anchor has a reviewed real photo; then progressively cover all 259 promoted catalogue destinations and substantially expand the broader catalogue, with varied regional and themed coverage. Prioritize Fleurieu, Hills, metropolitan coast, Yorke, rural SA, interstate and Bali; include waterfalls, drives, walks, nature, markets, farms, independent cafés and thrift/vintage (only with verified identity, access and photo permissions). More than one photo if available; no scraped Google/Instagram/operator photos without rights. Work around intermittent rate limits with responsibly paced cached Wikimedia/Wikidata, public-domain/open-licensed government/tourism galleries where terms permit commercial use, legitimate owner-approved contributions; don't bypass limits or invent licence/access evidence. No paid APIs or contact with businesses without approval. Preserve working place IDs, dedupe and offline behavior. Photos should load quickly: resize/thumbnail/cache, graceful offline and retry, no startup blocking or oversized APK.
- Deliver evidence from the **installed Android build**: counts by region/category and unique destinations with real/licensed/reviewed photos, percentage of promoted/featured items, before/after actual screens (nearby Discover, planner results/steps, map place sheet, Bali board and Feed), including galleries and missing-image handling. A large number of map entries or photo URLs that never load does not pass. Include honest gaps and keep filling the backlog in batches; don't stop the planner/board implementation on photo sourcing limitations.

### 14:30 founder follow-up — make the Feed truly worldwide, with direct place search

Kara is using the 1.0.83 Feed. The prominent green “Showing posts from” card with Change and the Australia/Indonesia/Croatia chips feels like an Adelaide app with a few international add-ons. She wants an obvious search bar directly on the Feed where she could type Victor Harbor (or Victor Harbour), any place in Italy, or elsewhere and immediately find posts for it, even before that location has posts. **Implement real searchable global destinations and broader international discovery, not a larger hard-coded set of three-country demo chips.**

- Replace/rework that bulky filter header into an always-visible search field (e.g. “Search any place, city or country”), type to see selectable real location suggestions, clear to go Worldwide. Keep quick Worldwide, Nearby and recently/frequently chosen destinations, and a browse-all-countries/regions option. Retain user-friendly country → state/province → town/village/place navigation with full internationally recognized ISO country/territory data (localized labels where feasible), not only countries where posts exist and not the current partial COUNTRIES object. Use the existing global geocoder or responsibly sourced appropriately licensed gazetteer for arbitrary public settlements/landmarks, scoped by parent country/region when desired; debounced/cached requests, cancellation, offline/retry and no dependence on the phone's location for distant search. Do not pre-download the entire world or enumerate tiles at world zoom. No new paid service or unapproved live rollout.
- **Actual feed matching:** selecting a real geographic entity should filter approved posts by canonical tagged public place ID, administrative parents or geographic bounds/reasonable chosen radius, including spot/locality name, not merely match preseeded broad region labels. Handle spelling aliases, diacritics/local scripts, ambiguous same-name cities (show country/region), region/country changes, precise place vs broader surrounding area, consistent count and pagination. Feed's current picker searches only existing region nodes and a limited static country list; locality is display-only per core/postRegions.ts. Fix this limitation. Backfill older posts' missing region using their existing public tagged place only, preserving ID, likes, pins and privacy; offline unknown remains honestly unknown with safe retry. Never infer region from poster's private location. Saved/my posts unaffected.
- **Worldwide experience:** decouple global map/geography search from editorial catalogue and post availability. Users can choose any destination in any country even with zero posts. Give a truthful attractive empty state “No community posts here yet” with relevant Discover/plan/save options and real publicly mapped places for that selected area (clearly distinct from editorial and user posts); don't create fake community content. Provide browsing/search for all countries, with dynamic destinations beyond the SA/Victoria/Bali pilots. Grow catalog/verified photos/outings by region using the quality brief immediately above; prioritize international breadth alongside SA and never imply every location has been reviewed. No fabricated photos/reviews/venues, no paywalls for basic destination search. The existing test feed remains explicitly local until live backend is approved. Test against real geographic suggestions and labelled test posts from multiple regions, including Italy and a non-pilot region.
- Acceptance: Feed search directly without opening Change first: Victor Harbor and Victor Harbour return same destination and correct posts if present; Italy → Tuscany → e.g. Florence/Siena, and Bali/Ubud search from Australia return correct places without location bias; another nonpilot nation searchable; countries with no posts still selectable; same-name cities disambiguated; older tagged posts become findable; Nearby vs worldwide still correct; no startup freeze; no private location exposure. Show real Android screenshots and publish a passing integrated test APK. Keep the user's existing history and boards.

### Developer response (25 Dec, evening) to 14:22, 14:26 and 14:30

- ☑️ **My Pins from everywhere.** There is a My Pins chip on the map and My Pins / Plan buttons in the recording bar (when not locked), plus a My Pins button in the Feed header. Emulator 1.0.84: recording → My Pins → back keeps the same recording running (screens 70-recording-pins / 70-recording-back).
- ☑️ **Start + Finish in the Adventure Planner.**
  - Start is your location, a searched town or place, or the middle of the map. Finish is back at the start, or anywhere else.
  - The budget is the whole trip. The direct drive and spare time are shown.
  - Stops come from the corridor along the way, never back towards the start.
  - If the direct drive is longer than your time, you are told so and offered a realistic time.
  - Ends are kept on save and reopen, and used in the preview, directions (finishing at your chosen place) and completion.
  - Plan from this board has the same Start/Finish.
  - Private ends never go into public posts.
  - Unit tests cover the five acceptance cases. The emulator run for 1.0.84 failed at the start search (it picked a street called Ubud in Java). That is fixed: towns are ranked before streets, and the walkthrough uses Goolwa → Adelaide. Screens are due in the next build's walkthrough.
- ☑️ Interest chips are centred and wrap; the planner has dark status-bar text.
- 🟡 **Photos:** wrong photos removed (167 → 164 places), and all 24 curated destinations have reviewed photos (11 with 2+ views). Coverage could not grow from Wikimedia under strict place-identity rules: see `docs/catalogue/PHOTO_COVERAGE.md`. More needs reviewed open-licence sources by region.
- ☑️ **Worldwide Feed search.**
  - There is an always-visible "Search any place, city or country" field, with Worldwide / Nearby / recent chips and Browse countries (all 250 ISO countries and territories).
  - Real geocoder results have no location bias. Victor Harbor and Victor Harbour give the same place. Florence, Siena, Tuscany and Kyoto are matched by place, region or radius.
  - There is an honest "No community posts here yet" state with Plan from here / Show on map / verified nearby places.
  - Older posts get their region filled from their own public place.
  - Labelled test posts were added for Victor Harbor, Florence, Siena and Kyoto.

## Christmas Eve overnight BUILD MISSION — 25 Dec 2026, 00:38 Adelaide

The founder is going to sleep and wants to wake on Christmas morning to a visibly transformed, usable app. Her goal is to get Road Less Travelled ready for launch as rapidly as possible (aspirationally before New Year). **This is explicit authorisation to implement, test and produce an integrated Android test build on the existing test branch overnight, not another research document, planning exercise, screenshot mockup or tests-only APK.** Keep the already signed-off features and user's data. Start with the actual Home milestone then implement the rest in a sensible order (parallel safe independent work if feasible; coordinate commits so no overwriting). Make meaningful increments; do not let one blocker stop reversible work. No production rollout, paid service, live billing, live database migration, main merge or app-store submission without owner approval.

### Build list (ordered by value and dependency, not just a new roadmap)

- [ ] **1. Home and exact brand (deliver first).** Implement true parked/cold-launch photo-led Adventure Home matching the approved brand board, not the old map with a collapsed card. Use the exact vector `docs/brand/approved-mark-reference.svg` for the wider flow-through R silhouette and regenerate every logo/icon/splash/widget. Forest header/wordmark, large authentic reviewed licensed hero photo, amber Explore action, actual personal map preview opening live map, working quick recording and nav. Clean, responsive and mature; verify existing persisted Wander/collapsed state does not make it open into map, active recording still opens safe map/recording view, back and navigation work. Deliver actual screenshot AND test APK as soon as completed so the morning opening experience is real even if dependent features need more work.
- [ ] **2. Community destination feed.** Actual photo-led clean feed with country → region → destination filter, All/Nearby/Search, region tagged from shared public place, not poster's position. Show real test data from SA/Bali/another region, real persistence in isolated test environment, like vs pin, map/directions, safe comment threads if moderation/report/block/withdraw works, no fake live activity. Existing local personas and editorial cards remain transparently labelled. Work on cross-device backend/staging when feasible (use local/test database if no external approval); implement and test RLS/storage, role boundaries and actionable live/staging approval decisions, not a fake "published" toggle.
- [ ] **3. My Pins / Trips.** Build beautiful named photo-led Pinterest-style pinboards with Like separate from Pin, choose/create board when pinning from feed, discover, map or shared route; pin opens original source/place/map; private persistent map view, optional itinerary by day, dates optional. "Plan from this board" uses existing time slider and selected pins to suggest an actually achievable outing within budget, optional worthwhile nearby gem, skip/reorder, truthful route/time estimates. Test 45 min and 3 h local plus multi-day destination trip. Add invited shared board/merge selected pins with two isolated test accounts and permissions (when feasible, without blocking working private pinboards); no exposing private histories or assumptions of real cross-device operation. Keep one unified organiser and uncluttered navigation.
- [ ] **4. Photo of the Week and discovery quality.** Land a genuine rotating home photo/spotlight sourced from properly attributed reviewed photos with clear place CTA and opt-in member feature rights, test moderator selection/expiry/removal and region fallback. Start with editorial labelled approved reused images until real public participation. Actually curate and verify more attractive SA hidden gems, local walks, waterfalls, scenic roads, useful independent cafés/thrift/farms/markets and international pilot destinations; match real photo subject/access/season/quality from legitimate evidence, not duplicate map tags or raw count growth. Prioritise high-quality featured and planner destinations with real photos. Report exact curated place count, licences and source checked dates; no misleading stock/AI photos, no scraping restricted imagery, no paid service. Keep cross-source dedupe and route/time fixes.
- [ ] **5. Finish the cohesive experience.** Review each real screen: correct consistent brand and navigation, Discover/Feed typography, photo alignment, no clipped nav/labels or buttons covering content, actual Passport badges as subtle professional outdoor-brand stamps with earned status preserved, Life Mapped and daily journal using mature factual language. Reduce clutter, no new tab for each feature. Make it something a first-time older user can simply open and use without explanation or setup coaching. Verify phone-size/large font, light/dark, populated and empty data; keep current recordings, notes, saves, colour settings and privacy.
- [ ] **6. Reliability and genuine beta readiness, in parallel with visible features.** Preserve startup/zoom/widget fixes and automatic recording; test old populated DB upgrade, closed/locked foreground/background recording, valid pause/resume and auto-stop/save/consecutive drives and walks in emulator; keep physical-device results separate. Prepare production signing and verified migration/backup-restore approach without invalidating the current APK or requiring a destructive reset. Prepare iOS build/test path and draft store listing assets in chosen brand (actual screenshots, icon, copy, privacy/location explanations, community policy and moderation plan). Work through docs/LAUNCH_CHECKLIST.md, prepare reversible code and sandbox credentials placeholders/sandbox plan for billing, test/export/deletion. For blockers requiring identity/payment/production approval show one concise exact decision list with links and prerequisites. No spending, new live keys, account opening, production migration, actual publishing or unapproved test signup.

#### Developer response (25 Dec 2026, overnight): what is actually in the test builds

Status marks: ✅ seen working in the CI emulator walkthrough · ☑️ built and unit-tested, not yet seen on a phone or emulator · 🟡 partial · 📋 planned or prepared only. Nothing here has been checked on Kara's Samsung yet.

- **1. Home and exact brand: ✅ in test build 1.0.78** (APK on the rolling prerelease `android-latest-claude-hopeful-carson-w8t3ch`, commit 983505a).
  - The R is drawn from `docs/brand/approved-mark-reference.svg` exactly: two pieces, with the road as the gap between them. Every icon, adaptive icon, splash, notification icon, widget badge and lockup was regenerated from it by `tools/brand/build-brand.js`.
  - A cold launch opens Home, not the map, whatever Wander or collapsed-card state was saved. Home has:
    - a forest masthead with the R, the ROAD LESS TRAVELLED wordmark and a menu button;
    - a large real licensed photo with its credit, and a dark label pill such as "Nearby · worth the detour" or "Featured adventure";
    - an amber EXPLORE button that opens the planner;
    - Start recording and Just wander;
    - a tappable preview of your own explored roads, in your colours on sage, that opens the live map;
    - your week in numbers, photo-led nearby ideas, shortcuts to My Pins and Community, and auto-recording status.
  - An active recording opens straight to the safe map/recording view.
  - Back on the map, or tapping Home again, returns to Home. Search results, "show on map" and journey/purpose map links open the live map. The tab is now called Home.
  - Seen in the emulator: cold start, resume, Home → map → back, dark mode, and opening a place from Home.
  - Fixes for build 1.0.79: the label had low contrast, and the photo counter sat behind the button.
  - A brand preview page (large mark, lockups, the icon at 36–96 dp) and large-text screenshots are added to the walkthrough; they first appear in the 1.0.79 run.
- **2. Community destination feed: ✅ in the 1.0.80 emulator walkthrough** (feed by region, Bali filter, clearing the filter, labelled test posts with credited photos).
  - The place filter goes country → region → destination, plus All world, Nearby (25–250 km) and Search. The region comes from the tagged public place, never the poster's position. The choice is saved.
  - Seven clearly labelled test posts (each says "Test post"): SA (Second Valley, Morialta, Semaphore), Bali (Monkey Forest, Banyumala, Kebun Raya) and Croatia (Plitvice, map only, because there's no licensed photo).
  - Like (appreciation only) is separate from Pin. Pin opens "Pin to a board".
  - Tips (comment threads) are limited to approved posts, one reply level, with no links, emails or phone numbers and a rate limit. You can report a tip (hidden from you at once; three reports hide it for everyone), the moderator has Keep/Remove, blocked authors are hidden, and withdrawing a post removes its tips.
  - Prepared but **not applied**: migration `20261225_community_posts.sql` gains region columns, paging and `post_comments` with RLS. Local RLS tests pass.
  - No live backend is connected. All of this is stored on the phone in test mode.
- **3. My Pins / Trips: ✅ in the 1.0.80 emulator walkthrough** (boards, a board's photos, Plan from this board at 3 h with a skipped pin and its reason, the saved outing, the Bali board planned from Ubud, shared boards in test mode).
  - Named, photo-led boards. A pin can sit on several boards. Pin from the feed, Discover, the map's place card, a catalogue page or a shared route; "New board" is in the picker.
  - A pin opens its original post, place or route.
  - Each board has a map, an optional day-by-day itinerary and optional dates. "Want to go" items are copied once into a board, and the originals are never changed.
  - Plan from this board uses the time scale and the pins you tick. It fits only what the budget allows, and can add one extra nearby place clearly labelled as not on your board. It lists each skipped pin with the reason.
  - Unit tests cover 45 min and 3 h local boards, and a Bali board started in Ubud.
  - Shared boards (invite, roles, merge, revoke) are test mode only: two test accounts on one phone, no backend.
- **4. Photo of the Week and curation: ☑️ merged after 1.0.80 (first seen in the next build).**
  - The Home hero now shows the photo of the week: the region first, then the country, then a global pick. It is the same photo all week, never repeats in the following week, and always shows the photographer's credit.
  - Before posting, a member can choose to have their photo considered for the photo of the week, and must confirm the photo is theirs. Moderators (test mode, `roadlesstravelled://spotlight-admin`) pick the photo for a week, can remove it, and choices expire at the end of the week.
  - If there's no photo of the week, Home shows a nearby licensed photo, or else an editorial pick.
  - **24 destinations are curated**: 22 in South Australia across 9 regions, plus 2 in Bali. Each has a licensed Commons photo that was looked at, its author, licence and the date it was checked; `docs/catalogue/CURATION.md` lists them all. The planner ranks curated places first, but other places are still offered.
  - Gaps:
    - Official parks and council pages couldn't be reached from the build environment, so the access, fee and season notes say "check before going". A person should confirm them before public promotion.
    - The target was 30–40 places with a second international pilot. Wikimedia rate-limited the build environment, so 40 more candidates are waiting in `tools/catalogue/curation-pending.json`.
    - No cafés, op shops or farm gates are curated yet, because there was no readable evidence that any is independent and open.
- **5. Cohesive experience: 🟡.**
  - Passport collectibles are now understated single-ink stamps: a double ring, slight rotation, and a faint dashed outline until earned. Earned dates are kept.
  - The Milestones block is down to earned stamps plus one "Next" line, with all stamps behind a toggle. The wording says stamps, not patches.
  - Stamps ✅ in the 1.0.80 walkthrough. The emulator shows Home in dark mode ✅. The large-text and end-of-walkthrough dark screenshots didn't get captured in 1.0.80 because the script stopped on the planner screen; that's fixed for the next run.
  - 1.0.82 walkthrough ✅:
    - Home shows the photo of the week, "Featured this week: First Falls, Morialta", with its photographer credit.
    - The stamp detail and the dark Journeys, Passport, Discover and Home screens all appear.
    - Home, Passport and Discover at 130 % text are readable.
  - Fixed in 1.0.83, ✅ in its walkthrough (Home scrolls down to Your map, the week, and My Pins / Community; tab labels are whole at 130 % text):
    - Home would not scroll on Android when a swipe started on the lower half. The shadowed map cards hidden underneath it were taking the touches, so they are no longer drawn while Home is showing.
    - At large text sizes the six tab labels were cut short ("Journe…"); they now stay at a fixed size.
- **6. Reliability and beta readiness: ☑️ code and docs.**
  - Database upgrades are atomic and safe to re-run. This fixed an upgrade interrupted part-way, which could stop the app from starting. It's tested from the very first schema with populated data.
  - Recording fixes, unit-tested only, not yet checked on a phone or emulator:
    - Finish while paused now ends the trip when it was paused;
    - a paused automatic check resumes as a check;
    - discarding a walk stops the step counter.
  - Restore from an export file is in Profile › Privacy & your data. It only adds, never deletes, and runs in one transaction.
  - Docs: `docs/RELEASE_SIGNING.md`, `docs/IOS_TEST_PATH.md`, `docs/store/` (listing, privacy and location wording, data safety drafts, community guidelines), `docs/BILLING_PLAN.md` (billing is switched off), `docs/RECORDING_TEST_MATRIX.md`, and an updated `docs/LAUNCH_CHECKLIST.md`.
  - **Owner decisions:** the single list is `docs/OWNER_DECISIONS.md` (17 items). The first ones:
    - Google Play developer account (US$25);
    - 12+ testers for 14 days;
    - Apple Developer Program (US$99 a year);
    - production signing key;
    - applying the three prepared migrations;
    - private photo storage bucket;
    - moderators and response times;
    - a conflict to settle: the prepared hidden-gems migration still asks for 18+, against the no-age-gate decision;
    - hosting for the privacy policy and account-deletion pages.
- **Not done or not authorised:** no migration applied, nothing published, no payments, no store submission, no merge to main.

### Morning handover is a delivery, not a promise

By 8–9 am Adelaide aim to have the best integrated passing APK built from the test branch and uploaded to its rolling prerelease, with actual version/commit, a verified live release asset, screenshots of the new Home plus every completed page, and reproducible checks for brand, regional filter, pin → board → planner, featured-photo flow, upgraded history and no startup/UI regression. Keep all previous working functionality. Report exact implementation/demo/test/real-device distinctions and gaps; do not label a feature completed solely because there is a plan, mockup, local sample or green unit tests. No pretending it is ready to publish if it isn't. If a task cannot realistically fit overnight, finish the working Home and the next highest-value end-to-end flows, explicitly list the remainder and precise blocker, and keep going on independent tasks rather than stopping for optional preference approvals. No waiting for the sleeping founder on reversible design/code decisions already approved.

New Year is a goal for fastest **safe beta-ready product**, not permission to promise store production dates. The Google Play closed-test requirement for applicable new personal accounts is at least 12 continuously opted-in testers for 14 days before requesting production access (official Google support: https://support.google.com/googleplay/android-developer/answer/14151465); account identity, signing, store review, production approvals and reliable physical-device recording still matter. Prepare to start testing as soon as possible and surface owner steps tomorrow, not a rushed unmoderated release.

## Immediate founder priority — 25 Dec 00:36: ship the actual Home screen first

The founder wants to open the next test app and visually see the approved brand-board phone composition, then freely click through to the live map, Discover, Feed, Pins and the rest of the app. **Finish the genuine parked/cold-launch adventure Home as the first visible milestone now**, with exact selected R vector, impressive real photo, clear Explore CTA, tappable live-map preview, sane navigation and recording safety per the detailed review below. Do not bury it in the map's collapsible card or wait to finish every new feature. Provide a screenshot of the *actual* new cold-launch Home and downloadable integrated Android build; preserve all features and history. Then continue the regional feed/pinboards/photo curation and Passport work, using a simple shared visual language. The next phone test should be able to judge the design immediately; no coaching or hidden setup to reach Home.

Further product refinement (build on the same Pinboards feature, don't add another competing UX): **shared adventure boards for friends/family**. Allow the owner to deliberately invite a known person to an optional shared board or share selected public place/route pins; a collaborator can contribute their own public destination pins, see which came from whom and combine/merge selected pins from two boards into one trip (with canonical dedupe, optional acceptance, owner/editor/viewer roles, leave/revoke/remove controls). Then either keep it a dream board or choose Plan from this board with an actual time budget and transport/date constraints. Local day trip with kids or future Bali trip with a friend should feel equally simple. For a shared/merged trip, never automatically share private journey history, home/work/client locations, precise current location, private dates/accommodation or unrelated photos. Test with two throwaway accounts in isolated local/staging: invite/accept, add distinct and duplicate pins, merge selected pins, route/outing from shared collection, revoke access, verify persistence and privacy; keep live backend/permissions/public publication separate and gated. Do not block the Home milestone on implementing this secure collaboration or on a new paid service.

The emotional goal is for people to recognise their everyday routines on their own private map and feel inspired by beautiful nearby discoveries to try something different. Use honest recorded activity and optional inviting nearby inspiration, never claim missing data means the person has not lived enough or pressure by guilt. Show small nearby adventures with travel time/real photos where evidence supports, and make it easy to go rather than spend time scrolling. Keep the existing safety, photo and destination quality rules.

## Founder acceptance bar — 25 Dec 00:30: make the clever features effortless

The founder enthusiastically approved Plan from this board with a chosen time budget. She wants the complete experience intuitive to all ages, including people who rarely use apps. The complexity belongs behind the scenes. Do not add an overwhelming number of competing tabs, lists, labels, settings or repeated CTAs. Use one obvious home with Explore/Plan, immediate map access, and a photo-led regional Feed; one clearly discoverable My Pins/Trips collection (not separate wishlist, boards and planner inventories), Journeys/private history, and profile/secondary utilities. Preserve existing features via sensible grouping/menu, not arbitrary removal. Keep the most frequent journeys (start/stop recording, find an adventure, open map, pin a post) to one or two obvious taps from the appropriate screen.

**Acceptance tests for a first-time user, without coaching:** 
1. Open the app parked and see a compelling real photo / verified place and the actual branded home; tap Explore, pick 3 hours, choose relevant interests and get a worthwhile outing, with clearly labelled estimated total time and map.
2. In the Feed select a destination/region, like a photo without saving, pin another to a named board, retrieve it visually from that board and open the right place/route.
3. From the board tap Plan from this board, choose 3 hours and see a feasible outing drawn from pins and, as an optional clearly identified extra, genuinely worthwhile new nearby gems. Edit/skip easily, no filler, no misleading claims about the original route or budget. No need to understand map data, curation tiers, test personas, or manually enter an itinerary. Test on a normal large-font phone, clear text, no cut-off, smooth back navigation, no active-driver interactions. Ask a neutral first-time tester to complete these without assistance and report friction, not just screenshots.

**Quality of destinations is non-negotiable.** The founder wants lesser-known, genuinely interesting places people talk about, not yet another list of generic suburbs, shopping centres and car parks. Conduct actual curation work: use authoritative tourism, council/parks and operator sources, plus local public descriptions and appropriately licensed photographs (or explicit member contributions). Verify exact place, public access/closure/season, reason it is worth visiting, uniqueness, approximate travel/walk needs, and correct photo/licence before promoting; don't copy user reviews, unauthorised images or unverified social claims. Consider local travellers' favourite detours but don't expose sensitive or private locations; label unreviewed map candidates honestly. Choose a small varied high-quality initial set (hidden beach, short walk, waterfall, scenic road, picnic/view, independent café/op shop/market as appropriate) across multiple SA regions and international pilot destinations, and expand with the same documented process. Report actual curated place/route counts and examples with source/credit and the dates checked, and show those in the working app. Do not just grow candidate counts or move everything behind instructions to the founder. Keep the map and wide search complete while making the featured/paid planner selection deliberately better. Feed, pins, itinerary and weekly featured photo reinforce the real-world exploration loop: people share, others discover and go, then contribute their own finds. This is the point of the brand.

## Founder addition — 25 Dec 2026: future trip boards and community photo of the week

The owner explicitly wants this to become a go-to app BEFORE a trip as well as during it and after it. Existing features cover a single saved generated outing (with editable stops), Want to go wishlist and saved shared-route IDs; these are not yet a named multi-day/future trip board with planning by destination. Build the latter as a real local/staging feature using the existing safe data model and planner, not merely another static screen or one-off preset.

### My trips / future adventures

- Easily available from Home, Discover/Feed save actions and Journeys: create a named trip such as "Bali 2027", "Yorke Peninsula week" or "Fleurieu escape", destination country/region/city, optional date range or "someday", optional transport/starting place (not assumed to be home or GPS). Allow many named boards, not just a single wishlist.
- Two flexible ways to plan, both in the same trip: **Pins / places I want to visit** (collect now, show on a real map of destination, photos, notes, optionally categories, list, mark visited, never forced to set an order or itinerary) and **Itinerary** (optional day groups/order, drag/reorder, move between days, add unassigned places, routes or notes, view approximate drive/walk durations between actual stops, including optional accommodation/base start and end, opening/access/season and realistic timing; keep unknown clearly unknown). Support multi-day travel without turning it into an over-scheduled obligation. Do NOT require a day itinerary before saving. Keep itinerary planning separate from live tracking and single outing planner.
- From every relevant place, regional feed photo, public safe route, search and map: save/bookmark action offers "Want to go" or "Add to trip" with existing trip selection or create new; preserve exact linked place/route IDs, aliases and coordinates, thumbnails and source, no accidental duplicate pins. Saved post/route maintains provenance; if source withdrawn, preserve safe private saved place without continuing to expose deleted post/photos. Region filter and map open to the target destination, no need to physically be there, no inaccurate home-to-Bali road routing. Use named public anchors only for shared data. Allow unassigned pins, map view, itinerary view, single-stop directions and route/leg navigation when actually on the trip. Clearly say if external GPS may choose different roads; no fabricated travel times or impossible connections. Real routing when available, honest estimates/fallback otherwise, no unapproved paid API.
- Keep basic private pin boards and the core map useful for free; advanced multi-day itinerary suggestions, route optimisation, offline packs, shared planning and richer travel journal may create meaningful Wanderer value, without activating billing or withholding personal data. Trip data private by default; sharing intentionally selected public place/route only, not future travel dates/home/holiday accommodation or personal trip itinerary unless explicitly and safely authorised. Additive storage, local persistence across restart, preserve existing wishlist/saved outings/recording, later secure sync. No production migration, cross-device/public activation or spend without explicit approval.
- Test in throwaway/sample data: make Bali trip for future date, regional feed/search for named waterfall/café/public place (actual evidence), save 3 pins into it from another region, view mapped pins, create 2 itinerary days, reorder/move and persist after relaunch; separate Yorke Peninsula trip with 1-week range, no daily itinerary needed, save and open same places from the map. Verify dedupe and place aliases, deleted source, old wishlist, no network, no precise private coordinates in public feed, accessible responsive UI, no forced route. Show functioning screenshots/test APK. Don't misrepresent current single-day planner as this feature.

### Founder refinement — Pinterest-style adventure pinboards (25 Dec, 00:27 local)

This is a refinement of My Trips above, **not a separate competing wishlist/collections/trips system or extra permanent bottom tab**. The founder wants a beautiful visual destination dream board, where every pin is a real place or shared adventure, and an optional itinerary is built from it when ready. Make one simple organiser behind an obvious "My Pins" / "Future adventures" entry point from Home and Discover/Feed; reuse the same boards for trip planning and saved places. Keep navigation uncluttered.

- Feed post interactions clearly separated: **Like** = appreciate someone's photo/story without indicating any intention to visit. **Pin** = deliberately save into a named board (choose existing or New board in a compact picker, optionally an Unfiled/Want to go board). One clear pin action rather than simultaneous overlapping Save/Bookmark/Pin/Want to go buttons. Map/directions still directly available. Pin from place or route cards too. On a long press or board menu: move/copy or remove pins, edit title/cover, rename folders; preserve saved place aliases/data and allow an item to sit in multiple boards without duplicate rows or losing its link. Never create a pin from a simple like.
- A board overview with gorgeous photo covers and count ("Bali", "Local hidden gems", "Yorke Peninsula", "Future adventures"). Inside: a photo-led Pinterest-like masonry/grid or tightly aligned tiles with destination label, real place/source attribution and understated pin motif; mature outdoor brand, not scrapbook clutter, no endless list of text-only records. A pin opens the original public adventure post/source (if still available), exact public location/map, and route/details; if the post is withdrawn keep safe private place reference only and don't reproduce withdrawn media. No fake photos. Map view is optional, alongside the photo board and optional itinerary.
- Connect directly to action: "Plan from this board" uses optional location/date/time/transport and selected pins, gives a realistic outing near current or chosen destination (45 minutes, 2 hours, half day, full day, etc.), only fits places feasible in selected time, offers a worthwhile highlight and explains omitted/distant/closed stops; user can use only a subset or leave the board as inspiration. Multi-day optional itinerary remains same trip board, not a second data model. Use existing numeric planner/time/access/return budget, verified routes when available, accurate estimates/caveats. No forced scheduling every pin, and no requiring a far-off holiday trip to start near the current phone location.
- End-to-end test: like a post and verify it does not become a pin; pin same public place/photo to Bali board; create another local board; pin map place and route; reopen app, browse photo board, tap actual source and same map coordinates, plan a 2-hour local outing from selected pins, no duplicate/out-of-budget/irrelevant stops; verify original saved wishlist content still accessible and private. Test source withdrawn and offline, representative narrow screen and larger fonts. Existing staged privacy/moderation rules apply. Actual app implementation, not just mockups.

### Photo of the week — a reason to share

The approved adventure Home must have a large real-photo hero (with map preview below). Make it a rotating **Photo of the week** or curated featured adventure photo: beautiful, actual place, credited explorer/photographer and location, tap to see story/route/place, Save to trip or Explore. This creates a genuinely meaningful incentive for members to share outdoor photos rather than badges, and lets people discover a new region. Regional selection can affect which photo is shown (and/or curated global spotlight) without exposing current location; label featured region clearly. Rotate weekly, use time-bound selection and prevent repeated same photo across adjacent slots; no fake community profiles or rewards for dangerous locations, speed or popularity.

- Use a clear optional "Consider this photo for featured home" consent when posting; separately confirm sufficient rights for in-app feature use, credit and easy opt-out/removal when post deleted or withdrawn. Strip EXIF; never feature private addresses, identifiable minors without appropriate permissions, sensitive location, unsafe/illegal access, copyrighted images without rights, unapproved photos or private uploads. Moderation and editorial quality, not just likes or distance, decides. No live competition, prizes, posting or server deployment until approved.
- Before community goes live, rotate from correctly licensed, reviewed editorial/sample photos with attribution, distinguish editorial vs member photo. Implement real feature management/selection on local test mode using two test explorers and moderator, eligible approved post can be selected as weekly hero, reject unapproved/withdrawn/unconsented source, update on expiry, region fallback, offline cache, and ensure photo CTA opens exact public place or curated route and can save to trip. Keep the hero beautiful and readable, avoid added overlays clutter. This is a feature for the launch home, not only a mockup. Do not use the generated brand board landscape as a real location or publish owner's test photos by default.

Continue the original corrected R, true home screen, regional feed, comments/moderation, mature Passport and real photo coverage already requested. Prioritise coherent UX and working tests, preserve all journeys, and return a real integrated test APK with end-to-end trip board and featured image evidence.

## Real-device founder review of 1.0.77 — 25 Dec, shortly after midnight (highest-priority visual correction)

The owner tested the branded build on Samsung. She loves the original visual board, NOT the current implementation of the R or the map-only opening. The actual icon looks like a standard R with a small diagonal swoosh; the approved original is a wide two-piece R silhouette with a large, flowing forked road carved right through it. **Use the actual visual source, not another freehand reinterpretation.** The Dot has supplied a clean vector reconstruction traced against the original board in `docs/brand/approved-mark-reference.svg` (commit 0f7ec6f1891945758c84f28189778ef233e7854f), with transparent negative space and the original R proportions. Compare to the decoded approved board. Replace the mark source in the brand build generator, regenerate ALL icon/palette/lockup/splash/widget/notification exports; preserve the exact silhouette and correct typography. Confirm by showing a large logo preview plus actual tiny launcher icon on Samsung/emulator. Do not apply the old narrow R plus diagonal cut.

### Opening screen: actually match the approved brand board

The user's screenshot shows a full-screen map with a small circular icon in the search box and a collapsed Wandering panel. Even with the available welcome card, this is still a navigation app on launch. **Make a real Home/Explore adventure hub the default parked/cold-launch screen, not the fullscreen map with a bottom sheet.** Use the approved concept phone layout directly:
- Dark forest masthead with the actual approved R and ROAD LESS TRAVELLED wordmark, clean menu/profile affordance. Large, beautiful real licensed outdoor landscape hero occupying the top portion (not a tiny thumbnail); clean amber "Explore" / "Find an adventure" CTA, concise strong copy. Use actual regional/authentic licensed scenery where available, with place attribution if a specific place is featured; never present generated board imagery as an actual location photo.
- Beneath the hero, a substantial **tappable personal map preview** styled clean sage/ivory with the actual user's selected route colours, showing explored roads and a clear open-map action. Tapping map goes immediately to familiar full live interactive map; search, layer toggles and Wander mode available there, as well as a clear way back home. Hero explore goes to planner/discoveries; compact quick-start recording control visible. Use existing map components/async thumbnails efficiently, no freeze at world zoom or blocking widget work. Bottom nav/menu remains cohesive and easy to find. Keep active driver/recording view safe and minimal; when resuming an active recording show it directly. No mandatory onboarding detour. The user should feel travel/outdoor inspiration the moment the app opens, not have to expand a persistent collapsed map card. Verify cold launch with existing data that had Wander/collapse persisted (as seen on Samsung), active recording/resume, empty history, map preview opens live map and back returns home. Preserve all data and map functionality.

### Community feed: regional discovery and Instagram-quality interaction

The owner wants a beautiful public adventure feed which helps people explore nearby or plan a future destination. Photo-led, clean visually balanced posts with real place/route tags, short caption, proper explorer profile, location region shown (not merely category and month). Use familiar **Like** (heart), **Save**, Map, Take me there / Take me on this adventure. She is also interested in commenting, if done well: comments on public adventure/places only for useful tips/feedback, not unrestricted social media or DMs. Test comment thread/reply/persistence, report/delete/block/moderation, rate limits and safe defaults with isolated accounts; no real public enabling until moderation/backend/owner approvals. Keep test state honestly labelled and compact. No public private journey or precise current location.

- First-class location selector in Feed: All world, Nearby (optional permission), choose country → state/province/region → city/locality/destination, with fast searchable location names, current filter clear and editable, and sensible fallback for places without a state. Show the chosen selection prominently above the feed, e.g. Australia → South Australia → Adelaide, Indonesia → Bali, Croatia → selected region. Allow searching/planning another region without physically being there or changing device location. Base all post region filtering on **tagged public place or curated public route region**, NOT poster's home/current location. Use stable country/admin codes/IDs and region hierarchy from appropriate sources; do not assume Australian states everywhere. Distinct same-name places and cross-region routes handled, multiple regions if applicable, unknown region explicit, avoid leaking start/end/EXIF/private fields. Use paginated feed/filter persistence; no scanning worldwide dataset synchronously.
- In two-account isolated staging/local test dataset, create multiple regional posts, filter to SA vs Bali and another country; ensure results accurate, region displayed, All and Nearby distinct, empty state honest. Save posts in a trip/collection or wishlist for selected destination; tap location map and use existing route/adventure planner to make it useful for actual trips, not just scroll. User can view global posts but not be forced to sift all of them. Keep editorial inspiration clearly distinguished, never pretend sample posts are real.
- For eventual live feed, implement and verify server-side filtered queries, indexing/pagination, moderation, reporting/blocking, consent, storage and privacy in safe test environment; share exact migration/staging requirements and cost, no live publication, paid service or unapproved migration. Comments only if adequately moderated; no pressure to build a general social network. This is a core discovery differentiator, not only a cosmetic filter.

### Passport milestones and icons

The owner still dislikes the current flat/cartoon-style milestone badges (First Steps, Hidden Gem, Century etc. in three-column grid) and the generic symbols. Make them feel like high-quality outdoor brand trail stamps: simple single-colour or restrained forest/amber/sage vector motifs, crisp distinctive geometry, typography and matching enclosure sizes, no childish mountain/cartoon sketches, no generic downloaded-looking icon clutter, no clipped labels/descriptions. Use consistent iconography across tabs, map/place categories and actions, clear labels, accessible touch targets. Reduce milestone section to a small optional/secondary collection; keep the personal stats and journey history as the focus and retain earned milestones. Show a few examples in the actual app, don't arbitrarily delete existing achievements or make badge collection the point of the product.

Deliver an actual integrated test APK with screenshots of cold-start adventure home (not just map/expanded bottom card), matching logo/icon, regional feed selector with a working test, mature passport treatment, plus existing planner/time, dedup and photo improvements. More real photography remains critical. Verify rather than just documenting the changes; no live deployment, spend or data reset.

## Brand identity direction — 24 December 2026 night

Founder correction: Road Less Travelled should be a complete, desirable **outdoor adventure lifestyle brand**, not merely an app with a new colour scheme. Even the logo needs replacing; the brand should feel good enough that someone would later wear it on natural-fibre clothing. This is a visual identity direction, not authorisation to purchase, manufacture or launch merchandise.

**FINAL FOUNDER SELECTION (24 Dec 22:01 Adelaide):** Kara confirmed the original single bold **R with the winding road cut through it** shown on the first full brand board. NOT the RLT initials or any of the four subsequent alternatives. She explicitly says the entire look is what the app should represent. This is the selected identity for the test-branch full-app implementation.

The exact approved reference board is now in this repo at `docs/brand/approved-concept.jpg.b64` (a 960×640 JPEG, base64 encoded for source-control transport). Decode it locally and open the decoded image to inspect the precise mark, lockup, app icon, palette, header/photo/amber CTA/map composition before implementation. E.g. `python -c "import base64,pathlib; pathlib.Path('approved-concept.jpg').write_bytes(base64.b64decode(pathlib.Path('docs/brand/approved-concept.jpg.b64').read_text()))"`. That file is a design reference only. No private photos or user data are included. Its scenic images are illustrative concept imagery, not actual verified destinations.

Use the original single R shape with the distinct curving/forking road in negative space (not a generic pin, peak, compass or replacement letter). Match the approved bold condensed uppercase ROAD LESS TRAVELLED wordmark, LIFE, MAPPED. tagline, and palette forest #173B31, ivory #F5F0E6, charcoal #25332D, sage #A5B197, golden amber #D68A35. Keep the mark vector-clean and readable at icon size, on monochrome clothing/embroidery and print. Prepare reusable vector masters and all practical exports: standalone mark, wordmark, positive/reversed mono, Android adaptive icon foreground/background, iOS icon, splash, widgets, brand tokens and accessible type. Use the chosen brand throughout the *actual* test app now, not only the logo or header. Keep brand independent of user's chosen route colours. Do not claim the mark has been trademark-cleared or make unsupported material claims.

Preserve map controls, recording/data/privacy and all features; continue the earlier screenshot-driven corrections including photo coverage, deduplication, and flexible time slider. The selected board approves the identity direction, not a live release or commerce; verify on actual screens, produce screenshots and an integrated test APK before founder review. No unapproved spending/merchandise manufacturing/public release.

### Founder approval of full-app brand treatment — 24 Dec, 22:00 local

Apply the approved premium outdoor-adventure brand consistently to **every actual screen**, not just the Explore panel, app logo or headers. Professional, cohesive, photo-first editorial design; this is a founder-level requirement for the next release, alongside the existing planner, catalogue and community work. The original winding-road R brand board is now explicitly approved, as recorded above. Implement that chosen identity consistently, using the exact visual reference.

- Design system: one restrained shared palette, bold condensed sans wordmark and strong readable contemporary typography (less oversized decorative serif), scalable spacing/grid, consistent buttons/icons, photographic crops, high contrast and ample touch targets. Dark forest header areas, warm ivory surfaces, amber primary exploration call-to-action, sage/charcoal supporting elements. No generic beige contour fill on every screen; use contour lines only as subtle brand texture. Preserve user route colours and dark mode. Create reusable components and remove inconsistent one-off margins/overflows.
- Explore: apply the approved opening-screen direction (real outdoor imagery across a substantial hero area, confident brand header/mark, obvious Explore/Plan/Wander affordance, live map directly accessible and compact recording control). Do not replace live navigation with a static image or impair safe recording.
- Journeys and My Life Mapped: use cohesive streamlined map/photo journal cards, useful time-period colour breakdowns and neutral confident explorer copy. Feed: authentic full-width balanced photos, clean author/caption/location and route actions, photo/map hero as central focus; retain test-mode transparency and moderation. Discoveries: striking real place photography, well-organised categories and search, distinct high-quality featured suggestions with deduped place entries; use compact fallback for unphotographed places. Planner/outing: real appealing destination imagery and a precise flexible time slider with realistic fit. Passport/Profile: restrained adventure identity, not badge clutter or generic admin layout. Carry through onboarding, settings, widgets, splash/launcher, saved places, details and empty states. Maintain all functionality, access and local data.
- More photos are central to the brand, not a nice-to-have: every hero/featured recommendation should use a correctly matched verified reusable real photo when available; expand reviewed photo coverage with actual rights/credits as detailed below. Never use generated mood-board imagery as a photo of a real destination. Prioritise photos and genuine quality over raw candidate counts. No restricted scraping/unapproved services.
- Provide actual updated screenshots from each primary page and a running integrated test APK, not a fresh concept deck alone. Compare side by side against current Samsung screenshots, test narrow/large text layouts, no clipped labels, overlapping cards or photo overflow, and working existing features. Use only sample data for screenshots. Maintain quality gates and no live release or purchases. This is a cohesive identity pass, not a separate navigation-app redesign or another bunch of feature placeholders.

#### Developer response (24 December 2026, night): brand applied in test build 1.0.76, screenshots pending
- ☑️ **The approved mark, redrawn as clean vectors:** the bold R with the winding road cut through it (a true cut-out, so it works on clothing, embroidery and any background), and the condensed ROAD LESS TRAVELLED / LIFE, MAPPED. lockup matched to the board. Everything is built from one source by `tools/brand/build-brand.js`:
  - masters in `docs/brand/svg/` (forest, ivory, black and white marks; positive, reversed and mono lockups; app icon) and `docs/brand/tokens.json`;
  - exports: iPhone icon, Android adaptive foreground, background and monochrome, splash, favicon, notification icon and widget badge.
  - It is not trademark-cleared.
- ☑️ **Across the app:**
  - the palette (forest #173B31, ivory #F5F0E6, charcoal #25332D, sage #A5B197, amber #D68A35) is set as theme tokens; road colours and dark mode are unchanged;
  - Barlow Condensed capitals for brand display and Barlow for headings, replacing the serif;
  - a forest header band with the R on every tab screen, with light status-bar icons and ivory/sage text inside it;
  - amber call-to-action buttons with dark text (4.75:1 contrast; white on amber fails);
  - journal map thumbnails in a sage map tone, with the beige contour wallpaper removed from headers.
- ☑️ **Screens:**
  - Explore welcome: a photo hero with the mark and SEE WHAT’S OUT THERE, an amber Find an adventure button, and compact Just wander and Start recording buttons;
  - onboarding: a forest hero with the lockup;
  - Profile: the lockup in the footer;
  - Planner: an amber Plan my adventure button;
  - widgets: the new badge and brand colours.
- 🟡 **Not yet done:**
  - side-by-side screenshots of every primary page against your Samsung screenshots (emulator walkthrough to follow);
  - large-text checks;
  - real outdoor imagery in the onboarding hero (bundled photos are only added in CI, so it uses the brand band rather than generated imagery);
  - further per-screen polish of Passport and Profile.

## Founder correction after real Samsung review — 24 December 2026 night (supersedes tone direction below)

The life map/journal and local feed are useful and the owner has tested them, but the visual result still feels generic, off-balance and too soft in wording. **Warmth means a cool, modern outdoor exploration/adventure brand for all ages, not self-help or patronising praise.** Keep the actual life map and useful stats; do not redesign the meaning out of them. Implement the following real fixes together in the next meaningful test build, not just another plan.

**Visual/tone fixes demonstrated on the Samsung:**
- Remove "Your first recorded walk: a lovely start" and similar cute/coaching language from My life mapped, its Journeys/Explore summary strip and other empty/first-trip headlines. Replace with concise, confident explorer language using the actual data, e.g. "Your first walk mapped", "148 km of new road" (example only; dynamically computed), "Your week in numbers", "See what's out there". No shaming, therapy talk or childish congratulation. Attractive typography, strong contrast, authentic outdoor photography, charcoal/forest, warm sand and amber accents; less repeated beige contour wallpaper and giant stacked white cards. Keep existing personal colour settings, the map and safety controls.
- In the Feed, uploaded photos protrude past the card's right margin, and the photo is cropped off the edge. The source in FeedPostCard uses `inner = width - 32` inside a Card with 16px horizontal margins AND 16px padding; actual content width is approximately width - 64. Measure the true available container width (onLayout or responsive 100%) for images, SVG route maps and all nested cards, use matching left/right margins and intentional aspect ratio, clip media to its rounded bounds. Apply to photo-only and route/photo posts, preview/moderator cards and editorial inspiration; test narrow and large screens, landscape/portrait photos and larger Android font settings. Don't use full screen width inside padded cards.
- Visual polish across all reviewed screens: no status-bar content overlap while scrolling, no clipped navigation label ("Discove…"; choose a fitting short label such as "Discover"), place picker rows wrap full names rather than "Semaphor…"; make photo count and distance badges not overlap; don't permanently occlude Discoveries cards/buttons with the huge floating "Save a place here" action (use smaller contextual CTA with proper bottom inset). Keep horizontal carousels obviously scrollable and legible; simplify overly large headings and repeated filters/empty space without reducing touch targets. Test the Samsung-size actual UI, with sample posts/photos and long place names.
- Retain the clear local test-mode notice and separate moderation controls, but make tester-only controls compact/collapsible so the actual feed is photo-first and not dominated by a test panel. No deceptive member activity; real cross-device/community remains separately gated.

**Discovery quality/photo coverage is a flagship release issue, not a cosmetic nice-to-have:**
- Samsung shows three adjacent Henley entries (Henley Beach, Henley Beach Jetty, Henley Beach) using the identical jetty photo, several entries for Greenfields Wetlands, repeated generic art and nearly all nearby pages with no real photos. The exact Henley duplicate can come from suburb vs beach vs jetty data and cross-source cache; current `mergeSamePlaces` only merges exact same name within 400 m and same Wikidata ID within 3 km. Investigate the actual keys/sources, not a one-off name denylist. Canonicalise across bundled catalogue, OSM, Wikidata, live and legacy cached entries; preserve aliases and existing user saves/photos, group genuinely related but distinct places (e.g. beach + jetty as related points, not three separate promoted cards) without conflating distinct beaches/businesses. Keep tagging/search precise and preserve actual coordinates for specific points. Regression fixtures for same beach name ~700 m apart, suburb/jetty vs beach and duplicate wetlands, online/offline old cache, widget/planner/feed surfaces, no duplicate-itinerary stops. Same image is a clue, never sufficient alone to merge. No destructive reset.
- The latest documented catalogue has 1,196 entries but only 86 licensed photos (~7% coverage); volume alone is not the quality bar. Increase **usable, place-correct real photography** with commercially reusable licence metadata and source/credit links, reviewed identity and image matching. Start with high-value recommended places and the actual nearby/photo-poor list: Semaphore Park Beach, West Lakes Shore Beach, Tennyson Dunes, Semaphore/Largs Bay/Grange jetties and Grange Beach, Greenfields Wetlands, plus prominent worthwhile regional SA and pilot-area outings. Verify access and photo subject; aim for every featured adventure anchor to have at least one verified real photo and ideally multiple meaningful views; report exact before/after counts of photo-covered and reviewed promoted/visible places, not just raw catalogue size. No restricted scraping, no stock/AI photos passed off as that specific place, no unapproved paid API, and no repurposing owner's private test uploads as published photos. Reusable ingestion (Wikimedia Commons, explicitly reusable official-source images, moderated opt-in community photos) and caching/fallback rather than one-off art changes. Show a smaller polished photo-first featured selection, wider mapped/unreviewed entries remain discoverable/searchable with a compact honest no-photo state; don't hide the uncertainty or use lack of photos alone to suppress all accessible exploration.
- Improve destination descriptions beyond "suburb of Adelaide" or "protected area": real reason to go, public entrance/parking as verified, access and season, walk length suitability where known, accurate photos. Never promote generic map tags as worthwhile activities without the evidence. A quality outing is worth trying again, especially at Wanderer price; avoid weak filler or duplicate venues even in sparse regions.

**Developer response (24 December 2026, night): de-duplication and photo coverage, in code and the bundled catalogue; not yet proven on the phone**
- ☑️ **Cause of the three Henley cards:** the map has three records there: the suburb "Henley Beach" (a point ~600 m inland, kept in the catalogue because it links to Wikidata), the beach itself (only in live map tiles) and "Henley Beach Jetty". The old merge joined an identical name only within 400 m and never joined differently named records; the curated photo entry matched any name containing "henley" within 1 km, so all three showed the jetty photo. Greenfields Wetlands is several map areas with one name, more than 400 m apart.
- ☑️ **One card per destination** across the bundled catalogue, live tiles and older cached tiles (`src/core/canonical.ts`, used by Discoveries, the map, the widget, the planner and the catalogue build): same record or alias, same Wikidata item, same normalised name within a distance that suits the kind (areas 2 km, points 400 m, a business only the same business within 150 m), same core name, and a jetty becomes a **related point** of the beach with the same base name ("Also here: Henley Beach Jetty" on the card and place sheet; its own coordinates kept; "Henley Beach Jetty" still finds the card in search and can be tagged at its own position). Distinct beaches that share a word (Semaphore Park Beach, Semaphore Jetty) stay apart. A photo is never a reason to merge, and one photo never leads two cards in a list. Old ids stay as aliases, so saves, contributed photos and saved outings keyed by them still find the card; nothing was reset. Outings never use the same destination twice.
- ☑️ **Real photos:** the catalogue's licensed photos are now shown on cards and in galleries (they weren't before). New photo step (`tools/catalogue/photos.ts`): the Wikidata item's own images, its Commons category, files taken close by, then a strict name search. Each file must name the place, have been taken near it, be CC0/public domain/CC BY/CC BY-SA with an author, and not be a street, building, person, map, close-up or old archive picture; one file per place. **Before → after: 86 → 167 places with a photo (7% → 14% of 1,192), promoted places with a photo 86 → 99 of 259, 86 → 358 photos, 85 places with several.** Named places: Henley Beach 3 photos, Brighton Jetty 4, Grange Beach/Jetty, Largs Bay Jetty, Semaphore Jetty, Glenelg Jetty, West Lakes Shore Beach and Greenfields Wetlands 1 each; Semaphore Park Beach and Tennyson Beach have none that pass the checks; Tennyson Dunes isn't in the catalogue (a curated entry now asks the photo discovery step for candidates). 🟡 None of the new photos is marked reviewed: the photos for the named places were looked at during development and six weak or doubtful ones were rejected in `tools/catalogue/reviews.json`, but approval needs a person. Exact counts in `docs/catalogue/COVERAGE.md`.


**Developer response (24 December 2026, night): visual, tone and planner fixes, in test build 1.0.76; not yet proven on the phone**
- ☑️ **Tone:** "a lovely start" and similar lines are removed. My life mapped, the Explore strip and Journeys use concise lines from the data: "Your first walk mapped", "6.5 km of new road this week", "Your week in numbers", "Nothing mapped yet", "See what’s out there". A test guards against praise words.
- ☑️ **Feed photo overflow:** media is measured from the actual container (`onLayout`) and clipped. Feed posts are edge-to-edge, photo-first cards; preview, moderator and my-posts cards use the measured width too.
- ☑️ **Polish:**
  - the tab reads Discover;
  - long names wrap in the post place picker;
  - the photo count badge sits clear of the distance and kind badges;
  - Save a place is a small corner button instead of a full-width bar;
  - the test community panel is one row of account chips, with the explanation behind an info toggle.
- ☑️ **Flexible time budget:**
  - a duration scale from 15 min to 12 h (15-minute steps to 4 h, 30-minute steps to 8 h, then hourly), with − and + buttons, screen-reader adjustable steps and shortcuts (45 min, 2 h, Half day, Full day);
  - the minutes are saved; old short/half/day settings map to 2 h, 4 h and 8 h;
  - radius, destinations, stops and order come from the budget: drive there, time at stops, parking and drive back;
  - it never exceeds the budget (the 110% tolerance is gone);
  - when nothing fits it suggests the nearest budget that works, with no padding;
  - times are labelled as estimates;
  - tests cover 30, 45 and 90 min, 3 h, 4 h 30, a full day, empty results, changed stops, old saved plans and the filters.
- 🟡 **Still to check:** the time scale and results on the running app, narrow and large-text layouts, and the status bar while scrolling on the Samsung.

**Flexible Adventure Planner time budget (owner explicit request):**
- Replace three fixed presets "An hour or two", "Half a day", "A whole day" with an adjustable horizontal duration scale/slider (e.g. 15 minutes–12 hours, 15-minute steps up to a few hours then sensible longer increments; show selected value clearly, e.g. 45 min, 3 h, 4 h 30 min). Accessible increment/decrement or typed fallback, common shortcuts optional, not the only choices. User should choose how much time they actually have, not conform to categories.
- This is not UI-only: `OutingPrefs.time` currently uses short/half/day; `OUTING_TIMES` sets fixed distance/stops/max and `buildOutings` accepts 110% max. Add persisted numeric time budget and compatible migration/default for existing saved preferences/plans; use it in search radius, destination selection, stop count and route order, actual trip time including outbound, time at stops, walking, return and reasonable allowance. Give precise estimates with caveats, prefer route-based travel times where available; never claim route is validated if estimated. Don't silently exceed chosen limit or suggest a two-hour outing for 45 minutes. Offer shortest useful alternative or explicitly request a longer budget if nothing genuinely worthwhile fits; no padding or invented stops. Ensure day/theme/diet/sealed-road/step-free/unexplored-road filters still work. Tests for 30/45/90 min, 3 h, 4 h 30, full day, empty results, recalculation after changing stops, route/time estimates and old saved plan. Verify the slider and result on the actual running app; showcase a real short outing and a longer hills/thrift/foodie outing with distinct destinations, realistic costs/access/hours and actual photos.

Preserve recorded history, recording fixes, user preferences and privacy; no production migrations, new paid services, live public publication or store release without permission. Keep developing the existing worldwide quality and cross-device community work. Provide a real integrated build and screenshots of actual fixed feed layout, discoveries without duplicates and planner with a meaningful custom time budget; no screenshots containing real private journeys/customer photos.

## Founder north star — 24 December 2026 evening

**A map of the life you're living.** Road Less Travelled should be the first app people reach for when they feel like going somewhere, whether a ten-minute walk near home, a spontaneous scenic drive or a trip overseas. It helps people notice what is around them, choose something worth doing, actually go, and build a meaningful lifelong map of places, roads, photos and memories. The map is personal by default; optional public adventure posts inspire real outings. Small everyday steps are meaningful in themselves, without judgement, pressure or comparing someone's worth by distance.

Use this as the acceptance standard for the existing feature work, not another roadmap or a pause to redesign everything:
- The adventure planner must give genuinely appealing, practical outings and real routes, not arbitrary nearby pins. Each suggested outing needs a clear reason to go, real place photos when licensed/available, worthwhile stops, sensible drive/walk time including return, route access and suitability, opening/seasonal considerations, and an easy way to change or skip stops. Do not fill empty areas with irrelevant attractions or present guessed distance as verified routing. Offer a truthful fallback when quality data is limited.
- A user should be able to say "where was that beautiful spot?" and find it again from their private journey/map or photos, then deliberately share a safe public place or curated route if they choose. Familiar public places can be tagged even when not worthy of featured recommendations. Prioritise real existing evidence and separate user tags from editorial endorsement.
- Design the repeat-use loop for **everywhere**, including regions with sparse data: discover → choose → go → automatically record → remember → optionally share → discover again. A good experience in Adelaide is the first proof, not the boundary of the product. Test authentic outings in multiple SA regions, elsewhere in Australia, then international pilots such as Bali; expand the same quality process in each region rather than implying a huge raw map catalogue means verified global coverage.
- Judge the product by whether people actually want to take the suggested outing, find it worthwhile, and return for another. Keep the existing reliable tracking, privacy and launch requirements; do not expose private journeys or live locations or activate public posting/spend without authorisation. Keep the positive focus on living, not scrolling or collecting achievements.

### Make the app feel like a life journal, not a satnav — 24 December 2026 evening

Founder feedback: the current screens are cute and useful but feel like another everyday navigation app; they lack warmth, story, atmosphere and the sense of actually living. Make this a **real app UI improvement**, not just a slogan, new icons or more badges. Keep the usable map, recording controls, all existing data and catalogue/feed work. No broad rewrite or new backend dependency required for this first pass.

**First implement a welcoming Explore experience and matching personal journal:**
- Parked/non-recording Explore opens into a beautiful, personal, photo-led welcome/expandable panel (map-first layout still available immediately; preserve chosen view). A small headline such as "Your world is waiting", then a real nearby featured adventure with its place name, actual licensed photo, distance/time and why it is worth going. Clear prominent choices: "Just wander", "Find an adventure" and "Start recording". When there's no suitable nearby or licensed photo, use restrained branded imagery honestly labelled, not fabricated place photos or recommendations. Keep active driver view minimal and unchanged; do not block the map, introduce a mandatory welcome screen or make users tap while driving.
- Give people a reason to return even on ordinary days: a compact private **My life mapped** section, e.g. "Your week in the world", coloured work/everyday/adventure split, time out exploring, new roads, walks/steps if actually available, and places visited. Let users switch day/week/month/year/all-time, view their personal map by those categories and open the matching journey/memory. Include unknown/unclassified data; no invented time outdoors or assertions about someone's life based on missing recordings, no judgement or comparisons. Celebrate a first little walk/new street as warmly as a big road trip. Keep user colour choices and no double-counting.
- Evolve Journeys into a visual life journal grouped by **day** (with week/month navigation): an actual daily map thumbnail with recorded colour-coded journeys/walks, optionally real photo memories and a short note/place names, individual trip details accessible. An optional end-of-day or after-journey memory prompt when parked, never required. Make it easy to revisit "where were we that day?" and view on map; no forced social posting or badge grid. Existing summaries, privacy, purpose filters, editing, backup and all history stay intact.
- The design language should feel like an independent outdoor lifestyle/travel journal: warm off-white, eucalyptus/deep forest, sun-warmed ochre/clay accents, readable editorial headings, real landscape photography with subtle topographic textures and generous spacing. Not another ordinary stack of generic white cards, nor cluttered motivational quotes. Use natural copy, local imagery and the user's own recorded memories; fresh empty state should feel inviting rather than a failure ("Every adventure starts somewhere"). Keep contrast, large touch targets, safe navigation and map legibility. Consider a friendly recap share card from user-selected non-sensitive content only.
- Show a real running Android implementation with screenshots of populated and empty Explore/My life mapped/Journeys, including the existing map and recording state, not only concept images. Verify actual totals, period filters, date drill-down, photo fallback, no startup performance regression with populated data, responsive tabs, and recording/driver safety. Use throwaway/sample journeys for screenshots; preserve private history. Continue community and catalogue quality work in parallel. Ship a working test build, distinguish real data from test data, then review the visual feeling with the founder before wider cosmetic changes.


#### Developer response (24 December 2026, night) — first pass in test build 1.0.73, not yet reviewed on the phone
- ☑️ **Explore welcome (parked, not recording):** a collapsible card headed with a greeting and "Your world is waiting". It shows the top nearby place, ranked the same way as the widget, with its licensed photo (or an illustration clearly labelled ILLUSTRATION), distance and one honest line on why it's worth going: the place's own description, or what that kind of place offers. Below that: Start recording, Just wander and Find an adventure; a "Your week in the world" strip; auto-recording status; and "Surprise road". The chevron collapses it, and the choice is remembered. The map stays visible and usable. The recording bar and driver lock are unchanged. With no nearby place it says "Every adventure starts somewhere" and points to the planner.
- ☑️ **My life mapped** (from the Explore strip or the Journeys card):
  - views for day, week, month, year or all, with Earlier/Later;
  - a coloured split of Adventure, Everyday, Work, **Unclassified** and Walking;
  - new road, time on the move (only recorded journeys), steps only when a walk recorded them, places along the way, and the day-by-day journeys, each of which opens;
  - "See your roads by purpose on the map". The map shows all your roads, not just the period, and the screen says so.
  - A first recorded walk or drive is celebrated, and a quiet stretch is described gently with no comparisons.
- ☑️ **Journeys as a day-by-day journal:**
  - month headers with jump chips;
  - each day shows a map of all its trips in their colours, your first trip photo of the day, the places passed and your note;
  - each trip shows its time, distance and new road, with a tag you can tap and a link to its full detail;
  - "On the map" goes to that day;
  - a gentle optional prompt to add a note or photo about today.
  - Filters, tagging, editing, backup and history are unchanged.
- ✅ **Tests:** the calculations are tested: periods, no double counting, unclassified kept, steps never invented as zero, a first walk celebrated, day grouping. 254 automated tests pass.
- 📋 **Not yet done in this pass:** a recap share card, filtering the map itself to a period, and broader visual polish across other screens. Those wait until you've reviewed the feel of this pass.
- ✅ **Emulator walkthrough of 1.0.73 (all CI jobs passed):** screenshots show the Explore welcome with a real nearby place and its licensed photo (Morialta Conservation Park), Journeys as dated day cards with day maps, notes and trips, and My life mapped in the week, month and all-time views with sample journeys (Adventure, Everyday, Work, Unclassified and Walking split; 3,840 steps only from recorded walks). Tagging "Semaphore" in a post now finds Semaphore, Semaphore South and Semaphore Park as mapped places. These used the emulator build's sample journeys, not real data. Start-up: tabs answered in 4.5 to 6.6 s on the emulator (mostly test-tool overhead); the "Explore did not answer" warning was the check looking for wording the new card no longer shows, now fixed.
- ☑️ **Polish from those screenshots (test build 1.0.74):** the life headline now uses the phone's units (it said km beside miles); the welcome's "why go" line skips descriptions that start mid-sentence; journey rows wrap instead of cutting off the new-road figure.
- 🟡 **Empty-state screenshots:** the walkthrough loads sample journeys at start-up, so it can't capture the empty Explore, Journeys and life screens yet. Their wording is covered by tests ("Every adventure starts somewhere", the gentle quiet-stretch line). A clean-install capture is still to do.
- 📋 **Waiting on Kara:** a review of the feel on the Samsung with real journeys.

## Current founder priority — 24 December 2026 midday: deliver the actual catalogue and community experience
Kara is disappointed that the latest build still offers a small demonstration rather than the extensive discovery and social experience requested overnight. This is NOT a request for another minor testing-only APK, a few isolated sample cards or a larger planning document. The earlier shared-route, Instagram-inspired feed, themed adventure and worldwide quality brief remains the source of truth. Implement a meaningful testable increment now. Preserve the fixes already working and all private user data.

**Next two deliverables (work in parallel as feasible):**
1. **Catalogue volume and quality:** build and run an actual reproducible regional ingestion/validation process of the already agreed appropriately licensed existing sources; produce a substantially larger real initial SA catalogue across multiple regions, not only 36 entries or familiar Adelaide metro destinations. Target an initial 100+ real deduplicated candidates across multiple regions and categories, with a meaningful reviewed subset and photo manifest; report exact counts by region/category/verified/candidate/photo-covered. This is a target, not permission to inflate the count. Include meaningful hidden gems, op-shop, café/food, market and farm-gate destinations, with official confirmation for promoted anchors and dated opening/access/diet evidence. Add actual useful filters, search and an outing per theme that uses the greater catalogue. Implement the worldwide reusable data model, test curated pilot data outside SA (including Bali) without claiming global verification. Unknown or conflicting pins must not fill trustworthy itineraries. No scraping restricted content, no unapproved service costs.
2. **Community:** go beyond editorial samples and local-only static feed. Build the full user workflow using a local/test backend or safe isolated staging, with two throwaway accounts and test datasets, without accessing live user data or enabling actual public publication. Post a place-tagged photo or deliberately trimmed public-safe route draft, preview/consent, moderation approval, show in the other account's cohesive photo/map feed, save, open map/route, Take me on this adventure, and report/withdraw/block. Optional explorer profiles and appreciation/follow proposal as in the brief. Keep all raw histories, work routes, homes, live location, timestamps and private data out. Test real persistence/access controls and two-account interaction, not a demo of fake member posts. If real public posting itself needs production storage/moderation/migration approval, prepare the exact additive migration, staging verification, cost/limits and specific owner decision needed; do not treat that as a reason to leave all reversible development undone. No real public activation, unapproved deployment, data migration or payment.
3. **Recording:** owner reports the app did automatically start on a real Samsung this morning and manually stopped around the five-minute parking delay. Installed latest build not independently confirmed. This is encouraging first real-device evidence, NOT a full pass; auto-stop/save and consecutive drives still need a normal-life test. Don't unnecessarily regress tracking or delay all feature delivery waiting for it. Keep diagnostics available; continue real-device verification.

Send one working integrated Android test APK, screenshots of real functioning new flows, counts demonstrating the catalogue grew, and a short honest changelog of what's truly implemented versus staged/blocked. Run tests and verify the actual app screen entry points, not only the test runner. If any requested item is blocked, identify precisely which approval or external resource is required and continue all independent safe work. No merge to main, store release, billing, live migration, spend, or Rediscovery changes authorised.

### Founder explicit product refinement (24 December 2026 midday)
- Make the **actual community news feed** a dedicated, obvious first-class destination. Users should be able to scroll posts from other people showing real adventure photos, a shareable route/map, or both, with a short user-written story/caption of where they went and what they found. For public posting require either a tagged, verified public place or an explicitly curated and privacy-trimmed public-safe route linked to it (or both). Not a generic unlimited social media feed; the content is about places and real-world exploration. Include prominent Create post action, photo selection, required place/route tag, caption, map preview and consent, moderation/report/block/removal, save, open map and Take me on this adventure. Currently CommunityFeed uses static SAMPLE_POSTS and a Share a photo Alert redirect, not an actual user-to-user feed. Replace that with an end-to-end working test workflow; use sample data only as clearly identified editorial inspiration, not fake member activity. No actual public publication without explicit launch/privacy/backend approval; use isolated test accounts and staging/local data now.
- The app's foodie/market/thrift experience should reflect the founder's taste: prioritize independent cafés, family-run/locally owned food businesses, vintage and charity/op shops, farm-gates and public markets; not generic fast-food chains. Exclude fast-food/large chain franchises from promoted café/foodie itineraries using source-backed brand/operator/category evidence and maintained exclusions; do not infer independent ownership from no brand tag. Offer honest independent labels only where verified. Avoid irrelevant mainstream junk-food suggestions rather than claiming the app never has any mapped chain in the base map. Keep optional vegan/GF/organic filters and cautious diet wording; distinguish verified local business, review source and date. Include attractive, specific reasons to visit and legitimate licensed pictures where possible. Add distinct first-class choices (thrifting day, cafés/foodie day, markets/farm gates) not one vague food category; mix with scenic/adventure stops if requested. The current themed controls exist inside the Wanderer preview (Plan a trip → Preview it free → interests), but the actual device experience must be obvious, good and rich, not a hidden control with a thin catalogue.
- Owner is not approving the sample preview as finished. The release target is a compelling fully functioning product on Apple App Store and Google Play, with these major features tested together and store prep progressing in parallel; update with genuinely working feature increments and exact blockers, not repeated minor test-only APKs. Keep prior worldwide coverage and quality gates, real recording, approved spend/privacy restrictions and existing progress.

### Real Samsung widget regression — 24 December 2026 midday (high priority)
Owner's current home-screen large widget recommends **Grange Hall, 1898** under Where to next, despite the recent fix for Grange Hall as a misclassified lookout. Screenshot evidence specifically confirms the widget problem; build number was not visible. Do not simply add another one-off denylist to the planner.

Code review points to two gaps: src/core/places.ts kindOf rejects building-name viewpoint tags during *fresh parsing*, but isSuggestable only filters heritage agreements/covenants/unnamed. src/services/places.ts cachedTile puts cached places into memory even when their catalogue version is stale; cachedPlaces uses isSuggestable, so an old classified lookout can survive while data refreshes or offline. src/services/widgets.ts whereNext chooses a daily item from five nearest named cached places, distance >800m, with no worthwhile/reviewed-quality ranking. It separately selects the closest wishlist item, which may also contain a stale misclassified place. This is a likely mechanism, not proven on the actual phone.

- Revalidate **already parsed cached** places using current classification/exclusion rules in all load/read paths, invalidate/bump cache version where appropriate (including memory/offline stale data), prevent old incorrect categories from reappearing. Retain user-authored private notes/saves rather than silently delete; avoid suggesting invalid stale records automatically. Separate a user's intentional wishlist from promoted editorial suggestions.
- All recommendation surfaces (widget, Where to next, Explore/Wander nearby suggestions, Discoveries, planner, sample/feed curated cards) should use the same quality gate and suitability ranking, not nearest-name/random-first-five. A featured adventure should have real reason to visit, appropriate category/context and verified public access/quality. Prefer reviewed worthwhile places with photos, less predictable destinations; when none fit, offer a neutral "Find a new road" / "Explore nearby" action, never filler. Honour chosen interests and rotate meaningful suggestions, keep existing widget recording controls.
- On upgrade/refresh, update existing installed widgets and clear stale bad suggestion without requiring uninstall, clearing personal data or re-adding widget. Regression test with an old serialized Grange Hall (kind=lookout) cache entry, an old wishlist reference, a legitimate hall in heritage context (not a lookout), freshly parsed bad tag, no network and widget update after upgrading, and verify real widget output on the emulator then Samsung. Include exact expected UI: no Grange Hall as recommended next adventure, and better verified alternatives when present. Fix clipped line text where visible.
- Continue richer catalogue/community work simultaneously; this is a concrete quality regression, not a reason to ship another test-only build or postpone agreed feature implementation.

### Real Samsung blocker — 24 December 2026: app opens but freezes
Owner tried to screen-record the actual app to demonstrate it. On opening, the purple explored-road lines do not appear, and bottom navigation taps including Discoveries do not respond. This is a real-device startup/resume freeze, not confirmed data loss or proof of map-only failure. Build number, network, recording state, duration and whether closing/reopening resolves it are not yet confirmed (likely current test build; do not assume exact version). She has been told not to uninstall/clear storage. Treat as P0 reliability regression for release.

Investigate on actual populated/upgrade data, not only a clean emulator fixture: open/reopen/resume after automatic recording/manual stop, with/without network, after being in background, with many cached places and explored roads. Check JS responsiveness, native map rendering/gesture and blocking overlays, SQLite/processing/sync/widget startup contention and expensive synchronous map/catalogue filtering; these are hypotheses only. Use a redacted log/timing trace including bootstrap phases, tab responsiveness, map data ready and actual build, with no precise locations or personal data. If map/network/cached POI loading is slow, render last known safe history when available, give clear nonblocking loading/error/retry state and keep all bottom tabs usable; never silently show zero or imply explored roads were deleted. No data reset/destructive migration, preserve journeys and recording. Test upgraded nonempty database, lock/unlock/resume while automatic mode on, taps into each tab immediately, explored purple lines return and complete journey history intact. Fix promptly in parallel with catalogue and social feature development, do not postpone all major features or send another build just for a change in test script.

#### Developer response (24 December 2026, afternoon and evening) — fixed from 1.0.67; Kara confirmed taps and purple roads work on 1.0.67
- ✅ **Real cause, found from Kara's 1.0.66 video:** the app opened at world view (the saved map position was zoomed right out). At that zoom, the code that looks up nearby discovery places listed every 0.1° square on Earth (about 6 million) each time the map stopped moving, before trimming the list. That blocked the app's JavaScript for many seconds at a time, so the tabs, Wander and Search couldn't respond and the purple road layer never loaded, while pinch-zoom (handled natively) still worked. **Explored roads were never deleted**; Kara's purple roads reappeared on 1.0.67.
- ✅ **Fix (1.0.67):** the lookup now lists only the squares near the centre of the view (a test checks the world view finishes quickly and returns the same nearest places). Places aren't looked up at all below zoom 8. A saved view zoomed out further than zoom 5 is ignored at start-up, so the map opens near the latest explored road.
- ☑️ **Earlier fix kept (1.0.65):** widget maps are drawn in short slices so taps are handled in between. That was a real stall but not the main cause. Explore shows "Loading your roads…" instead of a false "0 km".
- ✅ **Wander colours (1.0.68):** amber "new road" lines were being drawn on top of the purple explored roads, because the amber layer was added later. Both layers are now always present, in the right order, with amber only from street zoom (11.5) when Wander is on, and a land-coloured edge around purple so the two never blend. Kara saw the overlap on 1.0.67; **not yet re-checked by Kara on 1.0.68+**.
- ☑️ **Diagnostics:** Help → Recording & widgets → "App start-up check" lists the last few openings: phase timings and pauses (timings only, no places). From 1.0.71 it ignores time the app spends in the background, which made the emulator report a misleading 76-second "pause".
- 🟡 **Emulator check:** the walkthrough taps the tabs straight after a cold start and a resume (about 4.5–5.5 s per tab, mostly the test tool's own screen-reading time). The zoomed-out test in 1.0.70 didn't get past the search screen (a test-script problem, fixed in 1.0.71).

## Founder direction update — 22 December 2026

**Priority change:** move the actual visual redesign forward now, alongside reliability and secure foundations. Kara wants to install and see the redesigned app, not keep reviewing disconnected features on the old interface. The emotional goal is for someone to open the app and immediately want to go on an adventure. A compelling experience and recurring income are priorities; this is a separate business from Rediscovery Isle. Keep the existing working features and all saved data. This update takes precedence over the earlier sequencing in sections 5, 15 and 17; revise the roadmap accordingly, without removing launch/security gates.

### First visual delivery
- Use the reference images Kara already supplied to Claude. Create a coherent, premium outdoor/travel identity: earthy colours, subtle topography, beautiful authentic imagery, thoughtful spacing and readable type. The map is the hero, not a generic dashboard.
- Implement the Explore screen first on the test branch and show the actual running app; then carry the visual language through Journeys (photo-led journey/trip timeline), Discoveries (photo-led place cards and galleries), Statistics (collectible illustrated outdoor badges, progress and recap), Profile, onboarding and widgets. Fix clipped text and awkward spacing. Do not sacrifice map usability, accessibility or current functions.
- Both widgets now visibly display the existing 119 km of explored roads on the Samsung; this confirms display, not Start/Stop or recording. The small widget is acceptable for now. The larger widget should feel like an invitation to explore (e.g. “Where to next?” and “Start journey” or “Start adventure”), with a more beautiful, legible map and the same redesign language. Keep one-tap manual recording. Confirm widget recording and refresh on a physical device.
- Suggested brand line to test: **Adventure is closer than you think.**

### Automatic recording is essential, not a premium upsell
The founder herself forgot to press Start on an outing. Users should not need to remember to open the app after explicitly opting in. The Samsung settings screen shows automatic recording ON, Driver selected, and optional privacy-pause controls; it does not establish whether recording was enabled during the missed trip or whether automatic detection worked. Make automatic readiness, permissions, battery restrictions, paused/active status and resume understandable. Retain manual recording, privacy pause, opt-out, driver/passenger choice and offline recovery. Make opt-in clear during onboarding, with the option to decline. Do not suggest that paying or installing via an app store removes OS background restrictions.

Review the existing automatic-drive implementation before changing it. Verify on real Android and iPhone devices: consecutive and short drives, locked screen/background, detection delay and missing start segments, automatic stop/save, no duplicate journeys, offline loss/recovery, battery impact, privacy pause/resume, and avoidance of false walk/cycle records. On Android, test the background foreground-service restrictions and any notification fallback. Do not require a driver to interact with a phone while moving. Record what actually passed versus what remains unverified.

### Local discovery and meaningful adventures
The distinctive promise is a living lifetime map **and** encouragement to explore your own backyard as much as distant destinations.
- Expand “Surprise me” into useful, optional local adventure ideas: choose available time (30 min, 1 hour, half-day) and terrain (coast, hills, country); suggest safe publicly accessible unfamiliar roads or places. Encourage an optional “Explore your backyard” adventure: find a new road, visit a nearby lookout/waterfall, pack a picnic, explore a town you usually pass. No speed goals, pressure, or leaderboards for driving.
- **Hidden Gems** (new product direction): users may explicitly publish a chosen photo and place pin (e.g. picnic spot, waterfall, scenic road or favourite lookout) for nearby explorers to discover and save to their wishlist. Keep ordinary photos, journeys and live location private by default. No public route histories, public live location, home/private addresses, sensitive sites or unsafe access; no messaging strangers or general social feed. Public publishing needs clear consent, age-appropriate defaults, reporting, moderation, removal controls and legal/safe-access guidance before release. Design the concept with the core interface now; implement and release public publishing only after the privacy and moderation foundations are ready. This narrowly extends the previous private-sharing policy; it does not make personal user data public.
- Build up memories over time: photo memories attached to places and trips, lifetime map, yearly recap and optional share cards without sensitive details. Illustrated badges reward discovery, not speed.
- Premium should feel worth voluntarily choosing, rather than locking away data or core recording. Keep manual and automatic drive recording, personal road map and basic discovery useful for free; consider premium travel albums, custom adventure planning, richer recaps, shared trips, friend challenges and map customisation. Public gem browsing should be accessible without a subscription. A$4.99 monthly / A$39.99 yearly remains a provisional pricing proposal, not approval to activate payments.

### Wander without a destination (founder clarification, 22 December 2026)
The core experience must also work for spontaneous drives with no destination or prescribed route. The problem is that people who love exploring often accidentally repeat the same roads and miss interesting nearby stops, even when they deliberately set out to discover something new.

- Add a **Wander / Explore freely** mode to the Explore design: show explored vs unfamiliar roads clearly at useful junction-level zoom, and optionally suggest a few nearby unexplored public roads without requiring a start point, destination or turn-by-turn navigation. The choice remains the explorer's. Keep route guidance optional and don't direct anyone onto restricted, dangerous or unsuitable tracks.
- Add **built-in places worth exploring** from day one, independently of future community-submitted Hidden Gems. Seed a useful catalogue from suitably licensed public map/place data and curated, verified sources, starting with South Australia as the test area and expanding worldwide through a consistent data model. Examples: beaches, waterfalls, lookouts, nature walks, conservation parks, public sanctuaries, picnic spots, scenic roads/drives and interesting lesser-known towns. Distinguish built-in/curated places, community recommendations and private saved places. Don't invent locations or imply unverified access; show source/attribution, relevant access information and seasonal closure/fee caveats where available.
- Make places discoverable on the map as tasteful category pins. Offer optional nearby suggestions without changing the user's intended direction: e.g. “A hidden walking trail is nearby” or “There's a lookout a little further up this road.” Present intentional details (distance, photo when licensed, what makes it worth visiting, safe public access) and save for later. Let users choose categories, hide pins or turn suggestions off. Prevent clutter with clustering/zoom-aware display and avoid continuous location uploads. No interactive prompts or distracting visual alerts to a driver in motion; use a passenger or parked discovery experience, with safe deferred suggestions.
- For the first actual Explore redesign, show how spontaneous wandering, unfamiliar-road visibility and seeded discovery pins fit together. Use a clearly identified sample/local test catalogue until the real data source, licensing and coverage are verified. Demonstrate a short destination-free scenario rather than only a planned route. Keep the core discovery experience free; premium can add richer filters, saved collections, custom adventure planning and offline discovery packs without making basic exploration feel incomplete.

### Journey purpose and the balance between work and adventure (founder idea, 22 December 2026)
Driving a lot for employment does not necessarily mean exploring for enjoyment. Let the personal map reflect **why** somebody travelled, not merely how far.

- Add optional journey purpose tags with user-chosen colours, initially Work, Everyday and Adventure (plus unclassified; consider custom tags later). For example, blue work routes and purple adventure routes. Purpose tags should be easy to assign before departure while parked, or to review and edit after an automatically recorded journey. Support a default purpose the user can change, without interrupting reliability or requiring interaction while driving. Don't infer work/personal life from location or make assumptions about somebody's enjoyment of a trip.
- Add an alternate purpose-coloured map view with filters per category; preserve the existing personal/family colour map. Where a road has been travelled for multiple purposes, keep the histories separate and use a clear overlap treatment or filtered view; don't silently overwrite earlier trips. Retain unique-road accounting separately from total distance.
- Show a simple private “Work vs Adventure” breakdown of distance, driving time and journeys for a chosen period, with everyday/unclassified visible rather than forcing a binary. A monthly/yearly recap might say “This month: 800 km for work, 120 km exploring for yourself” (illustrative only). Use positive encouragement such as “Make a little time for your next adventure,” not judgement, guilt, or claims that kilometres measure how much someone is living.
- Keep classification and basic purpose-filtered maps accessible; richer custom categories and multi-period insights could add premium value. Include the data model and map treatment in the design now, then implement after the first visual/reliability milestone without delaying that test build. Treat work journeys as private/sensitive by default; especially no public sharing of routes that might reveal customer/client addresses or movements. No employer monitoring, client identifiers or public rankings.

### Real-world exploration challenges, walking and future Rediscovery connection (founder direction, 22 December 2026)
Expand the vision from a road tracker into an interactive record of real-world adventures: the app should inspire people to go outside, discover places and make memories with friends or on their own. Keep the first Explore redesign and reliable driving launch focused; design room for these additions rather than delaying that first visual build.

**Challenges and achievements**
- Make local exploration challenges a meaningful part of the experience: visit three new public parks, discover a new beach or walking trail, explore five unfamiliar streets, find a picnic spot, visit a town, or explore a different neighbourhood with a friend. Offer a gentle starter challenge that is achievable near home as well as longer regional/worldwide adventures.
- Make progress tangible with checklists, attractive collectible illustrated badges/passport stamps, area-completion progress, seasonal collections and unlocked adventure ideas. Actual exploration, not time spent looking at the app, earns progress. Avoid pressure, streak penalties, speed targets, financial rewards for distance, or incentives to drive while tired or take unsafe routes.
- Optional friendly competition: within explicitly invited groups, compare area exploration (e.g. percentage of accessible roads explored in a chosen area by each member, or cooperative group progress). Make scoring transparent, distinguish travel modes, deduplicate repeated roads and avoid rankings by speed or raw distance. Include opt-out, cooperative challenges and personal-best alternatives; never require sharing a person's precise route or location to participate. Share only consented aggregates and achievements; no public route maps, live locations or automatic publication. Different access needs and travel modes should be respected.
- Keep a useful starter set free, with full/custom/group challenge catalogues and richer recap options as potential premium additions.

**Walking and movement (planned expansion, not a current feature)**
- Support walking as its own optional activity type, manual Start/Stop initially, with an independently chosen map colour and activity filters. Activity type (drive/walk) is distinct from purpose (work/everyday/adventure). A friend walk, neighbourhood loop and overseas walking adventure can become part of the same lifetime map, with separate walking distance, steps (where the device provides reliable measurements), and explored paths/areas. Do not mix walking distance into unique road-driving stats or guess step counts. Keep repeated local walks meaningful without inflating unique-path statistics.
- Investigate automatic walking detection and permission-based phone step/activity sources on Android and iOS, with device and OS behavior verified; consider Health Connect / Apple Health integrations only after checking current platform permissions and policies. Allow manual recording if automatic detection is unavailable. Make consent, pause, deletion and privacy clear; never collect health/activity data solely because location is on. Walking tracking must not be discarded by the current driving-only automatic classifier when the user has explicitly enabled walking. Avoid double-counting between trackers and distinguish walking from cycling and driving. No prompts while driving.
- Use encouraging, inclusive progress for beginners and people with different mobility levels: a new street or one short outing can be an achievement. No shaming, health claims, or comparisons that equate kilometres with worth or wellbeing. Protect precise home locations and make personal movement data private by default.

**Potential future connection with Rediscovery Isle**
- Kara sees these real-world adventures and movement goals as potentially complementing Rediscovery's offline wellness activities. Plan for a future optional connection: opt-in verification of a completed walking/exploration challenge or user-chosen aggregate achievement, rather than transferring exact locations, routes, health records, or family data.
- Keep the two apps, repositories, accounts, data and release schedules separate now. No integration implementation, account linking, cross-app data sharing, external service enrolment, purchases or changes to Rediscovery are authorized. Investigate a minimal consent-based connection and present a proposal later, once the standalone app is working and privacy requirements are clear.

### First Explore test build — founder visual review, 22 December 2026 (night)
Founder review of the first Explore redesign: the feature direction is promising, but the visual direction is **not approved as the finished look**. The founder sees amber roads, Wander, a few pins and revised headings, but most of the app still feels like the original functional tracker. The screenshots corroborate this: Journeys remains a plain list of text cards, Discoveries retains the large empty-state and plain category chips, Statistics/Achievements still uses generic icons with truncated labels and descriptions, and the map controls look crowded. The visible journey history and achievements are retained in the test build; do not reset or expose personal route records.

**Next visual milestone — one cohesive, usable app experience, not another minor map-only tweak:**
- Keep Wander, place pins and automatic recording status. Refine the map's visual hierarchy: the thick amber lines currently overwhelm dense street networks and compete with the user's explored routes. Use more restrained amber, appropriate thickness/opacity at different zooms, stronger distinction for recorded journeys and a concise legend; preserve junction readability. Reduce/collapse the large lower card when exploring and make upper controls fit common phone widths without clipped text. Keep the map itself practical and responsive.
- Carry the reference-led outdoor brand across the real app, using a coherent typography, palette, subtle natural textures, editorial imagery and well-spaced controls. This is not just changing colours, fonts or adding cards. Use the previously supplied travel-gallery, topographic outdoor and vintage patch references as visual targets. Show a stronger sense of adventure.
- **Journeys:** make the real timeline feel like a travel journal, with route thumbnail, destination/date, distance/new roads, space for real trip photos/notes and purpose colour in the design. Use existing data; do not invent a recorded photo or location. Design and implement the currently supportable pieces now; accurately label any as-yet unbuilt interactions.
- **Discoveries:** make nearby places inviting, with real photo-led cards when assets are licensed, category and location, a saved places/wishlist distinction, and a helpful first-run experience even if there are no saved discoveries. Clearly distinguish built-in places from future community Hidden Gems. Avoid presenting a test catalogue as comprehensive verified real-world coverage.
- **Achievements / Adventure Passport:** replace the generic icon grid with recognisable, illustrated outdoor patch-style collectibles and readable names/criteria; show meaningful progress and a few clear next adventures. Connect existing achievement unlocks to the new visual treatment without losing them; actual additional challenge logic should be explicitly scoped.
- Include a clear visual path for friendly challenges, Work/Everyday/Adventure filters and walking that matches real implementation status. Do not produce fake buttons, imply planned features are live, or expect the founder to test work that exists only in notes. Revisit the sequencing of walking and basic journey-purpose/challenge functionality with the founder rather than assuming post-launch deferral is approved.
- The next review should show the actual new app (including Journey, Discovery and Achievement screens with example states and current data), side by side with the design direction where helpful, before more small feature tweaks. Provide one test APK/version and a short list of what is genuinely implemented, what is a visual demonstration only, and what remains unbuilt. Keep technical reliability/security work in parallel; no merge, spending, integration or production release is authorized.

### Overnight mission — founder priority, 22–23 December 2026
Kara wants an actual, visually impressive, distinctive Android test build to wake up to. Work autonomously on the test branch overnight, making ordinary reversible design and implementation decisions without waiting for a new round of minor visual sign-offs. The goal is not feature-count theatre: make a genuinely better, more appealing and more useful adventure companion that people will choose, enjoy using repeatedly and willingly pay for. Do not stop after adding one more card or adjusting a colour.

**Deliver in order, continuing as time and resources permit:**
1. Build one coherent, reference-led visual experience across Explore, Journeys, Discoveries and Statistics/Adventure Passport; then align Profile, onboarding and widgets. Use real functioning interactions and preserve existing journeys, saved places, achievements, backup and family features. Use tasteful licensed or original visual assets, not misleading fabricated trip photos. Make the actual app look like a polished outdoor travel brand, not a technical dashboard.
2. Make the distinctive free experience tangible: spontaneous destination-free Wander, unfamiliar roads, browsable nearby discoveries, reliable opt-in recording with clear readiness, and a compelling first-run experience. Improve the amber map hierarchy and responsive layouts based on the latest founder review. Keep automatic recording free.
3. Implement as much of the already-agreed functionality as safely achievable, with particular emphasis on journey-purpose colours (Work/Everyday/Adventure), actionable local adventures, attractive collectible achievements and progress, a clear discovery/wishlist flow, and a path to friendly challenge experiences. Preserve data with additive migrations; maintain privacy and avoid fake functionality. If backend work for public/community features is not ready, leave posting disabled and clearly label what is planned. Walking remains an agreed direction, distinct from drive stats; implement only if it can be made reliable without derailing the core.
4. Make premium genuinely compelling for the proposed A$4.99/month, beyond adding photos. Prioritise distinctive value: personalised adventure planning by time/terrain and unexplored areas, unlimited custom challenges and shared group adventures, richer private work/everyday/adventure and area-exploration insights, custom maps/filters, trip albums and story recaps, offline discovery packs, and useful group planning. Choose the strongest set for the launch rather than promise every idea. Demonstrate the actual customer experience and a clear value comparison with the useful free tier; do not activate live billing, misrepresent unbuilt benefits or paywall data retention/export. Mark proposed versus implemented features.
5. Run tests and check screens at realistic phone sizes, including empty, populated, recording and offline states as appropriate. Fix obvious layout issues and regressions before leaving a fresh Android test APK, version, screenshots, brief changelog, and a small focused morning test. Document precise unfinished work, any blockers and what still needs device verification. Update the shared handover and progress tracker with the truth, not broad claims of completion.

Protect current data, existing functionality, recording privacy and launch/security gates. No spending, new paid services, live subscription activation, app-store submission, merge to main, destructive migration, or changes to Rediscovery Isle are authorized. Prioritise a tangible, testable and cohesive build rather than promising everything can be finished overnight. If time or compute is constrained, leave a working test build with the highest-impact changes completed and an honest summary.

### Execution and review
Give Kara a concrete, short visual test build with a clearly stated version and what changed (including screenshots and a simple pass/fail test), rather than telling her to test unspecified changes. In parallel, keep production signing, backup/restore verification, location reliability, costs, store requirements and privacy/security on the launch checklist. Preserve current recorded journeys and existing functionality throughout. Report what is implemented, what is a concept, what is real-device verified, and what is still pending. No production release, paid service activation, subscription activation, or destructive migration is authorized by this update.

---

### Founder review and next implementation milestone — 23 December 2026 (morning)
Kara has seen the overnight build and says it is looking better. She wants Claude to proceed now with the remaining features so she can test the actual complete experience. This is approval to continue reversible development on the test branch, not final visual approval, an approval to publish, or proof that every feature works on her phone. Preserve and build on the current cohesive design; no more prolonged cycles of documentation-only changes or static placeholders.

**Prioritised implementation for end-to-end test:**
1. Complete the purpose-coloured map (Work / Everyday / Adventure, user-selected colours and default, filters, unclassified, repeated road overlap); preserve the personal/family map and unique-road totals. Keep work routes private by default, and test that family sharing cannot disclose work-only roads or client-related stops. Prepare additive versioned cloud migrations and backup/restore tests for purpose, notes and wishlist; do not apply them to the live database until explicitly approved.
2. Build the starter Adventures and Friendly Challenges engine, not just the existing placeholder: actionable checklists (explore unfamiliar streets, visit a publicly accessible park/lookout/beach, save a new place), actual progress and completion from relevant activity, earned passport patches/stamps, with personal and invited-group challenges. Group comparisons use explicitly shared aggregate progress only, never precise routes or live location; no speed/risk incentives. Add a working custom challenge preview for Wanderer when safe.
3. Bring **walking** into the pre-launch test scope, rather than assuming it must wait until after launch: manual walking journeys first, separate route colour/activity filter, distinct distance and stats, optional reliable step counts when permitted. Investigate automatic walking and device activity permissions; do not count a walk as a drive, invent steps or compromise existing auto-drive detection. Distinguish activity from purpose. Verify on real devices as well as automated tests.
4. Replace the planned journey photos/album/recap panels with actual private media on trips, grouped travel memories, a useful date or trip timeline and an illustrated monthly/yearly recap. Preserve existing photos, saved places and earned badges. Continue meaningful premium preview: personalised planner, richer insights, shared/custom adventures, albums, recaps and offline packs. Free tracking, discovery and data access remain useful; no billing activation.
5. Community Hidden Gems: implement and test the opt-in place/photo publishing flow in a controlled test environment with consent, reporting/removal, moderation and age safeguards, no public live location, private routes or home/client/sensitive sites. Do not enable public submissions or expose real user information against a live backend until safeguards and launch approval are in place. Keep built-in places browseable and improve catalogue coverage and access details where data/licensing supports it.
6. Complete the larger widget's "Where to next?" design and reliable recording UX. Keep automatic driving free, clarify readiness and privacy pause, validate the real-device start/stop/detection checklist with short/consecutive journeys and locked screen, no prompts while moving. No regression in tracking or data recovery.

Continue secure foundations in parallel, preserve all existing data, keep the current visual language cohesive and ship working increments. Once there's a meaningful integrated test build, provide the branch APK/version, real-device test steps, screenshots and an honest implemented/preview/unbuilt checklist. No production release, merge to main, live database migration, paid service, purchases, payment activation, public publication of community content or changes to Rediscovery Isle are authorized. Do not treat untested features as verified, and do not stall the reversible development work while awaiting approvals for unrelated live operations.

### Discovery cards: authentic destination photography (23 December 2026)
Kara finds the repeated reserve illustration uninviting and wants to see real, visually compelling photos of places before deciding where to explore. Prioritise authentic place photography in Nearby cards, map place details, planner, saved places and wishlists in the next test build. Keep original illustrated artwork for passports, branding and an honest fallback where no correctly licensed matching photo exists. Never use a generic landscape or AI-generated photo as evidence of a real destination.

**Low/no-cost source strategy:**
- First use Wikimedia Commons from a verified place's Wikidata image (P18) / Commons references or curated matching sources. Openverse (https://api.openverse.org/v1/) offers a commercial-use media filter as candidate discovery, not a licence guarantee. Use only photos confirmed to depict that particular place or accurately identified view, verify title, location, source, creator and licence independently; do not match merely on a similar name or nearby coordinates. Start with a small quality-assured South Australian catalogue (beaches, falls, reserves, lookouts), then scale via stable place IDs rather than manually selecting every worldwide image.
- Prefer CC0/public domain or CC BY (commercial use permitted with attribution). CC BY-SA may be used only when its applicable reuse and adaptation requirements are fulfilled; exclude NC, ND where modifications would be necessary, unknown, restricted or incompatible licences. Record source file URL, author, original licence URL/version, credit, original and thumbnail identity, modifications and review date. Provide accessible image credits and licence links. Review platform/API usage policy before automatic loading; avoid scraping Google Images, Instagram, tourism pages or other copyrighted images. No stock service subscription or scraping restricted content.
- Two verified candidate examples from Commons: [Morialta (3rd) Falls](https://commons.wikimedia.org/wiki/File:Morialta_(3rd)_Falls_(50089520143).jpg) — John Morton, 2020, CC BY 2.0; [Lonely HDR at Henley Beach](https://commons.wikimedia.org/wiki/File:Lonely_HDR_(8274895156).jpg) — Ikhwan Zailani yuslim | honestly lazy, 2012, CC BY 2.0. Original licence https://creativecommons.org/licenses/by/2.0/. Confirm visual suitability and exact POI identity before attaching. Commons reuse guidance: https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia. The Ferguson Conservation Park Commons category illustrates why name matches are unsafe: its sole file is titled Ferguson's Gorge, not necessarily the Adelaide park. Do not use it without independent location verification.
- Use appropriately sized thumbnails (card-sized, lazily loaded, cached, offline fallback), not full-resolution images per scroll. No unnecessary precise location or account identifier transmitted to image services. Avoid overloading public endpoints; use a curated manifest or approved caching architecture and document costs/coverage. If no verified photo is available, keep visibly labelled illustration or a simple neutral placeholder, never assign another place's photo. Make varied category fallback art rather than repeating the same reserve illustration on every card.
- Later, permit users to deliberately contribute actual place photos for the public catalogue only with content rights, consent, review/reporting/moderation and private metadata safeguards. Private trip and family photos must never be promoted automatically.

Show at least a few actual licensed destination photos, with credits and reliable fallbacks, in the next integrated Android test build; do not present candidate sources or placeholders as implemented photo coverage.

## Overnight redesign — 23 December 2026: what's real
Built on the test branch (Android test build **1.0.39 or later**), checked on the CI emulator with
sample data in light and dark mode. **Nothing below is proven on a real phone yet.** Kara's
15-minute test: `docs/TEST_REDESIGN.md`. Screenshots: `docs/screenshots/redesign-*.png`.

**Implemented and working on the emulator (real functionality, real data):**
- One visual language across the app: warm map-paper headers with contour lines, Fraunces
  serif headings and numbers, original vector artwork (embroidered patches, topographic
  textures, route drawings, landscape illustrations). No licensed or stock images, and no
  fabricated photos.
- **Explore:** amber "never driven" roads are now restrained (main roads stronger than side
  streets, halo only on main roads), your own roads are wider and stronger, the clipped chip row
  is replaced by Wander · Places · Layers (whose roads, roads to explore, legend), the bottom
  card collapses to one line, and "Plan a trip" leads to the planner.
- **Journeys as a travel journal:** route drawing for every trip, date and time, duration, places
  passed, distance and new road, and a purpose tag (**Adventure / Everyday / Work**). Untagged
  trips get a dashed *suggested* tag (Adventure when lots of new road; Work is never guessed).
  Purpose filters, a purpose picker, a journal note per trip, and a "the way you went" timeline.
- **Discoveries:** Nearby (built-in places from OpenStreetMap, labelled *Test catalogue*, with
  kind filters, distance, access notes, Save for later, Directions; private land such as South
  Australian Heritage Agreements and duplicate map entries are filtered out), **Want to go** (wishlist)
  and **Been there**, illustrated cards where there's no photo (labelled *Illustration*), and
  first-run states that explain what to do.
- **Adventure Passport** (replaces Statistics; the tab is now "Passport"): level and progress to
  the next level, headline numbers, **Next adventures** (the three nearest patches with a concrete
  tip), trip mix by purpose, and all 27 achievements as embroidered patches with readable names,
  dates collected, progress rings and a detail view. **Existing achievement ids and unlock rules
  are unchanged, so everything already collected stays collected.**
- **Onboarding:** illustrated welcome; after location is allowed, an optional, clearly explained
  "Turn on automatic recording" (still free).
- **Wanderer preview** (proposed premium, see section 9): Adventure Planner, Exploration insights
  and offline discovery packs work in the test build after switching on a free preview in
  Profile › Wanderer. **There is no billing code; nothing can be charged.**

**Visual demonstration only (shown, clearly labelled, not interactive):**
- "Trip photos" panel on a journey (*Planned*), "Community Hidden Gems" (*Planned*; nothing is
  shared publicly), "Friendly challenges" (*Planned*), and the planned Wanderer features (trip
  albums and story recaps, custom and group challenges, map themes, more photo backup).

*(This list was true overnight. Most of it is now built: see "Integrated test build" below.)*
**Not built (overnight):** walking, friendly or custom challenges, community Hidden Gems, trip albums and
recaps, purpose colours on the map itself, the large widget's "Where to next?" redesign, and
in-app purchase. Purpose tags, journal notes and "want to go" are kept **on the phone only**: the
cloud backup doesn't carry them yet (needs an additive cloud schema change, decision 19).

### Real-device feedback: visible build number mismatch (23 December 2026)
On the Samsung's App info screen the displayed version still reads 1.0.0, despite newer APK release names. Confirmed cause in current repo: app.json and package.json use version 1.0.0; app.config.js increments Android versionCode and iOS buildNumber from RLT_BUILD_NUMBER but does not update the human-readable Expo version. The Android workflow labels release files 1.0.<run number>. Do not infer an old installed build merely from the visible 1.0.0. In the next test APK, ensure the visible Android version (versionName) and an in-app Profile/About build label match the advertised APK release; keep monotonically increasing versionCode, same package ID/signature and non-destructive upgrade. Include actual build/commit identifier for support. Add a CI check that the packaged APK metadata matches its release label and verify the displayed version on a real phone. Do not require uninstall or a separate build solely for this cosmetic mismatch if another test APK is already being prepared.

### Samsung review and discovery community priorities (23 December 2026, midday)
Kara sees the Driving / Passenger / Walking picker and at least one correctly credited destination photo on her Samsung. This confirms the integrated feature UI and photo rendering on a real phone, not walking distance/step recording, automatic drive detection, privacy sharing, restore or challenge completion. She is very positive about the direction.

Photo coverage remains scant, with repeated category illustrations. Two apparently overlapping entries for Fort Glanville (conservation park and heritage site) display separately. Review whether these are the same POI versus separate destinations; when actually the same, combine display/category tags and share the verified image. Expand the curated, verified SA catalogue with particularly inviting beaches, scenic drives, waterfalls, lookouts, nature walks, public sanctuaries and picnic spots, then scale worldwide through stable place identities and licensed data. Do not invent or mislocate places; verify access and photo match.

**Contribute to a place already on the map:** extend the future community photo model beyond creating new Hidden Gems; let users deliberately submit an original or appropriately licensed photo to an existing built-in or community place, optionally with a short useful caption. Preserve credits, explicit contributor consent, moderation/reporting, takedown and withdrawal. No automatic upload of private trip/family photos, no precise EXIF locations or identifiable personal information; reject inappropriate, misleading or incorrectly matched photos. Display a place gallery with several approved images, and vary the hero photo periodically (stable while viewing, no distracting animation), selecting from approved, correctly matched, good-quality pictures. Allow a primary image and appropriate attribution for each. Consider a collectible Explorer/Contributor badge for useful accepted contributions, no rewards for bulk submissions or unsafe access. Use a local/test-only flow first; no public uploading, live publishing or new storage/billing until moderation, privacy, costs and launch approval are in place. Preserve honest illustrations as fallback; no fake place photos.

Next build focus: version-label correction, better real-photo coverage and POI quality, optional automatic walking detection separately from automatic driving when reliably feasible (Kara wants both without opening the app every time). Independent opt-ins, privacy controls, no double count, no regressions. Keep manual walking working and validate actual steps/route capture on the phone. Prioritize real-device testing of automatic drives, walks, purpose colours, photo/Memory flow, challenges and widget; prepare and validate migration 1 and request explicit approval before applying to live data. Continue iPhone test path, safe commercial infrastructure/signing and meaningful premium; friends and public sharing subject to server/privacy approvals. Provide one coherent test APK rather than repeatedly installing for trivial changes. No live migration, spending, billing, publish, merge or Rediscovery changes authorized.

### A+ Adventure Planner — founder's flagship experience (23 December 2026)
Kara identifies planned adventures as a feature she is particularly excited to use; the quality bar is high. **This should be a leading reason to choose Wanderer**, not a random destination generator. An adventure is successful if the person actually feels the outing was worth doing and wants to use the planner again. The current preview (up to three suitable nearby places) is a starting point, not the finished experience.

- Offer “Plan my adventure” with a personal choice of time (including return and time at stops), mood/landscape/interests, distance or effort, vehicle/road suitability, mobility/access needs, and optional preference for unfamiliar roads. Keep choices lightweight and allow an optional surprise mode. Distinguish this from destination-free Wander: the user can follow the suggested itinerary, skip/reorder stops or simply use it for inspiration.
- Build **genuinely interesting, coherent outings** with a special destination and optional complementary stops along the way, not a drive to a random street or ordinary reserve without a reason to visit. Examples of outing styles: scenic coastal drive + beach walk + sunset lookout; hills loop + waterfall trail + picnic spot; a short hidden-local-gem outing; family day out with several genuinely distinct stops. Include optional return route by safe unfamiliar roads. Do not invent a venue, photo, scenic feature, opening time or road access.
- Each recommendation should communicate why it is worth going, a real verified photo where available, expected drive and visit time, reasonable distance, access/closure/fee or uncertainty information, and the type of experience. Prefer curated/verified places with quality and variety, not merely nearest/most names. If there is no good match, offer honest alternatives or ask whether to widen time/radius, rather than return a disappointing filler destination.
- Estimate realistically from the actual start/return choice, driving route and stops, distinguish estimated from measured distance/time/new-road coverage, and avoid private/restricted roads, unsuitable terrain and unsafe conditions. No guidance or interactions requiring phone use while driving. Use user-selected vehicle, interests and walking ability; never claim an unverified site is open/safe. Show source and last check where possible.
- A+ test: create a small reviewed set of real, appealing South Australian sample outings using the licensed discovery catalogue, including a 1–2 hour local trip and a half-day adventure. A user unfamiliar with the plan should be able to see the itinerary, authentic images, why each stop matters and the time/route; save it, adjust or skip a stop, then connect completed outings to Journeys, Discoveries and the Passport. Validate candidate routes/times and access for test itineraries; ask Kara to trial a real outing and judge whether the stops were worth the trip. Build and test actual planner improvements, not just illustrative content. Expand worldwide via dependable place and route data once quality is proven.
- Keep core free discovery and spontaneous exploration enjoyable; premium should offer differentiated planning, custom/saved itineraries, sharing with invited groups (when available), offline packs and richer adventure memory/recap tools. No live subscription activation or new service costs are authorized.

### Real Samsung automatic recording failure — priority bug (23 December 2026)
Kara reports repeated “Are you driving? Tap to record this journey” notifications, sometimes three identical alerts. She explicitly wants recording to start and stop automatically without interaction. Screenshot confirms the existing fallback on an actual Samsung; exact installed version at the time of the screenshot is not established. This is a core reliability blocker, not a notification styling request. She must not be expected to interact with her phone while driving. Don't mark automatic recording as passed.

**Code evidence:** src/services/autoTrack.ts onLeftZone() calls startAutoCheck(); when it returns false, logs blocked, calls notifyPossibleDrive(), then re-arms the geofence. Each fallback schedules a high-importance notification independently, so repeated zone exits/retries can produce duplicates. src/services/tracking.ts startAutoCheck catches the error from startUpdates() and returns false without preserving the precise error. The screenshot establishes the fallback fired, not the exact exception or permission state. Obtain Ready and Recently screenshots and real-device logs with redacted errors (no route coordinates).

**Additional real-device evidence:** Readiness shows drives AND walks on, not paused, Allow all the time, precise location, location services and notifications allowed, and watching for the next drive. Battery Unrestricted status is unknown (yellow question mark, app cannot determine). Recently shows seven blocked background recording starts over roughly 95 minutes, including four within seven minutes, each with an “Are you driving?” notification; no successful automatic trip is shown in that interval. This corroborates the repeated alerts and disconfirms the unconditional “Ready: your next drive will be recorded” copy. Kara has been asked to check Samsung App info › Battery › Unrestricted; do not assume this alone resolves the bug. Readiness must distinguish permissions configured from confirmed reliable background starts, surface recent failure and recovery status, and never guarantee the next drive after a known failure. No exact OS exception is captured yet.

**Priority fix:**
- Investigate the actual Android background failure, not merely hide the alert: permission and foreground-location service declarations, geofence/activity recognition transition timing, whether asynchronous Expo/JS startup loses the system's permitted background-start window, service lifecycle and Samsung battery settings. Official Android guidance: https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start and https://developer.android.com/develop/background-work/services/fgs/service-types. Investigate an Android-native geofence/activity transition receiver or other supported architecture if Expo's JS lifecycle is insufficient; use platform-approved APIs, proper background-location permission and clear opt-in. Don't assume a release to the store or subscription fixes OS restrictions. Record exact error category safely (e.g. service start not allowed, permission denied) so Readiness and Recently don't mislead.
- Fix repeated notifications/rearms immediately: idempotent single recording/check state, dedupe and cooldown across overlapping events, cancel stale fallback notices when recording starts or ends, respect pause and drive/walk opt-ins. A single quiet actionable alert only if recording genuinely cannot start and user needs to act while stopped; never pop up repeated high-priority start prompts. Preserve legally required ongoing foreground recording notification/status, privacy pause and opt-out; do not hide active tracking or disable required notifications.
- Real-device acceptance: after opt-in and readiness, lock phone and take consecutive drive trips without opening/tapping the app; confirm both start, stop, save separately, no missing start beyond clear measured tolerance, no duplicates or repeated prompts. Separately test automatic walks, walk-to-drive transition, pause, screen locked, app background/killed where supported, offline and battery behavior. Mark unsupported cases honestly. Until proven, manual recording while parked is the fallback. Prioritize this before launch and before adding more side features. No live backend changes, spending, or publication authorized.

### Founder real-phone review — 23 December 2026 (afternoon): prioritise real photos, worthwhile hills outings and a place-led community

**This supersedes the earlier emphasis on a large collection of badges and the prohibition on a general feed only to the extent described here.** The owner wants less gamified clutter and more real inspiration that serves everyday users as well as adventurers. Keep earned progress and the accepted private-data rules. Focus the next test build on the actual experience, not additional illustrations or documentation alone.

1. **Automatic recording still failing on Samsung.** The latest phone screenshot shows the new fallback copy “Recording didn't start by itself”, so the notification improvement is visible, but the actual start still failed. Installed build number not confirmed; the notification is consistent with 1.0.51. Do not mark the issue fixed. Investigate the quiet watcher lifecycle and whether it was running when the trip began; record redacted native exception/category, watcher state, last transition and lifecycle/power conditions. Check setup after update and reboot, without requiring the owner to repeatedly open the app before each journey. If necessary pursue a supported native activity-transition/geofence receiver path rather than repeatedly changing fallback wording. Confirm two consecutive background/locked-screen drives start and stop, a walk, walk-to-drive, one recording per journey, offline save, power impact, no duplicate prompts, privacy pause. Keep required quiet active/watching notification, no taps while driving, opt-in/opt-out, and honest readiness. No claims of Samsung success until real-device evidence.

2. **Hills & scenic drives** must be explicit options in Adventure Planner (“Hills & mountains” and “Scenic drives”, as useful independently of coast, lookouts, falls and bush walks), and supported in custom adventures/catalogue filters. This is a real terrain/experience choice, not a relabelled lookout. The planner screenshot returned Grange Hall, 1898 classified as a lookout, an ambiguous “Cascades”, Sugarloaf Hill and “First Falls”, with generic illustrations and generic descriptions. Audit the exact source tags/IDs, disambiguate by reserve/region, correct classifications and deduplicate. Do not assume a map tag proves enjoyable, legal or accessible, or that a wheelchair tag means the entire approach is accessible. Avoid filler/proximity-only planning. Build a quality-ranked local seed set with actual why-go descriptions, scenic loops, public parking/access, realistic route and return times, walk difficulty, current closure/seasonal checks, and distinct worthwhile stops. A hills half-day should be a compelling outing with a real scenic road, waterfall/walk and picnic/lookout, not a list of map objects. Show route preview, clear estimates, choice to skip/reorder, and honest alternatives when quality is insufficient. Keep spontaneous Wander separate.

3. **Real destination photography is a launch-quality requirement, not just a Photos button.** Owner's planner output shows generic artwork on every visible stop despite photo support. Prioritise photo-covered, verified anchor destinations and attractive cards immediately in the planner, Nearby, place details, map pins and saved lists. Build a curated SA image manifest first (target 25–50 useful local places across hills/coast/falls/scenic stops as coverage permits; count verified photos versus illustrations; start with all hero destinations in a small set of genuinely worthwhile sample outings). Match by exact stable POI and context, not bare name; verify author, commercial reuse, credits and licence, source and modification records. Extend beyond only P18-linked items via reviewed Commons categories, exact captions and coordinates plus curated matching records; bundle/cache appropriately licensed small thumbnails to make first-run test reliable despite API rate limits, with actual photo-load/failure instrumentation. Use honest labelled fallback on uncovered minor stops; never fake, scrape or misattribute a location. In a premium outing, prefer a real-photo anchor and show a photo gallery directly on cards. Include reviewable source/credit links. Candidate leads to review: Commons [Morialta First Falls view](https://commons.wikimedia.org/wiki/File:Looking_over_the_first_falls_at_Morialta_falls_in_Adelaide.jpg) CC BY-SA 4.0 (do not confuse with Waterfall Gully First Falls); [Mount Lofty Botanic Garden autumn lake](https://commons.wikimedia.org/wiki/File:Stunning_Autumn_Colours_in_the_Adelaide_Hills.jpg), Chris Abbott, CC BY-SA 4.0 (note season); [Mount Lofty summit Flinders Column](https://commons.wikimedia.org/wiki/File:ADH_Mount_Lofty_flinders_column.jpg), CC BY-SA 3.0; [Waterfall Gully Second Falls](https://commons.wikimedia.org/wiki/File:Second_Falls_at_waterfall_gully_Adelaide.JPG), Peripitus, CC BY-SA 3.0 (not First Falls). Review each author's exact credit, use licence properly, verify visual suitability and actual POI before import. Official access context for local samples: https://www.parks.sa.gov.au/parks/waterfall-gully and https://www.parks.sa.gov.au/parks/mount-lofty-summit (check current closures). Commons reuse: https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia. Google Photos is user-selected personal media, not a free public image catalogue: https://developers.google.com/photos/overview/about. Google Maps Place Photos is a potential separately licensed API, with attribution, restrictions on storing/redistributing content and possible costs; investigate compatibility with OSM/OpenFreeMap and a cost model before proposing it (https://developers.google.com/maps/documentation/places/web-service/place-photos and https://developers.google.com/maps/documentation/places/web-service/policies). No Google image scraping, no billing/API key/service signup without approval.

4. **Community Discovery Feed**: an experience for finding real places through beautiful photos posted by other explorers, not a general-purpose Instagram clone. Suggested Discoveries subtab “Community” or “Inspiration”, photo-first scroll nearby/region/category and optionally recent, with caption, tagged public destination and locality, appropriate credit, distance from viewer (computed privately), save to Want to go, view place gallery, show pin on map, and optionally add to a planned outing. People can contribute photos to a known place or propose a new public hidden gem, with deliberate consent; rotate approved photos, not random unrelated shots. Design a useful example experience now, distinguishing sample licensed/editorial imagery from actual community submissions. Public browsing and basic saves free. No public route timelines, live location, exact home/private locations, client info, auto sharing, private photo uploads, contact details, DMs, or follower/engagement pressure. Strip EXIF, rights/consent, moderation, reporting and removal, age safeguards, access verification and storage cost controls. Implement locally/staging, with consent/report/withdraw flows, and leave real public publication disabled until backend/security/moderation approval. Do not imply demo posts are actual community content.

5. **Simplify Passport/achievements.** Make progress secondary to the useful living map, Journeys, photos, discoveries and planning. Keep a small set of optional meaningful milestones (first outing/new place, personal exploration progress, completed challenge) and optional friendly adventures; don't require someone to collect dozens of badges just to use an everyday tracker. Existing earned achievements remain retrievable without overwhelming navigation; no loss of data. Reserve richer illustrated stamps for optional memories/challenges rather than plastering badges over every activity. “Wanderer” is the proposed premium membership identity, distinct from achievement rank (do not imply free users are lesser explorers); keep core tracking/map, community browsing/saving and basic discovery useful free. Premium should deliver excellent personalised planners, custom/shared adventures, richer insights/recaps and relevant offline tools, not a badge-based paywall. No billing activation.

Next acceptance: one integrated Android test APK over the existing app, actual photos on each hero stop in reviewed example outings (not separate gallery buttons with no photos), hills mode, a clear place-led demo feed with map/save interaction and no public publishing, streamlined Passport, and real-phone recording bug diagnostics and test instructions. Preserve journeys, purpose/walk records, photos and backups. Provide screenshots of actual running screens, coverage counts, accurate changelog and device-test status. No main merge, paid service, production migration, live publication, store submission or Rediscovery change authorised.

### Founder direction — 24 December 2026: shared scenic routes and adventures
The founder wants the community discovery experience to go beyond place photos. Someone who actually found a beautiful loop or scenic road should be able to deliberately share an **adventure route** other explorers can discover, save and follow. This is a potentially distinctive headline capability alongside Wander and the personalised planner. The existing 1.0.57 Discoveries → Inspiration is a sample feed of real places, not live community photos or shared routes. Build the next tangible preview.

- In Discoveries → Inspiration, let people browse Places and **Shared Adventures** (or an unobtrusive filter in one photo-first feed). Cards should show an inviting real photo, title, area/distance to a public start, route map thumbnail with loop/direction, drive or walk, estimated duration/distance, highlights/stops, road/vehicle or walking difficulty and a useful caption, optional contributor credit. Filter by local area, coast/hills/country, trip length and activity. Save to Want to go/Adventure collection; open detailed map and photo/stop galleries; add to a plan. No followers, live location or generic social posting.
- From a finished Journey, add an intentional **Create shareable adventure** action (also allow a manually authored route or existing planned outing). Create a separate *route template*, not publication of the original recorded journey, timestamps, speed, identity, full GPS history or private notes. Default to draft/private. Require explicit public-safe start/finish and review of the full route, with easy trim/redact and replacement of home/work/customer/private endpoints or sensitive stops; exclude work journeys from public route creation by default. Only known publicly accessible roads/trails and safe stops. Strip EXIF from photos and time/identity metadata from route; never publish automatic recording/household routes. Show exactly what others would see before opting in. Do not rely on an arbitrary fixed radius around the origin as the only protection. User can edit/delete/withdraw. No public route publication until consent, rights, access, moderation/reporting, age, secure backend/storage and owner approval. This expressly allows only deliberate public-safe curated route templates, superseding blanket 'no public route histories' only for these separately authored/reviewed objects; raw personal/family route history stays private.
- Detail screen: **Take me on this adventure**. Let the explorer preview the published route as a reference line and select optional stops, then start from a public meeting point and follow the route in their preferred navigation app. First implement a real working Google Maps directions handoff with ordered public waypoints including any critical scenic legs and return for loops; no need for paid API merely to construct Maps URLs (https://developers.google.com/maps/documentation/urls/get-started). Be honest: Google Maps can choose different paths between waypoints; mobile web supports only three waypoints, elsewhere up to nine. For longer routes split into manageable ordered legs, show progress and offer next leg only when stopped; never quietly drop waypoints or promise exact trace playback via a simple URL. Preserve the reference route in-app; exact route-following/navigation needs proper supported routing and future review, not a fake GPS feature. Test Android/iOS handoff, return to app and optional private recording without duplicating journeys; no prompts/taps while driving. Recheck road access, surface/seasonal closures, never route through trespass or unsafe roads, and route safety/access is not guaranteed by a community post.
- MVP test: a few genuinely worthwhile, curated public SA sample routes (a hills scenic loop, coast trip and nature/waterfalls loop), visibly marked editorial/demo, with verified stop photos, public start, mapped route, expected time including stops, and source/access cautions. Implement preview, save, map, actual navigation handoff and private draft-create/trim test using throwaway sample journey; no unapproved public posts, upload, paid API, deployment, migration or copying personal history. This is **not** a reason to delay real recording fixes, catalogue photos or other agreed work. Build and demonstrate actual app flow rather than adding a placeholder. Preserve existing private data. Core browsing, route preview and basic saving should feel useful; consider premium custom planning/route editing/offline packs as genuinely useful value, not artificial limits or badge-based pressure.

### Founder direction — 24 December 2026: statewide discovery depth and themed outings
The owner does not want a basic list of predictable tourist destinations: the app needs enough genuine discovery value throughout South Australia to be worth opening repeatedly. Keep the living journey map as the core; build a strong local **Choose your kind of day** experience. Expand worldwide via the same data model. Real photos, community hidden gems and shared adventure routes should form one experience.

- Seed a meaningful catalogue beyond familiar metro beaches and parks: cover Adelaide Hills, Fleurieu, Barossa and Clare, Yorke and Eyre Peninsulas, Riverland, Limestone Coast, Murraylands, Flinders and other regions. Prioritise genuinely interesting publicly accessible places: lesser-known trails, beaches, lookouts, scenic roads, picnic spots, small towns, heritage/quirky attractions. Build a region/category and photo-coverage report; start with strong reviewed pilot regions, aim for substantial growing coverage (hundreds of correctly sourced candidate POIs across SA; reviewed subset as planner anchor stops; don't claim every candidate is verified). Include search/region and distance filters, honest low-coverage states, and suggest a gem. Never invent places, access or photos.
- Add interest-led place categories in Discoveries and Adventure Planner: **Op shops/thrift & vintage, cafés & food, markets, farms & farm gates, local produce**, alongside nature/coast/hills/history. Combine filters (thrift day with café stop; hills drive with market, waterfall and picnic; discover great vegan cafés across a region). Plan coherent trips in realistic order considering opening hours/date, drive and stop time, access and route. Different styles should produce genuinely different adventures, not the same random places. Include mainstream cafés and optional vegan/vegetarian/gluten-free/organic choices; distinguish fully vegan vs options, gluten-free menu vs dedicated handling, certified organic vs business-stated. Use date/source/menu or contact link for claims; don't infer allergy safety, cross-contact absence, spray-free status or farm visitor access. Only recommend publicly visitable farm gates, markets/tours; dietary preferences optional and private.
- Expand appropriately attributed OSM tags (shop=charity, shop=second_hand, second_hand=*, amenity=cafe/restaurant/marketplace, dietary and organic tags) as candidate data, not verified reviews, supplemented by official business/charity/market sites, SA Parks and councils. https://wiki.openstreetmap.org/wiki/Tag:shop%3Dcharity and https://wiki.openstreetmap.org/wiki/Tag:shop%3Dsecond_hand. Investigate Australian Tourism Data Warehouse for scalable licensed listings and photos (https://www.atdw.com.au/distributors; https://support.atdw.com.au/en/articles/64809-developer-api-integration-guide); compare coverage, distribution terms, imagery rights, refresh requirements, costs and privacy, no signup/spend. Free operator listings do not imply free distribution. Respect database/image licences, source credit, freshness, current opening/access and event timing; no scraping restricted sources or copying copyrighted text/imagery. Stable IDs and clean deduplication.
- Next review: at least one working Thrifting day and Foodie/farm gate/market day planner path with actual mapped public stops, verified opening/dietary/access context, licensed photos where available, route preview, save and directions. Populate useful categories even without photos; prioritize real-photo hero cards. Quality over empty quantity. Don't delay automatic recording repair.
- Community clarification: interleave photo-led place posts and public-safe shared route/map/adventure cards in one **Instagram-inspired explorer feed**, with opt-in contributor credit/avatar, captions, tags, place/map/route details and save. Explore optional lightweight explorer profiles/appreciation/follow concept so users can find other explorers whose public adventures they enjoy. This refines the earlier no-followers suggestion; public social features not authorised to go live. No private history, home locations, live location, compulsive engagement features, DMs or stranger contact at launch. Local labelled sample feed, not fake member posts. Real profiles/connections and publishing gated by owner approval, consent, moderation/reporting/block, withdrawal, age, privacy, rights and secure backend.
- Additional photo leads for SA gaps (verify exact POI, suitability, author and licence before import): https://commons.wikimedia.org/wiki/File:Port_Willunga_Old_Jetty_Sunset.jpg (Nolham, CC BY-SA 4.0, old jetty pylons); https://commons.wikimedia.org/wiki/File:Second_Valley_Beach_(50074386452).jpg (Luke Anderson, CC BY 2.0); https://commons.wikimedia.org/wiki/File:Landscape_-_belair_national_park.jpg (Peripitus, CC BY 3.0, landscape near first waterfall, not waterfall itself). Check official access and closure/seasonal context.

Use reusable catalogue with clear curated vs candidate vs community provenance. No live backend changes, expenditure, publication, billing, main merge, store submission or Rediscovery work authorized.

### Founder direction — 24 December 2026: worldwide rollout with a trustworthy recommendation quality gate
The founder explicitly wants the app to work in every country (e.g. a Bali trip as readily as South Australia), without bad recommendations such as Grange Hall, 1898 being presented as a lookout. **Worldwide tracking and worldwide place discovery architecture are distinct from claiming a fully reviewed worldwide adventure catalogue.** This quality gate governs all new place/route/planner work above.

- Keep drives/walks/lifetime map, search, local units, language/names/region/time zone, offline recording and country-independent data structures worldwide from day one; verify actual coverage using test coordinates in multiple countries (including Indonesia/Bali, Australia outside SA and another continent). Never assume Australian roads, road laws, public access, place name format or seasons elsewhere. Clear region control and map search; no need for separate app or country-specific code.
- Build a **global place ingestion and validation pipeline** instead of manually inventing worldwide entries or accepting every POI tag. Ingest OSM/Wikidata and investigate Overture Maps Places (https://docs.overturemaps.org/guides/places/; https://docs.overturemaps.org/schema/reference/places/place/) and compatible licensed local/official sources. Overture provides stable source IDs, categories, geometry and confidence/operating status; existence confidence is NOT proof of correct category, safety, access, opening hours or quality. Preserve provenance, stable place IDs, coordinates + locality/country, categories, status, source and last checked for each field, image identity and licence, conflict flags and source-specific licence boundaries. Review OSM ODbL and attribution (https://osmfoundation.org/wiki/Licence/Attribution_Guidelines) and Overture source-specific licensing (https://docs.overturemaps.org/attribution/) before combining/publishing databases. Use regional extracts/index or approved hosted data architecture, not a global high-frequency public Overpass scraping workload. No spending or new paid provider without approval.
- Tier candidate quality rather than call every result vetted: (1) mapped/unreviewed discovery pin, explicit source and uncertainty; (2) verified identity/category and worthwhile public place anchored in authoritative official or independent corroboration, with location/image match; (3) reviewed adventure recommendation with suitable access, current/dated hours or closure information, real route estimates, photos and meaningful experience, checked against a route/visit plan; (4) community reported/confirmed info, visibly separate from official/verified metadata, moderated and reportable. Recheck stale dates and changed sources/closures. A raw single map tag, AI description, name heuristic or provider existence score may suggest a candidate, never alone approve a feature as a premium adventure destination. Filter permanently closed, unnamed/ambiguous/misclassified, inaccessible/private, dangerous or sensitive sites; de-duplicate name/geo but don't conflate distinct places. Verify exact photo and locality, and do not substitute a generic landscape as the real site. For businesses, confirm actual current hours/menu and do not guarantee dietary safety; nature: check official access/parking/weather/fire closures and legal restrictions. A user should know why a recommendation is worth the trip.
- Regression tests must explicitly cover Grange Hall, 1898 and other building/plaques mislabeled viewpoints; same-named First Falls in different reserves; duplicate/conflicting POIs; café diet tag ambiguity and closed business; missing photo/unknown access; seasonal closure; private/unsafe road; stale community route. Build review queue and correction/report flow. When evidence conflicts, quarantine and show fewer trustworthy recommendations or ask to widen area/time; **never pad out an itinerary or invent confidence**.
- Expand region by region in the same global system: first demonstrate a genuinely rich SA catalogue and quality-assured hills/coast/foodie/thrifting examples; then pilot one additional Australian state and **Bali, Indonesia** with independently sourced local landmarks, public access/entrance, correct locality, legal road mode, safe route and properly licensed photos. Use local official sources and local language names, avoid unverified sensitive cultural places, seasonal/access assumptions, and verify time/distance with routing rather than straight-line multiplier before promoting as reliable. Global travellers can privately record from the beginning; where planner coverage is still thin, clearly label available coverage and allow community submissions without fake recommendations. No need to manually verify every POI worldwide: automate candidate discovery and conflict screening, then apply a conservative evidence/review threshold to destinations shown as curated recommendations. Collect opt-in post-outing feedback such as 'worth the drive?', inaccurate place/type, photo mismatch, closed/access issue; report corrections, not ratings by speed or distance.
- Acceptance for each pilot: show coverage by region/category (mapped candidates vs verified recommended places vs reviewed photos); demonstrate multiple actual, worthwhile half-day/short-day itinerary results with accurate photos and stop types, credible time/return route, closure/parking/access plus clearly marked uncertainty. Audit a representative sample and manually check each hero stop in the featured routes against independent source evidence; publish a short honest test results table (wrong place/category/photo, unsafe access, fake/closed entry, route timing, source freshness). Zero known hard failures in promoted test itineraries before telling the founder they are ready to test. Verify app installs and geographical search/recording/route handoff on devices and label what is still unverified. Set up maintainable data refresh plan and owner-visible coverage, not an arbitrary worldwide completeness claim. Do not delay the core recording fix.

No paid data source, live database migration, public publishing, spending, store submission, billing activation, merge to main or changes to Rediscovery Isle authorised.

## Test builds 1.0.65–1.0.72 — freeze fixed, catalogue, community posts, no age gate (24 December 2026)

What changed, in plain terms. Marks: ✅ tested, ☑️ built but not yet proven on a phone, 🟡 partial, 📋 planned.

- ✅ **Samsung freeze at start-up (P0):** the real cause and fix are in the "Developer response" under the freeze section near the top. Kara confirmed on 1.0.67 that taps work and her purple roads are back.
- ☑️ **Wander colours:** amber new roads no longer run over or blend into purple explored roads (1.0.68). Not yet re-checked by Kara.
- ☑️ **Posts can tag any named public place (1.0.69):** besides checked places, the post screen searches the map (Photon, then Nominatim). It accepts only public kinds: beaches, parks, reserves, lookouts, cafés, op shops, markets, jetties, and towns or suburbs (as "town or area"). It refuses addresses and homes. Map-only places show as "Mapped" and the moderator is told they aren't independently checked. Built for Kara's "Semaphore, Semaphore Beach, Shelly's" feedback. **Not yet proven on the phone**; the 1.0.71+ emulator walkthrough searches Semaphore (screenshot 51-post-mapped).
- ✅ **No age question:** "I'm 18 or over" is removed from posts, Hidden Gems and place photos, at Kara's request. The prepared (unapplied) migrations keep `adult_confirmed` as an optional column that defaults to false, and accept the new town/area kind. All RLS tests pass, including a no-age post and gem. Moderation, report, block, save and withdraw are unchanged. Store listings will need an age rating that reflects user content (see LAUNCH_CHECKLIST).
- ✅ **Open-data catalogue (CI build 6, 24 December):** **1,196 places in 14 regions**, exact counts in `docs/catalogue/COVERAGE.md`.
  - By status: 259 corroborated (an independent Wikidata record), 937 mapped candidates (OpenStreetMap only), 0 hand-reviewed. 86 have an openly licensed photo (credited), and 159 official websites were checked as reachable.
  - By kind: cafés 288, lookouts 247, reserves 183, beaches 172, op shops 164, waterfalls 73, markets 26, farm gates 20, heritage 17, gardens 6.
  - Chains and franchises are excluded. A maintained `tools/catalogue/exclusions.json` (each entry with a reason) removes saleyards, single shops tagged as markets, unnamed or generic entries, rural/hardware chains, and bare "Jetty" names. The same name mapped twice nearby is kept once.
  - Pilots outside South Australia, including Bali, are labelled as pilots.
  - Metro Adelaide beaches were missing until build 5, because seaside suburbs and jetties weren't counted as beaches. Build 6 includes Semaphore Jetty, Semaphore Park Beach, Henley Beach, Grange, Glenelg, Brighton, Largs Bay, Tennyson, West Lakes Shore, West Beach and St Kilda.
  - The widget and suggestions use only corroborated or reviewed entries; candidates appear in the catalogue screen, labelled.
- ☑️ **Community feed (test mode):** Feed is its own tab. Photo, map and route posts go through moderation, with save, report, block and withdraw. It runs against the local test backend only: **nothing is public** until the migrations, a private photo bucket and moderators are approved.
- ✅ **Widget "Grange Hall, 1898":** the cached places are revalidated, so it's gone (emulator checked). The fallback reads "Find a new road · Wander shows new roads".
- ✅ **Checks:** 249 automated tests, all RLS suites and tsc pass. 1.0.70's full emulator walkthrough passed; its zoomed-out and feed steps were blocked by a test-script problem, fixed in 1.0.71.
- 📋 **Still to prove on the phone:** recording on the Samsung (unchanged since 1.0.57), Wander colours, Semaphore tagging, and the new beaches in Discoveries nearby.

## Test build 1.0.61 — shared adventures, themed days, quality labels (24 December 2026)
One Android test APK over the existing app (install over the top, no uninstall). Test script: `docs/TEST_1060.md` (use 1.0.61 or later). Nothing published, no server change, no billing, no new paid service. Builds on 1.0.57; the founder's three 24 December sections are what it answers.

**1. Automatic recording — still not proven on the Samsung.**
| Change | Status |
|---|---|
| Emulator, 1.0.59: two background drives, then a drive after a phone restart (app never opened) | ✅ on the emulator: each recorded and saved once (same as 1.0.57). Drive straight after a force-kill: not recorded (Android's 32-minute restart back-off, unchanged) |
| False alarm after a restart: the 1.0.59 emulator showed "Recording didn't start by itself" right after the restart, although the drive then recorded. Cause: the stopping-place zone fired before Android let that job use location. Now, when the watcher is running, this is logged quietly ("zone-deferred") and the watcher starts the drive; a real failure still alerts. The alert is also cleared once recording starts | ☑️ Built and unit-tested (the test fails without the fix). Emulator check (1.0.61): ✅ no false alarm after the restart, and drive 4 recorded by itself. Drives 1 and 2 (app in the background) also recorded. Drive 3, straight after the app was force-killed, still did not record: Android holds the service back for about half an hour after a kill. The alert for that drive was correct, because it really was missed. 1.0.62 repeated the same result (drives 1, 2 and 4 recorded, drive 3 after the kill missed, no false alarm after the restart). Still not proven on the Samsung |
| Samsung two-drive test | ⏳ Kara (TEST_1060 section 0) |

**2. Shared scenic routes and adventures** — ☑️ built, unit-tested, emulator screenshots; nothing published.
- Discoveries › Inspiration shows places and shared adventures in one photo-first feed, with chips Everything / Places / Shared adventures. Cards: photo, title, area, loop or one-way, distance, time with stops, number of stops, route shape.
- **Four editorial sample routes** (labelled SAMPLE ADVENTURE, "Editorial sample"): a hills summit loop (Brownhill Creek → Greenhill and Summit roads → Mount Lofty Summit → optional Botanic Garden → back down Norton Summit Road), the coast from Henley to Maslin, two gorges and their waterfalls (Morialta, Waterfall Gully), and new: Maslin → Port Willunga → Second Valley. Each stop has a reviewed real photo; each route shows the date a person checked it, and warns when that is over a year old.
- Route page: hero photo, route shape ("the shape, not the exact roads"), honest time and distance estimates, start, stops with photos, optional stops with Include switches, road and cautions. **Take me on this adventure** opens Google Maps with ordered waypoints; long routes are split into Parts (never dropping a stop), with progress; the app says Google picks its own roads. Optional private recording, never a second journey.
- **Create shareable adventure** from a finished, non-work journey: trims both ends (500 m default, adjustable), offers nearby public places to replace the start and finish, title, summary and theme, two safety checks, and **What others would see** before saving. Saved as a **private draft on the phone only**; the journey itself is unchanged. Publishing routes stays off until backend, moderation and Kara's approval.
- 📋 Not yet: sharing drafts with family or the public, community route reports, explorer profiles (concept only).

**3. Themed days: op shops & vintage, markets, farm gates and cafés** — ☑️ built and unit-tested; the emulator walkthrough step was fixed in 1.0.61 (1.0.59's taps missed). In 1.0.61 the link opened the Wanderer test-preview screen first, so the step didn't run. The script now taps "Preview it free". In 1.0.62: ✅ the emulator planned a Saturday op-shop day from real OpenStreetMap places (Red Cross Shop, Junktion, Worn again), with each stop labelled "Mapped · not reviewed" and an outing page with Save & start. Markets, farm gates, cafés and the diet filters are unit-tested only: ☑️ check by hand (TEST_1060 section 3).
- New place kinds from OpenStreetMap (named only): op shops and vintage (`shop=charity`, `second_hand`, `antiques`), cafés, markets (`amenity=marketplace`), farm gates (`shop=farm`). Left out: closed (`opening_hours=closed/off`), ended (`end_date` in the past), vacant, disused or former businesses, private or wholesale-only farms.
- Adventure Planner interests **Op shops & vintage** and **Markets, farm gates & cafés**; a **Which day?** choice leaves out places the map says are closed that day. The opening-hours reader is deliberately cautious: plain weekly hours only; anything else (public holidays, "first Sunday", months, sunrise) counts as unknown, never open, and the stop says "check before you go".
- Op-shop days string several shops together with a café; "Anything good" never sends people to businesses, and the Explore map isn't filled with café pins (businesses have their own Nearby filters).
- Optional café diet (vegan, vegetarian, gluten-free), kept on the phone. Wording follows the map exactly: "Mapped as fully vegan" vs "Vegan options on the map"; gluten-free always warns about cross-contact and coeliac disease; organic says "certification not checked". Allergy safety is never inferred.
- 🟡 Coverage depends on OpenStreetMap, which is patchy for small businesses and hours. ATDW (the Australian Tourism Data Warehouse) not yet investigated. No statewide coverage table yet.

**4. Quality gate** — ☑️ built and unit-tested.
- Every place card and outing stop shows its tier: **Reviewed** (a person checked the place and photo), **Mapped · on Wikidata** (an independent record, not reviewed), **Mapped · not reviewed**, or **Member suggestion** (test). A name or a single tag never makes a place "Reviewed".
- Regression suite for the handover's cases: Grange Hall 1898 not a lookout; the two First Falls keep their own photos (and one in Bali gets none); duplicates merged; café diet ambiguity; closed and vanished businesses; no photo and unknown access never pad an itinerary; seasonal closure; private access; stale shared route; places outside SA (Bali, Tasmania) read the same way.
- 📋 Not yet: a review queue and report flow for map places (Hidden Gems have one), a global ingestion pipeline (Overture, Wikidata at scale), coverage tables for SA, another state and Bali.

**5. Real photos** — 16 of 36 listed SA places now have a reviewed photo. New (Kara's leads), reviewed by eye on Commons thumbnails: **Port Willunga** old jetty pylons at sunset (Nolham, CC BY-SA 4.0), **Second Valley** cove and jetty (Luke Anderson, CC BY 2.0), **Belair National Park** lawns and pines (Yu Chu Chin, CC BY-SA 4.0). Rejected: plain sand-and-sea shots, close-up rocks, a plaque. They also appear as Inspiration sample posts.

Automated checks: 230 tests, TypeScript clean. iPhone build: ✅ built successfully (run 49, 24 Dec), after four tries cancelled because GitHub's Mac runner never started.

## Test build 1.0.57 — answers the founder's afternoon review (23 December 2026, night)
One integrated Android test APK over the existing app (install over the top, no uninstall). Test script: `docs/TEST_1054.md` (use 1.0.57 or later). Nothing published, no server change, no billing.

**Important correction about 1.0.51 and 1.0.54:** the Android fix in those builds **never reached the app**. Expo links a *prebuilt* copy of expo-location, so the source patch was ignored at build time (found in the CI build log and confirmed by the 1.0.54 emulator log, which still shows expo-location's original refusal message after a restart). That is why Kara's Samsung still failed on 1.0.51. From 1.0.56, expo-location is compiled from source with the patch, and CI fails any build in which the patched code is missing.

**1. Automatic recording on Samsung — still not proven. Do not mark fixed until Kara's two-drive test passes.**

What was found (in expo-location's native code, not guessed): when Android wakes the app *without opening it* — after a phone restart, after an app update, or when the stopping-place zone fires while the app has been closed (Samsung closes background apps) — Android restores the location task but expo-location skipped its foreground service because no screen was open. Those are exactly the moments Android *allows* a background start (geofence events, BOOT_COMPLETED and MY_PACKAGE_REPLACED are exemptions). Then the JavaScript job that tries to start recording runs later, outside the allowance, and is refused: "Recording didn't start by itself". 1.0.51's watcher only helped while the original app process stayed alive.

| Change | Status |
|---|---|
| expo-location patch: a restored location task tries to start its service at those moments (refusal caught elsewhere); a zone **exit** starts the service immediately, natively, inside Android's allowance, before the JavaScript job runs | ☑️ Built (Android, `patches/expo-location+58.0.24.patch`). ⏳ Samsung |
| Watcher restarted whenever the app comes to the front; "watcher lost" logged when the app had been closed | ☑️ Built and unit-tested |
| Diagnostics: each failed start records Android's reason, what noticed the move (zone or watcher), app state, and whether the watcher had started in that run. **Share diagnostics** button sends this (times and events only, no places or locations) | ☑️ Built |
| Emulator: two drives in a row with the app in the background (Android 14, CI, 1.0.56) | ✅ on the emulator: the notification went "Ready for your next drive" → "Checking for a drive…" → "Recording your drive (automatic)" → back to "Ready", for both drives, with no prompts; the first drive was saved ("Norwood to Kensington Park", 1.1 mi). Earlier runs: 1.0.53 invalid (switch never turned on), 1.0.54 patch absent (prebuilt module). **Not yet proven on the Samsung** |
| Emulator: phone restart, app not opened | ✅ on the emulator (1.0.57): after the restart the watcher started by itself, and the next drive went "Checking…" → "Recording your drive (automatic)" → "Ready for your next drive" and was saved once ("Rosslyn Park to Skye"). 1.0.56 had dropped this drive (settings not loaded in a background-only process; fixed in 1.0.57). **Not yet proven on the Samsung** |
| Emulator: one entry per journey, no stuck "Recording now" (1.0.57) | ✅ on the emulator: drives 1, 2 and 4 each saved exactly once; no prompts; nothing left "Recording now" |
| Emulator: app force-killed (1.0.56) | 🟡 Android itself scheduled the service restart 32 minutes later (its back-off for a crashed service), so the drive straight after the kill wasn't recorded. The app can't override this; opening the app restarts watching at once, and the Readiness screen says "the phone closed the app". A normal Samsung memory clean-up is not the same as this test's forced kill; Kara's test (TEST_1054, section C) checks the real case |
| Battery, offline save, walk-to-drive, privacy pause, no duplicate prompts | 📋 In `docs/TEST_1054.md` section 0, needs the Samsung |
| Native activity-recognition receiver | 📋 Next option if 1.0.54 still fails on the Samsung |

**2. Hills & mountains and Scenic drives** — ☑️ built, unit-tested; 📋 Kara to judge quality.
- Planner interests now start with **Hills & mountains** (places with evidence of hills: mapped elevation ≥ 250 m, waterfalls, mount/range/gorge names, hills scenic drives) and **Scenic drives**.
- Five reviewed scenic drives (test list, SA): Gorge Road (Torrens Gorge), Greenhill Road, Summit Road, Norton Summit Road, the coast road Glenelg–Seacliff. Time includes driving the road itself; Google Maps directions follow it in the right direction; "check the route" caution.
- A scenic road is the way there (a stop), not the destination, unless Scenic drives is the only interest; stops just past the destination are allowed (a loop).
- **Route preview** on each plan (shape, not exact roads; scenic road in green). Skip, reorder and add stops re-estimate times.
- Nearby gets Hills & mountains and Scenic drives filters; custom adventures don't offer scenic visits (a road visit can't be detected yet).
- Classification fixes: buildings and dated plaques tagged as viewpoints (e.g. "Grange Hall, 1898") are no longer lookouts; generic names ("Cascades", "First Falls") show the nearest park ("near Morialta Conservation Park"), so same-named places are never confused or given each other's photos.
- Example hills outing (emulator data): Second Falls, Waterfall Gully → Mount Lofty Summit → Summit Road.
- Still to do: a larger quality-ranked seed set with parking/access, walk difficulty and closure checks per place (only facts from the map or official pages; nothing invented).

**3. Real destination photos** — ☑️ built; photos reviewed by eye on Commons thumbnails.
- 13 reviewed photos bundled with the app (shown offline, first time), with author, licence and link from Wikimedia Commons' own record: Morialta First Falls (Chris Abbott, CC BY-SA 4.0, from Eagles Nest; Kara's top-of-falls lead also reviewed), Morialta Conservation Park (Greenscope, CC BY-SA 4.0), Mount Lofty Botanic Garden (Chris Abbott, CC BY-SA 4.0, labelled autumn), Mount Lofty Summit (Flinders Column, CC BY-SA 3.0), Waterfall Gully Second Falls (Peripitus, CC BY-SA 3.0), Hallett Cove Sugarloaf (CC BY 2.0), Granite Island (CC BY 3.0), Horseshoe Bay Port Elliot (CC0), Brighton Jetty and Henley Beach jetty (CC BY-SA 3.0), Maslin Beach (CC BY 3.0), Fort Glanville (Peripitus, CC BY-SA 3.0), Brownhill Creek (CC BY-SA 3.0).
- **Coverage: 13 of 36 listed SA places verified; the rest show a labelled ILLUSTRATION.** Not covered yet: Waterfall Gully First Falls, Morialta Second/Third Falls, Windy Point, Port Willunga, Second Valley, Sellicks, Deep Creek, Belair, Cleland and others (candidates were trains, moths, street signs: rejected).
- Matching is by kind + distance + name together, never by name alone (tested: First Falls at Morialta vs Waterfall Gully).
- Process: CI (`tools/curate-photos.mjs`) fetches candidates with licence data for a person to review; only reviewed files are bundled. Only CC0, public domain, CC BY and CC BY-SA. No Google images, no keys, no paid services.
- Photo load counts (shown / didn't load / built in) on Profile, counts only.

**4. Discoveries › Inspiration (sample feed)** — ☑️ built (local only, nothing published).
13 photo-first sample posts of real public places with reviewed photos; every card marked SAMPLE and a banner says these are not member posts. Filters by area and kind; distance worked out on the phone; Want to go, Map, Photos, Add to outing. Share a photo / Suggest a gem point to the existing test-mode flows (consent, EXIF stripped, review, report, withdraw). No routes, live location, followers or messages. Public publication stays off until backend, moderation and Kara's approval.

**5. Passport simplified** — ☑️ built. Leads with places visited, outings done and new road; six milestones; the full patch collection one tap away (nothing earned removed); the "Friendly challenges (planned)" card removed. "Wanderer" is no longer a level or patch name (now "Roamer" and "Long Way Round"), so it only means the membership.

Automated checks: 192 tests, TypeScript clean. Discoveries tabs now scroll sideways instead of truncating labels.

## Test build 1.0.51 — automatic recording fix for the Samsung (23 December 2026, late evening)
Answers "Real Samsung automatic recording failure" (above). **Not yet proven on the Samsung: automatic recording stays unpassed until Kara's two-trip test.**

> **Correction (23 Dec, night):** the expo-location patch described here was not compiled into 1.0.51 (Expo linked a prebuilt module). The JavaScript parts were in 1.0.51; the native part first ships in 1.0.56. See "Test build 1.0.56" above.

**Root cause (found in the code, not guessed):** on Android, the stopping-place zone (geofence) only reaches the app through a
*scheduled background job*, which runs after Android's short allowance for starting a location service has passed. Worse,
expo-location itself refuses to start a location service whenever the app isn't open: it throws
"ForegroundServiceStartNotAllowed" before even asking Android. So on Android **every** automatic start failed and fell back to the
"Are you driving?" notification, again on each retry: Kara's seven blocked starts. Battery "Unrestricted" alone could not fix this.

Further evidence from Kara (before installing 1.0.51): a 5-minute drive to West Lakes produced five "Are you driving?" alerts, one a minute from 2:54 to 2:58 pm (`docs/screenshots/samsung-repeated-prompts-1.0.50.jpg`). This matches the cause: each failed start re-armed the zone where the car was, the car left it within a minute, and the next start failed too.

| Change | Status |
|---|---|
| **Quiet watcher (Android):** while automatic recording is on, one low-power location service keeps running with a silent notification "Ready for your next drive" (or walk). It uses Wi-Fi/mobile-network location, only when the phone has moved, not GPS. When the phone moves off, it switches the *same* service to checking, recording, and back to watching. Android allows changing a running service from the background; it's starting a new one that it blocks. expo-location is patched (`patches/expo-location+58.0.24.patch`) to allow exactly that and nothing more | ☑️ Built; tested with an Android simulation that refuses new background services like the Samsung: two drives in a row start and stop by themselves, no prompts. ⏳ Samsung |
| Never stop and restart: finishing, discarding or pausing a recording goes straight back to watching | ☑️ Tested |
| The zone stays as a backup; iPhone works as before (it wakes the app for the zone) | ☑️ Tested |
| **No repeated alerts:** the fallback notification only when recording genuinely couldn't start, at most once every 30 minutes, replacing (not stacking), drives only, never while paused, cleared once recording starts. Reworded: "Recording didn't start by itself — once you've stopped safely, open the app" | ☑️ Tested (three failures → one notification) |
| **Exact reason kept:** a category only (for example "Android blocked starting from the background", "location permission missing"), shown in Automatic recording › Recently. No coordinates | ☑️ Tested |
| **Honest Readiness:** "Set up" is separate from "proven". After a failed start it says "Set up, but recent trips didn't start by themselves" and never promises the next drive; with no trip yet it says "not yet confirmed by a real trip"; Explore shows "needs attention" | ☑️ Tested |
| Battery cost of the watcher | 📋 To measure on the Samsung over a normal day (Settings › Battery). Expected small (no GPS while watching) |
| After restarting the phone | 🟡 Open the app once to start watching again (Android doesn't let it start by itself after a restart). Readiness says so |
| Native geofence/activity-transition receiver | 📋 Not needed for this design; kept as the next option if the Samsung still blocks it |

## Test build 1.0.50 — 23 December 2026 (evening): what's real
One coherent build for Kara's Samsung with everything since 1.0.46, answering her Samsung feedback and
the A+ Adventure Planner brief. Installs over the top. 173 automated tests pass, plus the privacy tests and
the CI emulator walkthrough (CI run 50: tests, privacy, APK and emulator walkthrough all green). **None of the new parts is proven on a real phone yet.**
Kara's test: `docs/TEST_1050.md`. Screenshots: `docs/screenshots/integrated-23-plan*.png`, `integrated-24-*.png`, `integrated-41-auto-recording.png`.

| Feature | Status |
|---|---|
| **Version shows correctly:** App info (Android versionName) is now `1.0.<build>` instead of 1.0.0; Profile shows "Version 1.0.50 · <code id>"; CI fails the build if the APK's version doesn't match the release number | ☑️ Built and checked by CI on the APK itself; ⏳ Kara to confirm on the Samsung |
| **Several photos per place:** up to 4 verified Commons photos per place (only from the place's own Wikidata link, or its Wikipedia article's item with a location check), gallery with author, licence and Commons link, "1 / n" badge; the top photo varies by day | ☑️ Built and tested in code. Live check from the build server wasn't possible (Wikimedia rate-limits that shared address), so coverage on the phone is unproven |
| **Duplicate places merged:** same Wikidata item (within 3 km), same name (within 400 m), or the same core name ("Fort Glanville" vs "Fort Glanville Conservation Park", within 1.5 km) become one place with both kinds shown and photo links shared. Different places with similar names (Morialta Falls vs Morialta Conservation Park) stay separate | ☑️ Built and tested (Fort Glanville case in the tests); ⏳ Kara to confirm |
| **Add your photo to a place (test mode):** 18+, own photo, right place, no people's faces or plates, consent; caption and credit name with contact details refused; location data (EXIF) stripped; review queue with checklist and reasons; approved photos join the gallery with credit; report hides at once; withdraw deletes; Contributor / Place Scout / Trail Photographer stamps. **Everything stays on the phone** | ☑️ Built and tested (test mode only). Public uploading needs storage, moderation and launch approval: not built |
| **A+ Adventure Planner (Wanderer preview):** choose Short (1–2 h) / Half a day / A day out, interests (Coast, Views, Waterfalls & water, Bush & walks, Picnic, History, Gardens, or Anything good), walking effort, step-free, everyday car (2WD), new roads, or Surprise me. Builds up to three outings: a destination worth the trip plus different stops on the way, in driving order, fitted to the time **including the way home and time at each stop** | ☑️ Built and tested in code (10 planner tests); ⏳ Kara's real outing trial |
| **Honest content:** every reason comes from map facts (waterfall, viewpoint, heritage listing, a Wikipedia article, the place's own description, facilities); cautions for fees, opening hours, step-free not confirmed, road surface not checked, camping/4WD; times labelled estimates; nothing invented. If nothing good fits, it says so and suggests how to widen (longer time, more interests, fewer restrictions) instead of offering filler | ☑️ Built and tested |
| **Follow an outing:** itinerary with photos, why-go, cautions, visit and leg times, the way home and a "different way home" tip (Wander); Save for later; Start outing (records the trip and opens Google Maps through every stop and back); reorder, skip (never the destination), tick off | ☑️ Built; ⏳ real phone |
| **Completed outings connect:** a recorded trip ending at (or a walk passing) a stop ticks it; reaching the destination completes the outing, links the trips in Journeys, puts the places in Discoveries › Been there (private; a wishlist place moves across and keeps your name and note), and the Passport's Adventures card counts outings done | ☑️ Built and tested end to end in code; ⏳ real outing |
| Reviewed sample outings | 🟡 One sample outing from real places (Waterfall Gully First Falls → Mount Lofty Summit → Mount Lofty Botanic Garden) is built into the emulator build for the walkthrough; times are estimates, not driven. The planner itself builds outings from the live catalogue. A wider reviewed set (a 1–2 h trip and a half-day) needs Kara's trial |
| Real road routing for times, avoiding unsealed/private roads | 📋 Not built: times are straight-line × 1.3 at typical speeds; road surface isn't checked (every stop says so). Needs a routing provider (cost/approval) |
| **Automatic walks (separate opt-in, off by default):** Profile › Automatic recording › "Record my walks automatically". A steady walk (250 m from the start at walking pace after 3 minutes) is recorded as a walk; pottering about isn't; walks under 10 minutes or 500 m are deleted; a long pause (8 minutes) ends it; getting into a car ends it, so nothing is counted twice. Walks never colour roads. Drives-only, walks-only or both. Manual walking unchanged | ☑️ Built and tested (detection and end-to-end recording tests); ⏳ real walks on the Samsung. Cycling isn't recorded either way |
| Expanding the verified SA catalogue with a reviewed list of photos | 📋 Next: needs a reviewed list tying each checked photo to one exact place |
| iPhone build | Runs in CI; recent runs were delayed by GitHub's macOS runner shortage (not a code error) |

## Integrated test build — 23 December 2026: what's real
One build with every item from the morning milestone (Android test build **1.0.46 or later**,
installs over the top). Checked by 142 automated tests, the privacy tests on a local copy of the
server (including the two prepared updates), and the CI emulator walkthrough with sample data.
CI run 46 (tests, privacy, APK, emulator walkthrough) is green. The iPhone build for these changes hasn't completed yet. **None of it is proven on a real phone yet.** Kara's test: `docs/TEST_INTEGRATED.md`.
Screenshots: `docs/screenshots/integrated-*.png`.

| Feature | Status |
|---|---|
| **Purpose-coloured map:** colour by Adventure / Everyday / Work (Layers chips, or Profile › Trip purposes), your own colours, a default purpose for new trips, untagged roads grey, overlaps resolved Adventure > Everyday > Work; totals unchanged | ☑️ Built and tested in code and on the emulator |
| **Work roads private** (on by default): roads driven only on Work trips never reach family. Today's server: they're kept on the phone, not backed up. With the prepared update: backed up as private and hidden from family by the server's own rules | ☑️ Tested against a real copy of the server, both ways (journalSync and RLS tests) |
| **Prepared server update 1** (`supabase/migrations/20261223_journal_privacy.sql`): backs up purpose, notes, walks, steps, trip photos and "want to go"; private roads. Additive, re-runnable | 📋 Prepared and tested locally. **Not applied** (decision 19) |
| **Walking:** Start › Walking; own notification, jitter-resistant distance, dashed green line, Walks filter, Passport "On foot"; walks never colour roads, count as drives or trigger automatic drive checks | ☑️ Built and tested (recording pipeline tests) |
| **Step counts:** optional (Profile › Recording), from the phone's own step counter with permission; never estimated | ☑️ Built; ⏳ needs a real phone (the emulator has no step sensor) |
| **Trip photos:** add from the library or camera on any journey, view, remove; private (never shown to family); deleted with the journey; backed up only once server update 1 is approved | ☑️ Built; ⏳ real phone |
| **Memories:** month-by-month timeline of drives, walks, trip and place photos, places and patches, with seasonal illustrations | ☑️ Built and tested |
| **Story recaps** (Wanderer preview): monthly or yearly illustrated story pages; share a numbers-only summary (no map, routes or places) | ☑️ Built (preview) |
| **Adventures:** five starter adventures with actionable steps (new streets, new road, stopping at public parks, lookouts, beaches and waterfalls, walks, saving places, new towns), time limits and stamps. Progress only from what you do after starting: explored roads, where trips end (and public places a walk passes), places you save | ☑️ Built and tested end to end (a recorded drive ending at a lookout) |
| **Family challenge:** one shared new-road goal; each person's total from roads already shared, nothing else; anyone who stops sharing drops out | ☑️ Built and tested |
| **Custom challenges** (Wanderer preview): name, badge, up to six steps with sensible limits, time limit | ☑️ Built (preview) |
| **Challenges with friends outside the family** | 📋 Not built: needs a server change and approval |
| **Hidden Gems, test mode:** suggest a saved place; 18+ confirmation; consent and public-access confirmations; contact details and street addresses refused; places near home-like spots or any work stop blocked; review queue with a moderator checklist; approve or reject; approved gems in Nearby with a badge; report hides at once; withdraw any time. **Everything stays on the phone (tested: no network calls)** | ☑️ Built and tested (test mode only) |
| **Prepared server update 2** (`supabase/migrations/20261224_hidden_gems.sql`): pending by default, moderator-only decisions, submitter identity unreadable, 18+ and consent required by the database, 5 a day, one report per person, 3 reports hide, withdrawal, no anonymous access | 📋 Prepared; 16 privacy tests pass locally. **Not applied; public submissions stay off** (decision 14) |
| **Catalogue:** botanic gardens and named heritage sites added (not mine shafts or private gardens); a History mood in the planner | ☑️ Built and tested |
| **Real destination photos:** only via the place's own Wikidata link from OpenStreetMap (never by name or position); the Wikidata item must be within 3 km and not a person; its photo (P18) shown only under CC0, public domain, CC BY or CC BY-SA, with author, licence and a tappable link to the Commons page; source, licence link and review date stored; lazy, cached 30 days, kept for offline; requests carry only the item id and file name | ☑️ Built and tested; checked live for Morialta Conservation Park (Peripitus, CC BY-SA 4.0) and Mount Lofty Botanic Garden. Shown on Nearby, the map's place sheet, the planner, saved places and the wishlist |
| Kara's two Commons candidates (Morialta (3rd) Falls by John Morton; "Lonely HDR", Henley Beach; both CC BY 2.0) | 📋 Not attached yet: neither is the photo the map's Wikidata link points to, so the app can't verify them automatically. Next step: a small reviewed list that ties each checked photo to one exact map place, with the same credit display |
| **Large widget "Where to next?":** map with km explored and auto status on top; underneath your next adventure step, the closest place on your list, or a nearby place (changes daily), and **Start adventure**. iPhone large widget gets the idea card | ☑️ Built; ⏳ Samsung check |
| **Recording readiness:** Profile › Automatic recording shows Ready / what to fix (on, not paused, Allow all the time, precise location, location services, notifications, battery, watching) with one-tap fixes, and a "Recently" log (left, checking, not a drive, saved, paused, blocked, no location) so a missed trip can be explained. Explore shows "Auto-recording ready" or "needs attention". Detection itself is unchanged | ☑️ Built and tested; ⏳ the real-device driving checklist (section I of the test) |
| In-app purchase, billing, public publishing, live server changes | Not built and not switched on |

### Status legend (used throughout)

| Mark | Meaning |
|---|---|
| ✅ **Tested** | Implemented and verified: automated tests in CI, the emulator in CI, and/or used on Kara's Samsung |
| ☑️ **Built, not yet proven on a real phone** | Implemented and passes automated checks, but nobody has confirmed it on a real device yet |
| 🟡 **Partial** | Some of it exists; the gaps are listed |
| 📋 **Planned** | Not started; design or plan only |

---

## 1. Product vision and commercial goals

**In one line:** *a living, interactive map of your life.* Every road you've travelled, every
place you've discovered, every photo and adventure becomes part of your own personal world map.

**Why it exists.** Kara travelled widely with her family and wished this app had existed.
Favourite places saved in Google Maps are hard to organise and find again. The app makes
exploring exciting, meaningful and rewarding. It encourages people to get outdoors, take
different roads, find hidden gems and make memories, ideally together in the real world.

**It is not:**
- a navigation app;
- a plain GPS tracker;
- a generic travel journal;
- another social network. There are no public feeds, no messaging strangers and no public
  location tracking.

**Brand lines (to test):**
- *Explore more. Discover more. Live more.*
- *Less scrolling. More exploring.*
- *A living map of your life.*

**Commercial goals:**
- A real public release on the Apple App Store and Google Play, run as an independent business
  with recurring subscription income alongside Kara's separate project, Rediscovery Isle. The two
  projects never share code, data or accounts.
- Australia is the first market, but the app is built for worldwide use from day one: worldwide
  maps, kilometres or miles, any country, state or town.
- Profitable, not an app that costs more to run than it earns.
- About A$200 has been approved for the Apple and Google developer accounts.
- A focused route to launch, not an endless development cycle.

**The seven product pillars:**
1. **Personal exploration map (the heart of the app).** Explored roads are coloured in, unexplored
   roads are visible, unique and total distance are counted separately, and you can zoom from
   your street out to the world.
2. **Journey recording.** Manual and automatic recording that works offline and with the phone
   locked. Journeys can be grouped into trips, and you can look back at any date.
3. **Discoveries and favourite places.** Photos, notes, categories, collections and a wishlist.
4. **Memories and galleries.** A personal travel diary, not a photo folder.
5. **Challenges and achievements.** Reward discovery, never speed. Collectible illustrated badges.
6. **Family, friends and private adventure groups.** Invitation-only, with granular sharing.
   Meetup spots are shared on purpose, never live location.
7. **Statistics and recaps.** Meaningful and inspiring, and shareable with sensitive places
   excluded.

---

## 2. Current app functionality (what a user can do today)

### Map and exploration
| Feature | Status |
|---|---|
| Map with your explored roads coloured in your own colour; unexplored roads shown | ✅ Tested |
| Accurate road matching; driving the same road twice doesn't add unique km | ✅ Tested (unit tests for parallel roads and repeats) |
| Family view: each member in their own colour; filters Me / Family / one person / None | ✅ Tested |
| "Surprise me" (a nearby road you've never driven) and exploration routes (routing runs on the phone) | ✅ Tested |
| Wander / Explore freely mode: unfamiliar roads amber at junction zoom (main roads stronger, side streets quieter), nearby places, legend, no destination needed | ✅ Works on the CI emulator, light and dark. ⏳ Not yet tried on a phone. Suggestions are hidden while recording |
| Adventure Planner (Wanderer preview): choose an hour or two / half a day / a whole day and a mood (coast, lookouts, waterfalls, bush, picnic, anything); up to three real places at the right distance, favouring areas you haven't explored, with drive time and "Explore route" | ☑️ Built and unit-tested; the emulator walkthrough covers it. ⏳ Real phone. Relies on the public OpenStreetMap server (a wide search can take up to a minute) |
| Built-in places worth exploring as map pins | ✅ Test catalogue works on the emulator: 73 real places loaded around Morialta (lookouts, waterfalls, beaches, picnic spots, reserves, campgrounds from OpenStreetMap), clustered pins, place card with access notes, Save for later, Directions, labelled "test catalogue". 🟡 The first download for an area can take up to about 40 s on the free server (cached for 30 days after). Curated and government sources, scenic drives and walks still 📋 |
| Hidden Gems: a user deliberately publishes one photo and pin for nearby explorers | 📋 Concept only. Not released until consent, moderation, reporting, removal and age safeguards exist |
| Place search worldwide (was limited to Australia until December 2026); duplicates removed | ✅ Works on the emulator (found Morialta Conservation Park) |
| New Explore look: search bar with the road badge, serif headings, "Where to next?" card (collapsible) with Start adventure, Surprise me, automatic-recording status and Plan a trip; Wander · Places · Layers controls that fit on one line | ✅ On the emulator, light and dark. ⏳ Kara's review on the Samsung |
| Offline maps: download an area for trips without reception | ✅ Tested. With the Wanderer preview on, the download also saves places worth exploring (offline discovery pack, ☑️ built) |
| Map reopens where you left it (it used to always start on Adelaide) | ☑️ Built |
| Filter by date, date range, place or trip; zoomed-out country and state summary | 📋 Planned |

### Recording
| Feature | Status |
|---|---|
| Manual Start/Stop; keeps recording with the screen locked and offline | ✅ Tested (Android) |
| Automatic recording (opt-in): notices driving, "Checking for a drive" banner, privacy pause (1 h / until tomorrow) | ☑️ Built and unit-tested; not yet proven on real phones |
| Journeys as a travel journal: route drawing, date, duration, places passed, distance, new road, purpose tag; rename, GPX export, delete (removes roads only that journey explored) | ✅ Core tested; ☑️ new journal look on the emulator |
| Journal note per journey | ☑️ Built (kept on the phone; not in the cloud backup yet) |
| Trimming or correcting a recording, trips (groups of journeys), calendar ("what did I do on this date?") | 📋 Planned |
| Journey purpose tags (Adventure, Everyday, Work) with suggested tags for untagged trips, purpose filters in Journeys, trip mix in the Passport | ☑️ Built and unit-tested; on the emulator. Kept on the phone only for now. User-chosen colours and a default purpose 📋 |
| Purpose-coloured map view with per-purpose filters; roads driven for several purposes keep separate histories | 📋 Planned. Private "Work vs Adventure" breakdown: ☑️ built (Passport trip mix, and monthly in Wanderer insights) |

### Home-screen widgets
| Feature | Status |
|---|---|
| Road badge widget (small): road illustration and Start/Stop; adapts from 1×1 to 2×2 | ✅ Shows the real 119 km on Kara's Samsung (display confirmed). ⏳ Start/Stop and refresh after a drive not yet confirmed on a device |
| Explorer map widget (large): mostly map, km card, compact Start/Stop and pause; adapts from about 3×2 to 4×4; light and dark | ✅ Shows the real 119 km on the Samsung. 🟡 Redesign requested: an invitation to explore ("Where to next?", "Start adventure") with a more legible map. ⏳ Start/Stop on a device |
| iPhone widgets (small, medium, large) | ☑️ Builds successfully; not yet seen on an iPhone |
| Widget status and a "Refresh widgets" button (Profile → Reliable recording) | ✅ Tested on the emulator |

### Discoveries (saved places)
| Feature | Status |
|---|---|
| Save a place from the map (long-press) or from where you are now: title, category (12), notes, date, photos, private/shared | ✅ Tested |
| Photos backed up privately; new photos resized to 2048 px | ✅ Backup tested; ☑️ resizing built |
| Wishlist: "Want to go" vs "Been there" (Save for later from a place adds to Want to go) | ☑️ Built (on the phone only for now) |
| Favourite flag, rating, custom categories, collections, save from a past journey, link to journeys and trips | 📋 Planned |
| Galleries, albums, captions, "on this day", jump from a photo to its place on the map, photo GPS and date import | 📋 Planned |

### Challenges, statistics and achievements
| Feature | Status |
|---|---|
| 27 achievements as embroidered collectible patches in the Adventure Passport: readable names, criteria, progress ("13 of 31 mi"), dates collected, next-adventure tips, levels | ☑️ Built; existing unlocks preserved (same ids and rules). ✅ Seen on the emulator |
| Statistics (now in the Passport): unique km vs total km, roads, unsealed km, towns, journeys, trip mix by purpose | ✅ Tested (numbers); ☑️ new layout |
| Area completion %: suburb, council area, your state or any searched area, counting public roads | ✅ Works; relies on public OpenStreetMap servers (see risks) |
| km or miles (automatic by region, or chosen in Profile); dates in the phone's format | ☑️ Built and unit-tested |
| Choose-your-own challenges, seasonal challenges, monthly and yearly recaps | 📋 Planned (shown as *Planned* in the Passport) |
| Local exploration challenges (new parks, beaches, trails, streets, towns; checklists, passport stamps, starter challenge near home) | 📋 Planned |
| Friendly group comparison of area exploration (opt-in, consented aggregates only, cooperative options, no speed or raw-distance rankings) | 📋 Planned |
| Walking as its own activity (manual Start/Stop first, own colour, separate walking stats, steps only where the phone measures them reliably) | 📋 Planned expansion, not a current feature |
| Automatic walking detection, Health Connect / Apple Health | 📋 To investigate later (permissions and store policy first) |
| Optional future link with Rediscovery Isle (consent-based verification of a completed challenge only) | 📋 Proposal later. Nothing built or connected; the projects stay fully separate |

### Accounts, family and privacy
| Feature | Status |
|---|---|
| Works fully without an account; sign in to back up and restore on a new phone | ✅ Tested (automated end-to-end against the real database schema) |
| Family group with clickable https invitation links (Messenger, SMS, WhatsApp, email): they open the app if it's installed, or an install page if not | ✅ Tested |
| Sharing on or off (one switch for all your roads) | ✅ Tested |
| Data export (JSON and GPX), delete journeys, delete account (removes server data and photos) | ✅ Tested |
| Row-level security: each person sees only their own data plus what family members chose to share | ✅ 29 automated privacy tests on every build |
| Multiple groups (friends, couples, travel companions), per-group sharing, shared trips, bucket lists, meetup spots, shared albums | 📋 Planned |
| Age gate and younger-user safeguards | 📋 Planned |

---

## 3. Technical architecture and infrastructure

| Layer | Choice |
|---|---|
| App | Expo SDK 58, React Native 0.88, TypeScript (strict), expo-router; one shared codebase for Android and iPhone |
| Map | MapLibre with OpenFreeMap vector tiles (free, worldwide, no key) |
| Road data | OpenStreetMap through the public Overpass API, cached on the phone in tiles of about 5 km |
| Search and place names | Photon and Nominatim (public OpenStreetMap services) |
| On-phone data | SQLite; versioned migrations (`PRAGMA user_version`). The phone is the main copy, so the app works offline |
| Location | expo-location and expo-task-manager (background); Android foreground service; iOS "Always" for automatic mode |
| Road matching | Runs on the phone after each drive; explored roads stored as about 50 m road pieces |
| Backend | Supabase (free tier; data centre in Ireland): Postgres with row-level security, auth, private photo storage. Tables: profiles, families, family_members, explored_pieces, journeys, discoveries, place_visits |
| Widgets | expo-widgets (Jetpack Glance on Android, WidgetKit on iPhone). Map images are drawn in the app (a small built-in PNG renderer) |
| Family website and invites | GitHub Pages: invitation links, install page and email-confirmation page |
| Builds | GitHub Actions: tests, privacy tests, Android APK, emulator widget screenshots, unsigned iPhone IPA. Free while the repository is public |
| Distribution today | Android APK from GitHub Releases. iPhone: unsigned IPA for sideloading (SideStore); TestFlight needs the Apple account |

---

## 4. Android and iPhone status

**Android:**
- Kara uses the app daily on a Samsung.
- Family release 1.0.12 is on `main`. Test build 1.0.26 is on the branch: it installs over the
  top and keeps all data.
- It is signed with Expo's public development key, which must change before public release (see
  section 11).

**iPhone:**
- The same codebase builds successfully in CI on Xcode 26 (macOS 26 runner), as an unsigned IPA.
- It has not yet been installed on the daughters' iPhones.
- Options to install it:
  - **SideStore:** free, but must be refreshed every 7 days.
  - **Apple Developer Program:** US$99 a year; enables TestFlight and the App Store. This is the
    recommended route now that a release is the goal.
- iPhone-specific things still to prove on a real phone: background recording, automatic mode,
  widgets, and invitation links opening the app.

---

## 5. Features: completed, in progress, planned

**Completed (✅ or ☑️, see section 2):**
- the map and matching;
- manual recording;
- automatic recording (☑️);
- widgets (✅ on the emulator);
- discoveries with photos;
- 19 achievements, statistics and area completion;
- offline maps;
- exploration routes;
- backup and restore;
- family groups and invitation links;
- export and deletion;
- privacy tests;
- worldwide search and km/miles (☑️);
- the earthy app icon.
- shared adventures: four editorial sample routes and private drafts from your own journeys (☑️, 1.0.61; nothing published);
- themed days: op shops & vintage, markets, farm gates and cafés, with day and diet choices (☑️, 1.0.61);
- quality tier labels on every place and stop, and the quality-gate regression suite (☑️, 1.0.61).

**In progress (Phase 1, secure foundations):**
- confirming the widgets on real phones;
- the photo pipeline (resizing done; thumbnails and quotas to do);
- moving road data and search off the public OpenStreetMap servers;
- a production signing key;
- verified email sign-up;
- crash reporting;
- the age gate;
- reviewing the legal drafts.

**Next (founder priority, 22 Dec):** the visual redesign starting with Explore (Wander mode,
unfamiliar-road visibility, sample discovery pins), then the other screens and the large widget;
automatic-recording clarity and real-device verification.

**Planned:**
- **Phase 2:** trips, timeline, collections, wishlist, galleries, groups v2, built-in places catalogue,
  journey purpose tags and the purpose-coloured map.
- **Phase 3:** challenges (local exploration, passport stamps, group cooperative challenges), badges, recaps, local adventure ideas.
- **Later:** walking as an activity type; automatic walking and health integrations investigated; a possible Rediscovery link proposed.
- **Phase 4:** subscriptions and beta.
- **Phase 5:** launch.
- **Phase 6:** social and community features.

See section 15.

---

## 6. Current design direction

**Brand feel:** a premium outdoor lifestyle and travel brand.
- **Colours:** earthy forest green, sage, warm cream, with sunset amber and terracotta accents.
- **Texture:** subtle topographic contour lines; photography up front.
- **Overall:** clean, calm, welcoming, adventurous. The map stays central.

**Avoid:**
- generic developer or dashboard screens;
- repetitive boxes and clutter;
- excessive text;
- oversized text or buttons;
- unnecessary pop-ups;
- big empty spaces.

**Kara's reference images (December 2026):**
- a dark-forest trail app with photo cards and a topographic background;
- a photo-led travel gallery (location cards, masonry album, full-screen story view);
- vintage outdoor patch badges (mountains, rivers, ribbon banners) as the model for achievement
  badges;
- a group trip planner (people and itinerary).

**Already in the new style:**
- the app icon;
- the widgets: an illustrated road badge (sun, peak, winding road) and a topographic
  parchment/forest map background.

**Current app palette (in code):**

| Role | Colour |
|---|---|
| Forest green (primary) | `#2F6B4F` |
| Cream background | `#F6F0E2` |
| Parchment | `#EFE7D4` |
| Ink | `#1D2B24` |
| Dark forest (dark mode) | `#17271F` |
| Terracotta (live/recording) | `#C4553F` |
| Amber | `#E2A84E` |

---

## 7. Known bugs and outstanding issues

| Issue | Status |
|---|---|
| **Widgets never updated (fixed 22 Dec; display now confirmed on the Samsung).** The app was packaged with an empty stand-in instead of the widget code, so widgets showed only placeholders, with no map and no working Start | ✅ Fixed in 1.0.26; real roads (119 km) shown on the Samsung |
| Widget recording state (Stop and distance while driving) not yet seen in an automated test | ⏳ Check on a real phone |
| Kara forgot to press Start on an outing. Automatic recording was ON (Driver) in settings afterwards, but it's unknown whether it was on during that trip or whether detection failed | ⏳ Review the automatic-drive code; make readiness, permissions, battery restrictions and paused/active status visible; verify on real phones |
| Android signed with the public Expo development key | Must fix before beta; needs one reinstall after a verified backup |
| Email confirmation is switched off on the server (it was switched off for family testing) | Must switch back on before launch |
| Road data and search use free public OpenStreetMap servers not meant for commercial apps | Must move before launch (low cost) |
| Supabase free tier pauses after 7 idle days and has no backups | Upgrade to Pro (about A$39 a month) when the beta starts |
| Achievement goals say "km" even for miles users | Fix in the achievements redesign |
| "Into the Outback" achievement is Australia-specific | Fine as content, but rethink for a worldwide catalogue |
| Photos have no thumbnails yet (galleries would load full images) | Phase 2 |
| Pressing Back on the map after first-time setup reopened the setup screen | ✅ Fixed (1.0.28+) and checked on the emulator |
| Places worth exploring load slowly the first time in an area (public OpenStreetMap server, up to about 40 s) | Cached for 30 days afterwards; moving to our own place data is part of the Phase 1 data move |
| Source repository is public (needed for free builds); the family site must move to its own repository first | Waiting on Kara (section 16) |

---

## 8. Screens and features needing visual improvement

These are reviewed from a paying customer's point of view. Everything below is functional but
still looks "developer-made".

1. **Onboarding:**
   - a big plain icon, a long paragraph and an oversized "Let's go" button over empty space;
   - it needs a photo- or illustration-led welcome, fewer words, and a clear location-permission
     explanation.
2. **Map screen:**
   - styling of explored and unexplored roads;
   - the floating controls and the recording banner;
   - the bottom navigation icons.
3. **Journeys:**
   - currently a plain list grouped by month;
   - it needs a timeline with route thumbnails, trip grouping and a calendar.
4. **Discoveries:**
   - currently a list with category icons;
   - it needs photo-led cards, a masonry gallery and place detail pages with hero photos.
5. **Statistics and achievements:**
   - currently a dashboard-style layout with icon achievements;
   - it needs illustrated collectible badges, progress rings or paths, and recap cards.
6. **Family:**
   - currently functional but plain;
   - it needs member avatars, a combined-map preview, and group screens for v2.
7. **Profile and settings:**
   - long lists of toggles;
   - they need grouping and calmer typography.
8. **Not built yet:**
   - a subscription/paywall screen with a clear Explorer vs Wanderer comparison;
   - a splash screen refresh;
   - loading states and transitions;
   - a dark-mode pass across all screens.
9. **Store screenshots and promotional art:** planned (see `docs/store/LISTING_DRAFT.md`).

---

## 9. Subscription model and proposed pricing

| | **Explorer (free)** | **Wanderer (premium)** |
|---|---|---|
| Price | Free | **A$4.99 a month or A$39.99 a year** (provisional), **7-day free trial** |
| Personal map, explored roads, unlimited journeys and history | ✅ forever | ✅ |
| Manual and automatic recording, offline | ✅ | ✅ plus extras (trip auto-grouping, vehicle and passenger rules) |
| Discoveries | Unlimited | Unlimited |
| Photo backup | 100 photos (about 40 MB) | Generous fair use (e.g. 10,000 photos / 5 GB) |
| Galleries | Basic (per place and journey) | Albums, trip stories, "on this day" |
| Collections and wishlist | 3 collections | Unlimited |
| Statistics | Core totals | Progress over time, area breakdowns, heatmaps |
| Recaps | Yearly recap card | Monthly and yearly, custom share cards |
| Challenges and badges | Starter set plus 1 custom challenge | Full catalogue, seasonal, unlimited custom, group challenges |
| Groups | 1 group, up to 6 people | Unlimited groups; shared trips, bucket lists, albums |
| Widgets | Both widgets (the map widget is an invitation to explore, so keep it free) | Future extra widgets |
| Map customisation | Your road colour | Map themes, colour per trip |
| Wander mode, Surprise me, built-in places, browsing Hidden Gems | ✅ Free (core discovery stays free) | Richer filters, custom adventure planning, offline discovery packs |
| Journey purpose (Work, Everyday, Adventure) | ✅ Tagging, colours and basic purpose filters | Custom purpose categories, multi-period insights |
| Offline maps | 1 area | Unlimited |
| Export and account deletion | ✅ always | ✅ |

**Principles:**
- The free version must be good enough that people recommend it.
- **Existing memories and data are never held hostage.** If Wanderer lapses, everything you've
  created stays visible, backed up and exportable. Only new premium-only items and storage
  beyond the free limits pause.

**Net income per subscriber (approximate):**
- A$4.99 a month leaves about A$4.54 after GST, and about **A$3.86** after the store's 15%
  small-business commission.
- The annual plan works out to about A$2.57 a month after GST and commission.

**Planned technology:**
- RevenueCat (free up to US$2,500 a month in tracked revenue) with native Apple and Google billing;
- cross-platform entitlements, restore purchases and clear cancellation links;
- complimentary access for approved test and family accounts.

**Status:** 📋 Billing planned, not built. **No payments are active, and none will be switched on without Kara's
approval.**

**Wanderer preview in the test build (23 December 2026):** a free switch in Profile › Wanderer
unlocks three working premium features so they can be judged before any pricing decision:
**Adventure Planner**, **Exploration insights** (monthly purpose chart, new-road share, adventure
streak, favourite day, places you pass most) and **offline discovery packs**. The Wanderer page
shows the proposed price as "proposed · not on sale yet", lists what stays free forever, and
marks every other benefit *Planned*. Recommended launch set: Planner, insights, offline packs,
trip albums and recaps, custom and group challenges. Core discovery, recording, the Passport,
purpose tags and export stay free.

---

## 10. Security and privacy

**In place (✅):**
- **Row-level security** on every table. 29 automated tests prove one user can't read another's
  data, and family members see only what was shared.
- **Private photo storage** with short-lived signed links.
- **Hardening:** no unused table permissions and no anonymous function calls.
- **Only the public app key is in the app;** no server secrets in code or builds.
- **Location consent:** location is recorded only while recording, or with automatic mode
  switched on (opt-in). A privacy pause is available.
- **Export and deletion:** full data export and account deletion in the app.
- **Shared invitation pages** carry no personal data.

**To do before launch:**
- **Accounts and keys:**
  - verified email sign-up and custom email sending;
  - a production signing key (Android) and proper iOS signing;
  - subscription entitlements checked on the server.
- **Users and law:**
  - an age gate and younger-user safeguards (no live location, strict defaults);
  - a privacy policy and terms reviewed, ideally by a lawyer. Drafts are in `docs/legal/` and
    cover the Australian Privacy Act, overseas storage in Ireland, and GDPR if launching in the
    EU or UK.
- **Infrastructure:**
  - move road data and search to providers that allow commercial use;
  - make the source repository private;
  - crash reporting with location data stripped.
- **Store declarations:**
  - Apple privacy labels and Google's Data Safety form;
  - Google's background-location declaration with a demo video.

**Journey purpose:** work journeys are private and sensitive by default. They are never
shared publicly, because they could reveal client addresses or movements. There is no employer
monitoring, no client identifiers and no rankings. The app never guesses purpose from where
someone goes.

**Never:**
- sell data, show ads or use third-party tracking;
- share live location with groups;
- weaken security to make testing easier.

---

## 11. Operating costs (current and projected)

**Today: A$0 a month.**
- Supabase free tier.
- GitHub Actions free while the repository is public.
- Free map tiles and OpenStreetMap services.

**Projected monthly costs (rough planning estimates, AUD):**

| Users | Backend | Maps, roads, search | Email | Other | **Total** | Paying at 5% → net income |
|---|---|---|---|---|---|---|
| 100 | Supabase Pro A$39 | A$0–5 | A$0 | — | **≈ A$45** | 5 → ≈ A$15 |
| 1,000 | A$39 | ≈ A$5 | A$0 | — | **≈ A$50** | 50 → ≈ A$150 |
| 10,000 | ≈ A$120 | ≈ A$20 | ≈ A$30 | search ≈ A$50 | **≈ A$250–350** | 500 → ≈ A$1,500 |
| 50,000 | ≈ A$450–700 | ≈ A$40 | ≈ A$50 | search ≈ A$150, RevenueCat ≈ A$75 | **≈ A$800–1,100** | 2,500 → ≈ A$7,500 |

**Fixed costs:**
- Apple US$99 a year (about A$155).
- Google US$25 once (about A$40).
- A domain, about A$20–30 a year.
- Optionally, a trademark at about A$250–400 per class.

**Break-even** is about 15–20 paying subscribers.

**Watch for these costs:**
- **Photo storage and bandwidth:** fixed by thumbnails, quotas and caching.
- **Raw GPS points kept forever:** simplify and compress them.
- **Server-side geographic calculations:** keep matching on the phone, as now.
- **Overuse of free public services.**

---

## 12. Apple and Google Play launch requirements

**Kara must do:**
- **Google Play Console (US$25):**
  - Choose a personal or organisation account. An organisation account needs an ABN and a free
    D-U-N-S number; it skips the rule below and shows a business name.
  - A **personal account needs a closed test with at least 12 testers for 14 continuous days**
    before production access.
  - Set up a payments profile, then join the 15% fee tier.
- **Apple Developer Program (US$99 a year):**
  - Enrol as an individual (fastest) or an organisation (needs D-U-N-S).
  - Sign the Paid Apps agreement, add bank and tax details, and join the Small Business Program
    (15%).
  - Create an App Store Connect API key so CI can upload to TestFlight. No Mac is needed.
- **Name and domain:**
  - Check the name with IP Australia (classes 9, 39, 42) and in the app stores.
  - Register a domain.
- **Testers and approvals:**
  - Recruit 12 or more testers.
  - Approve the legal texts, pricing and store listing.

**Claude can do:**
- production signing and release builds;
- TestFlight and Play test uploads once the accounts exist;
- RevenueCat sandbox integration;
- store listing text (draft in `docs/store/`) and screenshots;
- privacy forms and the background-location justification;
- the launch-readiness checklist (`docs/LAUNCH_CHECKLIST.md`).

**Name check so far:**
- No Australian software (class 9) trademark found for "Road Less Travelled", and no app of that
  name in either store.
- US marks such as "THE ROAD LESS TRAVELED" exist, and the phrase is common (the Frost poem, a
  Lonely Planet series).
- Domain availability is not checked yet.

---

## 13. Testing results, and what still needs real-device testing

**Automated (run on every build):**
- 91 app tests: road matching, routing, drive detection, automatic recording, journeys, road
  loading, accounts, backup and restore, family sharing, deletion, units, platform-file safety.
- 29 database privacy (row-level security) tests.
- Android release build.
- Emulator walkthrough of the app: first-time setup, Explore, search, a destination, Wander, a
  place card, Back behaviour, dark mode (screenshots published with every build).
- Emulator screenshots of both widgets at 9 sizes in light and dark mode, plus recording and the
  help screen.
- iPhone build.

**Real-device testing to date:**
- Kara on Samsung (1.0.12 line): map, recording, backup, family invitations, email links.
- Kara on Samsung (1.0.26): both widgets display the real explored roads (119 km). Display only;
  Start/Stop, recording state and refresh after a drive are not yet confirmed.
- Automatic recording settings show ON with Driver selected; a missed outing is unexplained.

**Still needs real-device testing:**
1. **Samsung:** Start/Stop from a widget; the widget map updating after a drive.
2. **Samsung and iPhone, automatic recording:** consecutive and short drives; locked screen;
   detection delay and missing start of the drive; automatic stop and save; no duplicates;
   offline loss and recovery; battery; privacy pause and resume; no false walk or cycle records;
   Android foreground-service restrictions and notification fallback.
3. **Samsung:** worldwide search; km/miles; the map reopening where it was left.
4. **iPhone:** everything. Install, location "Always", background recording, automatic mode,
   widgets, invitation links, backup and restore.
5. **Restore on a new phone, and the signing-key change** (one reinstall), before any key switch.

---

## 14. Important technical decisions and why

| Decision | Reason |
|---|---|
| Expo / React Native, one codebase | Android and iPhone from the same code; small team; cloud builds without a Mac |
| Phone is the main copy of the data (SQLite), the server is a backup | Works offline in the outback; fast; private by default; the server stays cheap |
| Road matching on the phone | No server computing costs; works offline; privacy |
| OpenStreetMap data and OpenFreeMap tiles | Free, worldwide, licensed for commercial use with attribution (ODbL) |
| Supabase (Postgres with row-level security) | Free to start; row-level security gives strong privacy; easy auth and storage |
| Data centre in Ireland | Chosen at setup; GDPR-grade. Kara agreed to keep it for now |
| Family site on GitHub Pages in a separate public repository | Free hosting for invitation links, so the main source can become private |
| GitHub Actions builds (no paid build service) | Free while the repository is public. iPhone builds use expensive macOS minutes once private, so they'll run only on demand |
| expo-widgets, plus a small patch that tells widgets their real size | Lets widget layouts adapt when resized (the library didn't expose the size) |
| Map images drawn in the app | Widgets can't run a live map. A pre-drawn image is reliable and light on battery |
| Emulator screenshot job in CI | Lets widget changes be checked without Kara's phone. It found the root-cause bug |
| Distances in km or miles chosen automatically by phone region | Worldwide from the start |
| Freemium, never data-hostage | Trust, word of mouth, store-policy friendly |

---

## 15. Prioritised development roadmap

**Fastest responsible route to launch:** do the data-model changes that are painful after launch
first, and start the store accounts and closed testing early so Google's 14-day clock runs during
development.

**Revised 22 December (founder direction):** the visual redesign moves forward and runs
**alongside** Phase 1, not after Phase 2. Launch, security and privacy gates are unchanged.

0. **Now, in parallel with Phase 1: first visual delivery**
   - Explore screen redesign on the test branch: Wander / Explore freely, explored vs unfamiliar
     roads at junction zoom, optional nearby suggestions, sample (clearly labelled) discovery pins
     with clustering, nothing interactive for a driver in motion.
   - A short destination-free demo scenario, screenshots, a stated version and a simple
     pass/fail test for Kara.
   - Then the same visual language through Journeys, Discoveries, Statistics, Profile,
     onboarding (with a clear automatic-recording opt-in) and the large widget.
   - Automatic recording: review the code, show readiness, permissions, battery restrictions
     and paused/active status clearly; verify on real phones.
1. **Phase 1: secure foundations (now, about 3–4 weeks)**
   - Confirm the widgets on real phones.
   - Worldwide basics (☑️ done).
   - Photo thumbnails and quotas.
   - Road data and search off the public servers.
   - Production signing.
   - Verified email.
   - Crash reporting.
   - Age gate.
   - Legal review.
2. **Phase 2: journeys, places and memories (about 4–6 weeks)**
   - Trips, notes, timeline and calendar.
   - Favourites, ratings, custom categories, collections, wishlist.
   - Galleries and albums; photo GPS import (opt-in).
   - Built-in places catalogue: licensed sources, South Australia first, a worldwide data model;
     source, access and seasonal caveats shown.
   - Journey purpose: an additive purpose column on journeys (existing journeys stay
     unclassified), explored roads tracked per purpose without overwriting earlier trips, a
     purpose map view, and the Work vs Adventure breakdown. The data model is designed during
     step 0 so the redesign leaves room for it.
   - **Groups v2:** several private groups with per-group sharing. The existing family becomes
     the first group, with its data kept.
3. **Phase 3: challenges, recaps and the premium redesign (about 4–6 weeks)**
   - Challenge framework (public roads only, never speed).
   - Illustrated badges.
   - Yearly recap cards.
   - Local adventure ideas (time and terrain).
   - Local exploration challenges with checklists and passport stamps; opt-in group
     comparison by area exploration (consented aggregates only).
   - Finish the redesign of any remaining screens (section 8).
4. **Phase 4: commercial readiness and private beta (about 3–4 weeks, overlaps Phase 3)**
   - RevenueCat sandbox, paywall, trial.
   - Store listings and screenshots.
   - Supabase Pro.
   - TestFlight and the Google closed test.
5. **Phase 5: public launch.** Australia first; worldwide is a store setting.
6. **Phase 6: growth.**
   - Shared trips, bucket lists, meetup spots (opening in any navigation app), shared albums.
   - Seasonal and community challenges, advanced recaps, offline packs.
   - Hidden Gems public publishing, only once consent, moderation, reporting, removal and age
     safeguards are ready.
   - Walking as its own activity (manual first), separate from driving stats; activity type
     (drive/walk) kept separate from purpose (work/everyday/adventure) in the data model.
   - Investigate automatic walking detection and Health Connect / Apple Health.
   - Propose a minimal, consent-based connection with Rediscovery Isle (verification of a
     completed challenge or chosen achievement only). Not before the standalone app works.

**Smallest worthwhile commercial version (v1.0):**
- the map, recording (automatic recording free) and widgets;
- Wander mode with built-in places worth exploring;
- trips and a timeline;
- places with collections and galleries;
- about 10 challenges with badges, plus area completion;
- private groups with per-group sharing;
- a yearly recap;
- Wanderer with a trial;
- worldwide support, export and deletion, verified accounts.

---

## 16. Decisions needing Kara's approval

| # | Decision | Recommendation |
|---|---|---|
| 1 | Approve the test build for the family (merge the branch to `main`) after trying the widgets | Test 1.0.26 on the Samsung first |
| 2 | Google Play account type: personal or organisation (ABN plus D-U-N-S) | Organisation if running as a business; personal is faster |
| 3 | Apple account: individual or organisation | Same reasoning |
| 4 | Final app name and store name; trademark registration; domain | Check IP Australia first. A distinctive store name, e.g. "Road Less Travelled: Explore" |
| 5 | Pricing: A$4.99 a month or A$39.99 a year, 7-day trial; the free/premium split in section 9 | As proposed; review after the beta |
| 6 | Supabase Pro (about A$39 a month) from the start of the beta | Yes, at the beta |
| 7 | Production signing key switch (one reinstall after verifying the backup restores) | Yes, before the beta |
| 8 | Road data and search providers (small monthly cost at scale) | Self-built road tiles on cheap static hosting; a search provider's free tier |
| 9 | Make the main repository private (after the family site moves to its own repository) | Yes; then iPhone builds run only on demand to save minutes |
| 10 | Legal review of the privacy policy and terms | Recommended before launch |
| 11 | Age policy: 16+ only, or younger members inside a parent-managed family | Parent-managed family members, with strict defaults |
| 12 | RevenueCat account creation (free) | Yes, when Phase 4 starts |
| 13 | Source for built-in places (OpenStreetMap, government open data such as park and trail datasets, curated lists) and their licences | OpenStreetMap plus government open data with attribution; verify each licence first |
| 14 | Hidden Gems public publishing: moderation approach and minimum age | The full flow works in test mode on the phone, and server update 2 is prepared (18+, moderator approval, reports, withdrawal). Keep public submissions off until moderators, terms and launch are approved |
| 15 | Brand line to test: "Adventure is closer than you think." | Use it in the redesign and store drafts for testing |
| 16 | Journey purpose colours: default palette and default purpose for new journeys | Built for review: Adventure terracotta, Everyday blue, Work slate (kept apart from amber "never driven" roads and purple lookout pins). Untagged trips show a dashed suggestion; no default purpose until you choose one. Easy to change |
| 17 | Walking: when to add it, and whether steps come from the phone's health data | Done for the test build: manual walks, optional steps from the phone's own step counter (not health apps). Health-app data only after a policy review |
| 18 | Any future Rediscovery Isle connection | Not now. A written proposal once Road Less Travelled is stable |
| 19 | Apply prepared server update 1 (`20261223_journal_privacy.sql`): backs up purpose tags, notes, walks, steps, trip photos and "want to go", and lets work-only roads be backed up privately. Additive, nothing removed, tested on a copy | Yes, before the next family release, so a phone change never loses them. Claude applies it only after your explicit approval |
| 20 | Work trips and family sharing: roads driven only on Work trips hidden from family | Built: "Keep work roads private", on by default. Confirm you're happy with the default |
| 22 | Real-phone sign-off of the integrated build (`docs/TEST_INTEGRATED.md`), then whether to merge it to `main` for the family | Test first; merge only after sections A–I pass |
| 21 | Wanderer launch set and whether testers keep the free preview | Launch with Planner, insights, offline packs, trip albums and recaps, custom and group challenges; testers and family get complimentary access |

---

## 17. Recommended next steps

1. **Kara:** install test build **1.0.51 or later** over the top. First the automatic recording test at the top of
   `docs/TEST_1050.md` (two drives in a row without touching the phone), then the rest of `docs/TEST_1050.md`
   (version, photos and duplicates, the Adventure Planner, automatic walks; then a real outing and
   real walks), plus anything not yet tried from `docs/TEST_INTEGRATED.md`. Judge honestly whether
   the planned outing was worth doing.
2. **Kara and ChatGPT:** review the screenshots (`docs/screenshots/integrated-*.png`): purpose
   map colours, walk styling, Memories and recap art, Adventures, Hidden Gems wording, photo
   credits and the "Where to next?" widget.
3. **Kara:** decisions 19 (apply server update 1), 14 (Hidden Gems launch rules), 20 and 22.
4. **Claude:** fix what fails in Kara's test. With approval, apply server update 1 to the live
   server (after a backup) and verify restore on a second phone.
5. **Claude:** after the driving checklist, tune automatic detection from the "Recently" log
   (missed starts, short trips) without changing what already works.
6. **Kara:** open the developer accounts (Google first, then Apple), check the name, register a
   domain.
7. **Claude, in parallel:** Phase 1 (road data and search providers, signing-key plan, verified
   email, crash reporting); a reviewed list of extra licensed photos for popular places.

---

## Change log

| Date | Session summary |
|---|---|
| 28 Dec 2026 (late night, iPhone, second) | Simulated Android 15/15. Simulated iPhone 14/15, including the convoy card and the update with all data kept. The one failure was a cancelled press, and its cause is now known: the test tool plugs in a pretend touchscreen for each press, and iOS sometimes registered its first one twice and lost the finger lifting. All six cancelled presses in the logs of 10 runs match, always the tool's first press, and none happened any other way. It can't happen with a finger on a real iPhone, and it does not explain the Samsung's stuck Start. The test now spends its first press on the empty status bar. Running again; the private iPhone upload waits for 15/15 |
| 28 Dec 2026 (late night, iPhone) | Simulated iPhone 12/15, and the driver safety screen now passes there. 160 presses recorded, none taken back by iOS, so the ignored presses of the run before did not repeat and their cause is still not known. Of the three failures, two came from the simulator handing over a link 25 seconds late, one from an unclear VoiceOver name on a convoy card (fixed in code). Running again; private iPhone upload still on hold |
| 28 Dec 2026 (late night) | Android 1.0.124 long check passed on the simulated phone, live flows 15/15 again; offered to the founder for one Samsung check. A drive straight after Android kills the app is still missed. False "Not ready to record" warning found and fixed in code for the next build |
| 28 Dec 2026 (night, later) | Simulated iPhone 12/15: three ignored presses, each a touch that iOS took back. Recorder added to the simulator test copy to name the cause; iPhone upload stays on hold |
| 28 Dec 2026 (night) | Simulated Android 15/15 with the movement fix; long check of 1.0.123 finished; new full build started. iPhone still waiting for a free Mac. 1.0.119 stays on the Samsung |
| 28 Dec 2026 (later still) | The driver safety screen now judges movement from every reading and the distance covered, after it failed to appear in a simulated drive (Android 14/15). iPhone run waiting for a free Mac. No new download |
| 28 Dec 2026 (latest) | Touch recording caught an ignored press: the driver safety screen flickered with the speed readings. Fixed in code, with "Walk there" near a private place. Simulated Android 14/15, iPhone 13/15 before those fixes; long check of 1.0.122 finished. 1.0.119 stays on the Samsung, no new download |
| 28 Dec 2026 (late) | Simulated iPhone 5/14: update over old data passes; Save no longer moves as the car stops; inner buttons reachable with VoiceOver; one missed press unexplained. 639 automated tests pass. Both phones running again. No new download |
| 28 Dec 2026 (evening) | Samsung Start freeze: explored roads were rebuilt in full on every map redraw; now built once and only when they change. Widget start closes the choices. Simulated Android 12/12; simulated iPhone 4/12 with the test script corrected. No new download |
| 28 Dec 2026 (afternoon) | Samsung Start freeze (12:13): stacked copies of the map found and stopped, Who's exploring? rebuilt inside the map screen with instant response and Cancel, timings added, heavy-history tap test written and running. Not proven on a phone. iPhone app opens on a simulated iPhone. |
| 28 Dec 2026 (late morning) | Answered 10:09, 10:16 and 10:18: Pick me up, agreeing on a place, place-only mode for strangers, park and walk, four walkers (all switched off, preview only). Business Pickup, Arrive together and Meet halfway recorded as planned. Found why the iPhone app never got past its opening logo (widget set-up) and fixed it in code. 615 automated tests. |
| 28 Dec 2026 (morning) | Share my journey, Meet Up, Convoy, Take me to them and map markers built and switched off (preview with made-up people only). Prepared database change with privacy tests, web page for people without the app (not published), Android and iPhone simulator walkthroughs. 32 more accepted photos added. No live change, no spending. |
| 28 Dec 2026 (overnight) | Unfinished 1.0.111 walks recovered on update; one readiness check and a private problem report; overlap-free totals; five backup faults fixed; large-history and server load checks; 144 photos added (567 of 2,556 places). Android 1.0.117 replay read: unfinished walks recovered, no crashes, one location fault found and fixed; Android 1.0.119 replay passed and is the build for the phone check; 32 more photos accepted for the next build. iPhone 1.0.124 signed and in private TestFlight, on hold until the opening fault is understood. |
| 27 Dec 2026 (night, later) | Installed Samsung version confirmed by the founder as 1.0.111. Checked against its source: Finish and opening both wait on the location service without a time limit, the opening view is an empty background, and hand-started trips have no auto-stop. It also predates the 0cee6a8 distance fix, so its 1.8 km may be inaccurate. |
| 27 Dec 2026 (night) | Stuck walk and blank opening screen: saving separated from the location service, recoverable opening, in-card Finish, trips started by hand end by themselves, widget refresh freeze removed, steps count with the screen locked. 550 tests pass; not yet proven on a phone. |
| 27 Dec 2026 (TestFlight) | First signed iPhone build, 1.0.109, uploaded to private TestFlight and accepted by Apple as ready for internal testers. Includes the distance and Feed search fixes. No testers invited yet; not yet run on a real iPhone. |
| 27 Dec 2026 (later) | Build 1.0.112 passed on the emulator (palettes, driving time, recording); 1.0.113 running with test-script fixes. Apple app IDs registered, App Store Connect entry created as Road Less Travelled: Explore, first signed private TestFlight build started (not yet uploaded). Later: 1.0.113 passed; distance and Feed search faults found and fixed for 1.0.114; TestFlight waits for the App Group. |
| 27 Dec 2026 | Optional colour palettes (Forest default, Coastal, Outback, Sunset; contrast-tested light and dark). Driving time per journey/day/period from the recorded fixes (parked stops excluded, GPS gaps flagged as estimated), free, with old journeys filled in without changes. Photo rounds 7–8: 526/2,556 places with a verified photo. Build 1.0.110: recording 3b +9 s; walkthrough misses traced to the script and fixed. iPhone 98 built; TestFlight needs the Apple Developer Program (approval). 507 tests. Founder enrolled in the Apple Developer Program (individual) and Google Play Console (personal); signed TestFlight pipeline next. Build 1.0.111: automatic recording passed in every case expected (background, back-to-back, after a kill with movement sensed, after a restart); 3b first fix +32 s after sensing (watching); the walkthrough hit its 190-min limit because an ARRANGE dialog was never closed. Script fixed, limit 240 min; build 1.0.112 (first with palettes and driving time) running. |
| 26 Dec 2026 (late) | Harvest round 7 reviewed by eye: 68 places and 280 photos accepted, including 17 of the 28 places catalogue build 16 had found photos for (its unchecked photos are not merged). App now: 510 of 2,543 places with a verified photo; worldwide picks 222 (216 with a photo) incl. Italy, Croatia, Norway. iPhone build 97 published. 488 tests. No install link (download pause). |
| 26 Dec 2026 (night) | Harvest rounds 4 and 5 reviewed and applied: 119 + 77 places accepted; the app ships 1,027 Commons photos on 456/2,497 places (after round 4: 821 on 383), promoted 275/552 (50%). One photo per place enforced; pick photos merged. Mount Barker hazy photo removed. Build 1.0.107 passed: wake-up first fix +10 s, floating bar on all tabs, refused-permission screen; 80 walkthrough misses traced to the scripts and fixed. CI release tagging fixed. 488 tests. Repo still public (decision for Kara). No install link (download pause). |
| 26 Dec 2026 (evening) | Kara's 19:00 and 19:41 items: floating capsule tab bar on all six tabs with shared bottom clearance (☑️ built, walkthrough 97-* to prove); Ubud 3-hour plan = Campuhan Ridge Walk (✅ jest; photo to confirm in the build); Kajeng pending until access is confirmed; restore says backups hold photo references, not photos (✅ jest); in-place upgrade test with boards/pins/notes/days/links/covers/journeys/trip photos, no duplicates (✅ jest); two-person shared Bali board → days (✅ jest); recording test now measures wake-up latency and checks the permission-refused screen; keyboard covered every bottom sheet on Android, fixed (☑️). Catalogue 26 regions, 2334 places, 269 with a photo (12%), promoted 199/489 (41%); SA unchanged at 115. Harvest stalled 4.5 h on one hung request; fixed and re-running. 485 tests. No install link (download pause). |
| 26 Dec 2026 | Movement-sensing wake-up for recording after Android closes the app (native module, emulator regression with simulated transition, journey integrity check). CI photo/place harvest (Wikidata, OSM, Commons, Openverse, arrival points) with 645 requested places; 12 worldwide pilot catalogue regions; planner: 8 bugs fixed, board → days; restore no longer drops My Pins; Android zoomable gallery; brand consistency. 472 tests. No install link yet. |
| 25 Dec 2026 (overnight) | Christmas build mission. 1.0.78: photo-led Home as the cold-launch screen and the exact approved R regenerated into every asset (emulator-checked). Merged for 1.0.79: regional community feed (country → region → destination, Nearby, tips with report/block, labelled SA/Bali/Croatia test posts), My Pins / Trips (boards, pin picker, itinerary, Plan from this board, shared boards in test mode), Passport stamps, atomic DB upgrades with an old-schema test, recording fixes, restore from export, signing/iOS/store/billing docs and `docs/OWNER_DECISIONS.md`. 355 tests. Nothing applied, published or paid. |
| 2026-12-24 (night, later) | **Duplicate places and photo coverage (code and catalogue, no new build number yet):** Henley Beach, Henley Beach Jetty and Henley Beach were the suburb, the beach and the jetty as three records; now one card per destination across catalogue, live and cached places, with the jetty a related point, old ids kept as aliases (no data reset) and no photo on two cards. Catalogue photo step: 86 → 167 places with an openly licensed, place-matched photo (358 photos); none marked reviewed yet. 278 automated tests |
| 2026-12-24 (late night) | **Test builds 1.0.75–1.0.77:** approved winding-road R brand applied across the app: vector masters and icon exports from one script, palette tokens, Barlow type, forest headers, amber CTAs, photo-hero Explore welcome, onboarding and widget badge. Samsung review fixes: confident wording, measured feed media, Discover tab, compact controls. Flexible planner time budget (15 min–12 h, never exceeded, old plans migrate). One card per destination (Henley ×3 and Greenfields duplicates fixed) and catalogue photos 86 → 167 places (358 photos, none person-reviewed yet). 299 automated tests. Screenshots and Kara's review still to come |
| 2026-12-24 (night) | **Test builds 1.0.73–1.0.74, life journal first pass:** Explore welcome when parked (real nearby place with licensed photo, Start recording / Just wander / Find an adventure, week strip, collapsible); My life mapped (day/week/month/year/all, Adventure/Everyday/Work/Unclassified/Walking split, steps only when recorded, places, first walk celebrated); Journeys grouped by day with day maps, photos, notes and month chips. Checked in the 1.0.73 emulator walkthrough with sample journeys; units, wording and row wrapping polished in 1.0.74. Semaphore tagging confirmed in the walkthrough. Empty-state screenshots and Kara's review still to do. 254 automated tests |
| 2026-12-24 (evening) | **Test builds 1.0.65–1.0.72:** Samsung start-up freeze traced from Kara's video to the nearby-places lookup listing ~6 million tiles at world view; fixed (1.0.67, Kara confirmed taps and purple roads). Widget maps drawn in slices; start-up timing trace on Help (background time no longer counted). Wander amber layer kept under purple. Posts tag any named public place from map search (no addresses or homes; "Mapped" flagged for moderators). 18+ question removed from posts, gems and photos at Kara's request (migrations keep an optional column; RLS tests pass). Open-data catalogue build 6: 1,196 places, 14 regions (259 corroborated, 937 candidates, 86 photos), with metro Adelaide beaches and jetties, maintained exclusions and de-duplication. 249 automated tests. Recording still unproven on the Samsung |
| 2026-12-24 | **Test build 1.0.61 (answers the three 24 December sections):** shared adventures in Inspiration (four labelled editorial routes with real photos, Google Maps handoff split into parts without dropping stops, optional private recording, route check dates) and private shareable drafts from your own non-work journeys (trim, public start/finish, preview of what others would see; nothing published); themed days (op shops & vintage, markets, farm gates, cafés) with a cautious opening-hours reader, day choice and map-exact diet wording; quality tier on every place and stop; regression suite for the quality-gate cases; three more reviewed photos (Port Willunga, Second Valley, Belair: 16 of 36); no false "didn't start" alert after a restart. 230 automated tests. Recording still unproven on the Samsung |
| 2026-12-23 (night) | **Test build 1.0.57 (answers the afternoon review):** emulator proof that two background drives in a row now start, record and save by themselves (1.0.56) and, in 1.0.57, also after a phone restart with the app never opened (background-only processes now load the settings and account; stranded entries repaired); found that the 1.0.51/1.0.54 Android patch was never compiled (Expo used a prebuilt expo-location); now built from source and checked in CI; second Samsung automatic-recording fix (the location service now starts at the moments Android allows: zone exit, restart, update), shareable diagnostics, emulator restart test (first emulator run was invalid and is fixed); Hills & mountains and Scenic drives with five reviewed scenic roads, route preview, misclassified viewpoints and generic names fixed; 13 reviewed real Commons photos bundled (13 of 36 listed places); Inspiration sample feed (labelled, local only); simpler Passport. 194 automated tests. Recording still unproven on the Samsung |
| 2026-12-23 (late evening) | **Test build 1.0.51: Samsung automatic recording fix.** Root cause: expo-location refuses to start location recording from the background and the zone event arrives late through a scheduled job, so every Android automatic start failed (Kara's seven blocked starts and repeated "Are you driving?" alerts). Now a quiet low-power watcher service stays running and is switched to recording and back (allowed by Android), with a small expo-location patch; one deduplicated fallback notification at most; the failure reason logged; Readiness separates set up from proven. Android simulation tests of the Samsung case. 181 automated tests. Not yet proven on the Samsung |
| 2026-12-23 (evening) | **Test build 1.0.50, one coherent build:** visible version fixed (App info and Profile, guarded in CI); several verified photos per place with a gallery and daily-varied hero, Wikipedia-linked places, duplicate places merged (Fort Glanville); add-your-photo flow in test mode (EXIF stripped, review, report, withdraw, contributor stamps); **A+ Adventure Planner outings** (time incl. the way home, interests, effort, access, 2WD, new roads, Surprise me; honest reasons and cautions; widen when nothing fits; save, start, reorder, skip, tick off; completed outings reach Journeys, Discoveries and the Passport); **optional automatic walks**, separate from drives. 173 automated tests. No server change, no billing, nothing published. Test script `docs/TEST_1050.md` |
| 2026-12-23 (day) | **Integrated test build (1.0.46+), the whole morning milestone in one build:** purpose-coloured map with chosen colours, default purpose and private work roads; walking with optional real step counts; private trip photos; Memories and illustrated recaps (preview); Adventures with real progress, stamps, a family challenge and custom challenges (preview); Hidden Gems full flow in test mode (nothing published); gardens and heritage sites; verified Wikimedia Commons destination photos with credits; "Where to next?" large widget; automatic-recording readiness and recent-activity log. Two server updates prepared and tested locally, **not applied**. Local database migrations v3–v4 are additive. 142 automated tests plus RLS tests. Test script `docs/TEST_INTEGRATED.md` |
| 2026-12-23 (overnight) | **Cohesive redesign (test build 1.0.39+):** original artwork kit (patches, contours, route drawings, illustrations); Journeys travel journal with purpose tags, filters and notes; Discoveries with Nearby, Want to go and Been there; Adventure Passport replacing Statistics; restrained amber and Layers on Explore; illustrated onboarding with optional automatic recording; Wanderer preview with Adventure Planner, insights and offline discovery packs (no billing). Additive database migration (purpose, note, want-to-go; phone only). Emulator walkthrough now covers every new screen with sample data (emulator build only). 105 automated tests |
| 2026-12-22 (night, later) | **Explore redesign checked and fixed on the emulator:** the test now walks through setup, search, Wander, a place card and dark mode. Fixes: Back reopened setup; the map started on a world view; Wander did nothing without a location fix; search showed duplicates; the legend said green in Wander; place pins too small. CI now retries Maven Central rate limits. Build 1.0.34 for Kara with a pass/fail test |
| 2026-12-22 (night) | **Explore redesign, first pass (code):** Wander mode (unfamiliar roads amber), a test catalogue of places worth exploring from OpenStreetMap with clustered pins and place cards, a new search bar, a serif display font, a "Where to next?" card with Start adventure, Surprise me and automatic-recording status. 93 automated tests pass. **Kara added** real-world challenges, walking and a possible future Rediscovery link; sections 2, 5, 15, 16 and 17 updated to match |
| 2026-12-22 (late evening) | **Kara added journey purpose** (Work, Everyday, Adventure colours, purpose map, Work vs Adventure insights). Sections 2, 5, 9, 10, 15 and 16 updated to match (document only) |
| 2026-12-22 (evening) | **Founder direction added by Kara:** the visual redesign moves forward (Explore first), Wander / Explore freely mode, built-in places worth exploring, local adventure ideas, Hidden Gems as a concept, automatic recording as an essential free feature. Widgets confirmed showing 119 km on the Samsung. Sections 2, 5, 7, 9, 13, 15, 16 and 17 reconciled with it (no code changes) |
| 2026-12-22 | **Widgets fixed and redesigned.** Root cause: the app bundled an empty stand-in instead of the widget code, so widgets never updated. A second Android bug (empty image folder) also fixed. New map-first explorer widget and compact road-badge widget, adaptive sizes, light and dark, verified on the CI emulator; widget status and Refresh button added. **Commercial vision adopted.** Vision, audit, roadmap, free/premium split, risks, cost model, launch checklist; privacy policy, terms and store listing drafts. **Worldwide basics:** global search, km/miles, locale dates, map remembers its position. **Photos** resized before backup. **This handover document created.** Test build Android 1.0.26; iPhone build passing |
| 2026-12 (earlier) | Automatic recording (opt-in), first widgets, earthy icon, iPhone build in CI |
| 2026-11 | Clickable family invitation links, server hardening and privacy tests, Supabase backup and restore, family groups, export and deletion, offline maps, exploration routes, achievements, area completion. Family release 1.0.12 |
