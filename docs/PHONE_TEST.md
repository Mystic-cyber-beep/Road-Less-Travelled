# The real-phone test

About 20 minutes parked or on foot, then normal drives. **Do every tap while parked.** Stop at any step that
goes wrong; don't clear data, force-stop or uninstall. That would lose what we need to see.

## First, protect your data
1. Profile › Privacy & your data › **Export all my data**. Save it to Downloads or Drive.
2. Check the phone has at least 2 GB free. Delete old downloads or videos, never this app's data.
3. Write down the totals shown in Journeys: number of trips and kilometres.
4. Open the 1.0.124 file and choose **Update**. If the phone offers only *uninstall*, stop and say so.
5. Open the app. Are the totals the same? Profile should say 1.0.124.

## Parked (5 minutes)
| Try | Should happen |
|---|---|
| Tap Start, choose who's driving | The choices show within 2 seconds and the first tap works |
| Lock the phone for a minute, unlock | Still recording, with a notification |
| Tap Finish | Finished within 2 seconds, and the trip is in Journeys |
| Start and finish from the home-screen widget | The same |

Also open the map: do you see town and road names, and numbers inside the dark circles? The simulated Android phone
draws none, so we need to know whether a real one does.

## A walk (10 minutes)
Start a walk, count 200 steps, then finish. Steps should be 190 to 210. If you know a measured kilometre
(a running track is ideal), distance should be within 30 metres.

## Drives
| Drive | Compare with |
|---|---|
| 10 to 20 km, tapping Start | The car's trip meter: within 3%. A clock: within 15 seconds |
| One with Google Maps in front and the screen off | One trip, no gaps |
| Two with automatic recording on, without touching the phone | Each saved by itself after parking |
| One with no reception for a while | Saved, and coloured later |

Automatic recording can miss a drive that begins right after Android has closed the app. We know about that one.

## Afterwards
Profile › Reliable recording › **Show problem report** makes a report without your location. Send it, with the numbers.
On iPhone (build 1.0.129 in TestFlight) do the same test, from "Parked" on.
