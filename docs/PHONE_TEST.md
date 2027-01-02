# Real-phone checklist

About **20 minutes on foot**, then **one normal drive**. Only the steps marked ★ are needed for the four numbers.
**Never touch the phone while driving:** tap only when parked. Don't force-stop, uninstall or clear data. If a step goes
wrong, stop and note the time.

**What each phone has now, as the handover records it (31 December):** Kara's Samsung 1.0.157. Savannah's iPhone
1.0.139, seen in TestFlight by Kara. Read the number in Profile before starting. 1.0.157 can freeze at Finish or Save:
wait for the fixed version before doing the ★ steps on the Samsung.

| | Pass mark | Samsung | iPhone |
|---|---|---|---|
| Name and date | | | |
| Build in Profile | write it down | | |
| **1. Back up first.** Profile › Privacy & your data › Export all my data. Save the file outside the app (next build: choose “With photos”, and check the size it says). Write down the trips and kilometres in Journeys | file saved | ___ trips ___ km | ___ trips ___ km |
| ★ **2. 200 steps.** Turn on step counting (in Profile). Tap Start and choose a walk. Count 200 steps, tap Finish, stand still, **read the steps 15 seconds later** | 190 to 210 | ___ | ___ |
| ★ The same Finish: count "one, two" from the tap to "saved" | under 2 s | ___ s | ___ s |
| ★ **3. A measured kilometre,** phone locked in a pocket: 2½ laps of a 400 m track, inside lane. Start and Finish on the line | 0.97 to 1.03 km | ___ km | ___ km |
| ★ **4. A normal drive of 10 km or more,** phone locked. Parked: note the clock, zero the trip meter, Start. Parked again: Finish, note both | distance within 3% | app ___ / car ___ | app ___ / car ___ |
| ★ Start-to-finish time of that drive | within 15 s | app ___ / clock ___ | app ___ / clock ___ |
| **5. Look at the drive's map** | one trip, no straight lines across blocks | | |
| **6. Update,** only when offered a newer build: do step 1 again, install over the top. If it says *uninstall*, stop | same trips and kilometres | ___ | ___ |

**Reading the results**
- The journey page also shows "driving time", which leaves out stops over 3 minutes. For step 4, compare the start and
  finish times instead.
- A car's own trip meter can be a few per cent out. If a drive misses by a little, repeat it before calling it wrong.
- The phone reports steps up to about 10 seconds late. From the next build the app adds them after Finish, so **read** the
  number after 15 seconds. On an older build, stand still 15 seconds **before** Finish instead.
- On builds before that, a walk also measures about 20 m short, whatever its length. Test the kilometre on the new one.
- Steps cover the recorded walk only, not the whole day like Samsung Health.

**Known, please don't chase:** automatic recording can miss a drive that begins straight after Android has closed the
app. The next build says so when you open it (Automatic recording › Recently).

**If you have one more minute (Samsung, next build):** start a trip while parked, let a passenger drive, and have them
swipe the app away from the recent-apps screen for the rest of the trip. Note whether the trip has a gap, and how long.

## The shop version: one drive that shows the phone wakes the app by itself (Samsung)
Only in the version from Google Play's test, which runs nothing between trips. Two things can wake it: leaving the place you stopped, or the
phone noticing "in a vehicle". The practice phone has shown the second, and can't show the first by itself. This drive shows the first.
1. Automatic recording on, for drives. Location on and set to "Allow all the time", Wi-Fi on.
2. Phone settings › Apps › Road Less Travelled › Permissions › **Physical activity › Don't allow.** Now the phone can't tell the app "in a vehicle".
3. Open the app once: under Automatic recording, "Physical activity" is the only thing that may be wrong, and under "Show … that are fine" it
   says "Watching for your next trip". Go to the home screen. No notice from the app is showing.
4. Leave the phone alone for at least half an hour. **Don't open our app, Maps or the weather** until you have parked again.
5. Note the clock and drive 10 km or more, or let somebody else look at the clock. Parked again, wait six minutes, then open the app.
6. Automatic recording › **Recently**. Proof is this line, with its time: **"You set off: checking whether it’s a drive or a walk (woken: you left the
   place you stopped)"**, and after it "Driving confirmed: recording". Its time less the time you set off is how late it was. Write down both, and the kilometres missing at the start.
7. Allow Physical activity again.

What else it can say: "(woken: in a vehicle)" means that step 2 didn't take, so the drive shows nothing about this. "(the app was opened on the way)": the
app was opened too soon. No such line: the phone never told the app, and the trip is missing; send the problem report. Google says to expect two
or three minutes, up to six after the phone has lain still a long time, and that it goes by Wi-Fi and the mobile network, so later out in the country.

**If something is wrong:** Profile › Reliable recording › **Show problem report**. It holds times and events, no
places. Send it with this page.
