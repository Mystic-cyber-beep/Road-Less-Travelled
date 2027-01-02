@file:Suppress("PackageDirectoryMismatch")
import android.Phone
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import app.roadlesstravelled.motion.Watch
import expo.modules.location.services.LocationTaskService

/** What the phone itself says when the app's own code may not be running: Watch.kt and the patched LocationTaskService, on a pretend phone (fakes.txt). */
val ctx = Context()
var bad = 0
fun is_(what: String, got: Any?, want: Any?) { if (got == want) println("  ok   $what") else { bad++; println("  FAIL $what\n       $got\n  not  $want") } }
fun shown() = Phone.shown.values.map { it.toString() }
fun want(drives: Boolean = true, walks: Boolean = false, until: Long = 0, say: Boolean = true, trip: Boolean = false) { Watch.want(ctx, drives, walks, until, say, trip); Phone.run() }
fun words(title: String, body: String, recording: Boolean) = Bundle().apply { putString("notificationTitle", title); putString("notificationBody", body); if (recording) putString("notificationColor", "#2F6B4F") }
val ready = words("Ready for your next drive", "It starts by itself.", false)
val driving = words("Recording your drive", "Eyes on the road", true)
var service: LocationTaskService? = null
fun start(o: Bundle) { service = LocationTaskService().apply { onStartCommand(Intent("go").also { it.extras = Bundle().apply { putString("appId", "a"); putString("taskName", "t"); putBundle("serviceOptions", o) } }, 0, 1) }; Phone.run() }
fun clean() { service?.let { it.stop(); it.onDestroy() }; service = null; Phone.refuse = null; Phone.location(true); want(drives = false); Watch.tripPaused(ctx, null, null, null) {}; LocationTaskService.insteadOfWaiting(null)
  Phone.posts.clear(); Phone.alarms.clear(); Phone.alarmAt.clear(); Phone.shown.clear(); Phone.prefs.clear(); Motion.log.clear(); Phone.put = 0; Build.VERSION.SDK_INT = 34; RUNS.clear() }
fun case(name: String, f: () -> Unit) { clean(); println(name); try { f() } catch (e: Throwable) { bad++; println("  FAIL $e"); e.printStackTrace() } }
const val SETTINGS = "location settings"
const val OFF_WAITING = "Location is off | So drives can’t be recorded. Tap to turn it on. | $SETTINGS"
const val OFF_TRIP = "Location is off | So this trip isn’t being recorded. Tap to turn it on. | $SETTINGS"
const val OPEN = "open the app"
typealias Motion = app.roadlesstravelled.motion.Motion
val RUNS get() = expo.modules.taskmanager.TaskService.threads

fun main() {
  case("Location off while waiting: one notice, and its own words again after") {
    want(); start(ready); is_("ready", shown(), listOf("Ready for your next drive | It starts by itself. | $OPEN"))
    Phone.location(false); is_("says so instead", shown(), listOf(OFF_WAITING)); val n = Phone.put
    Phone.location(false); want(); is_("once", Phone.put, n)
    Phone.location(true); is_("ready again", shown(), listOf("Ready for your next drive | It starts by itself. | $OPEN"))
  }
  case("Location off during a recording: that one notice says so, also for a trip started by hand") {
    want(drives = false, trip = true); start(driving)
    Phone.location(false); is_("one, and true", shown(), listOf(OFF_TRIP))
    Phone.location(true); is_("recording again", shown(), listOf("Recording your drive | Eyes on the road | $OPEN"))
    Phone.location(false); want(drives = false, trip = false); service!!.stop(); is_("over: nothing is left", shown(), listOf<String>())
  }
  case("a recording with Location off, and its service gone") { want(drives = false, trip = true); Phone.location(false); is_("one of its own", shown(), listOf(OFF_TRIP)); Phone.location(true); is_("gone again", shown(), listOf<String>()) }
  case("on and off again and again: nothing new within half an hour, then it is said after all") {
    want(); Phone.location(false); is_("first", Phone.put, 1)
    for (i in 1..4) { Phone.location(true); Phone.location(false) }
    is_("still one", Phone.put, 1); is_("asked to look later", Phone.alarms.size, 1)
    Phone.prefs["rlt_watch"]!!["offSaid"] = System.currentTimeMillis() - 31 * 60_000; Phone.alarms(); is_("then it is said", shown(), listOf(OFF_WAITING)); is_("put up twice in all", Phone.put, 2)
  }
  case("a pause that ends with Location off: looked at when it ends, without waking the phone") {
    val until = System.currentTimeMillis() + 60_000
    want(until = until); Phone.location(false); is_("quiet while paused", shown(), listOf<String>()); is_("asked for the time it ends", Phone.alarmAt["rlt-look"], until)
    Phone.prefs["rlt_watch"]!!["until"] = until - 120_000; Phone.alarms(); is_("said", shown(), listOf(OFF_WAITING))
  }
  case("Android 14 refuses the change from recording to waiting: \"Recording\" doesn’t stay up") {
    want(); start(driving); Phone.refuse = SecurityException("no"); service!!.update(ready)
    is_("waiting, says the notice", shown(), listOf("Ready for your next drive | It starts by itself. | $OPEN")); is_("still in front", LocationTaskService.isAnyPromoted, true)
    Phone.location(false); is_("and Location off on the same one", shown(), listOf(OFF_WAITING))
    Phone.location(true); Phone.refuse = null; service!!.update(driving); is_("the next recording shows", shown(), listOf("Recording your drive | Eyes on the road | $OPEN"))
  }
  val paused = words("Your trip is paused", "Nothing is recorded until you press Resume. Tap to open.", false)
  fun say(): Boolean? { var r: Boolean? = null; Watch.tripPaused(ctx, "Your trip is paused", "Tap to carry on.", "app://map") { r = it }; Phone.run(); return r }
  val carry = "Your trip is paused | Tap to carry on. | app://map"
  case("driving on with a paused trip: on the notice that is there, also if it was swiped away, and gone with Resume") {
    want(); start(paused); Phone.shown.clear(); is_("carried", say(), true); is_("put up again", shown(), listOf(carry)); val n = Phone.put
    Phone.location(false); is_("Location off comes first", shown(), listOf(OFF_WAITING)); Phone.location(true); is_("then the pause", shown(), listOf(carry))
    Watch.tripPaused(ctx, null, null, null) {}; service!!.update(driving); is_("resumed", shown(), listOf("Recording your drive | Eyes on the road | $OPEN"))
    service!!.update(ready); is_("finished", shown(), listOf("Ready for your next drive | It starts by itself. | $OPEN")); is_("(said once)", n, 2)
  }
  case("a paused trip with no notice up") { want(); is_("the app says it itself", say(), false); start(ready); is_("and nothing old turns up", shown(), listOf("Ready for your next drive | It starts by itself. | $OPEN")) }
  case("Android 7") { Build.VERSION.SDK_INT = 25; is_("is it running: can’t tell", Watch.running(), null); want(); Phone.location(false); is_("one of its own", shown(), listOf(OFF_WAITING)) }
  case("asked from the app’s own threads") {
    want(); Thread { Watch.begin(ctx); Watch.wake(ctx, "app", false) {} }.apply { start(); join() }; Phone.run()
    is_("the task list is made on the main one", RUNS.toList(), listOf(Phone.main))
  }
  val gps = expo.modules.location.taskConsumers.LocationTaskConsumer
  case("updated, and Play services loses the request for positions without a word (build 86)") {
    want(trip = true); gps.asked = 0; gps.lost = true; Watch.wake(ctx, "boot", false) {}; start(driving); Phone.alarms(); is_("asked again once the update is over", gps.asked, 1)
    Phone.alarms(); is_("none came: again", gps.asked, 2); gps.lost = false; Phone.alarms(); Phone.alarms(); is_("one came: left alone", gps.asked, 2); is_("and nothing more is planned", Phone.alarms.size, 0)
  }
  case("in front, and nothing heard: asked again when the phone senses a ride, and only then") {
    want(); start(ready); gps.asked = 0; gps.silent = 60_000; Watch.wake(ctx, "transition", true) {}; is_("a minute is nothing", gps.asked, 0)
    gps.silent = 200_000; Watch.wake(ctx, "transition", true) {}; is_("three are", gps.asked, 1); gps.silent = 0
  }
  // the store version (WATCH_ASLEEP in src/config/release.ts): nothing of the app runs between trips
  val lost = "Recording didn’t start by itself | Once you’ve stopped safely, open Road Less Travelled to record or check automatic recording. | roadlesstravelled://track?action=start"
  fun asleep(f: () -> Unit) { Motion.drives = true; gps.asleep = true; gps.asked = 0; try { f() } finally { Motion.drives = false; gps.asleep = false; gps.starts = null } }
  fun trip(driving: Boolean = true): Boolean { var d = false; Watch.wakeForTrip(ctx, "zone", driving) { d = true }; Phone.run(); return d }
  case("asleep between trips: restarted, updated or opened, nothing starts and nothing shows") {
    asleep { want(); gps.starts = { error("nothing was to start") }
      for (why in listOf("boot", "app", "location")) { var d = false; Watch.wake(ctx, why, false) { d = true }; Phone.run(); is_("$why: done, and quiet", d to shown(), true to listOf<String>()) }
      is_("no service", LocationTaskService.isAnyPromoted, false) }
  }
  case("asleep, and a trip begins: the service comes up, once") {
    asleep { want(); gps.starts = { start(words("Checking for a trip…", "You’ve set off.", false)); true }; is_("done", trip(), true)
      is_("its notice", shown(), listOf("Checking for a trip… | You’ve set off. | $OPEN")); is_("noted", Motion.log.last(), "woke") }
  }
  case("asleep, and Android refuses the service: a drive is told of, a walk isn’t") {
    asleep { want(); gps.starts = { true }; is_("done", trip(false), true); is_("a walk: quiet", shown(), listOf<String>()); is_("noted", Motion.log.last(), "wake-failed"); trip(); is_("a drive", shown(), listOf(lost)) }
  }
  case("asleep with Location off, or paused: no start") {
    asleep { want(); Phone.location(false); gps.starts = { error("nothing was to start") }; is_("done", trip(), true); is_("says why", shown(), listOf(OFF_WAITING))
      Phone.location(true); gps.starts = { false }; is_("paused: done", trip(), true); is_("and quiet", shown(), listOf<String>()) }
  }
  case("asleep, recording or a trip paused: no service and no look at where they are, riding or walking; when that is over, both again") {
    asleep { want(); Motion.walks = true; Motion.looks = 0; var starts = 0; gps.starts = { starts++; false }
      fun both(): Int { var done = 0; Watch.maybeTrip(ctx, true, false, "transition") { done++ }; Watch.maybeTrip(ctx, false, true, "transition") { done++ }; Phone.run(); return done }
      Motion.until = System.currentTimeMillis() + 60_000; is_("let go of, both times", both(), 2); is_("nothing started, nothing looked at", starts to Motion.looks, 0 to 0)
      Motion.until = 8_640_000_000_000_000L; both(); is_("a trip left paused: nor then", starts to Motion.looks, 0 to 0)
      Motion.until = System.currentTimeMillis() - 1; is_("over: done", both(), 2); is_("a ride, and a walk after one look", starts to Motion.looks, 2 to 1); Motion.walks = false; Motion.until = 0L }
  }
  println(if (bad == 0) "PASS" else "$bad FAILED"); kotlin.system.exitProcess(if (bad == 0) 0 else 1)
}
