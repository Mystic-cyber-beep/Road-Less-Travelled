package app.roadlesstravelled.motion

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.util.Log
import com.google.android.gms.location.ActivityTransition
import com.google.android.gms.location.ActivityTransitionResult
import com.google.android.gms.location.DetectedActivity

/**
 * Woken by Google Play services when the phone starts moving in a vehicle or on foot, and by the
 * phone restarting or the app updating. Android lets the app start its location service for a
 * few seconds after these events, so this brings back the quiet watcher (and its notification),
 * which then notices the departure and starts recording exactly as it does when it never stopped.
 * Nothing is recorded here, and no position is invented: only real location fixes make a journey.
 */
class MotionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val ctx = context.applicationContext
    when (intent.action) {
      Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED -> {
        // without "Physical activity" too: Android allows the watch to start again now, and nothing later would bring it back
        if (!Motion.isOn(ctx) && !Watch.wanted(ctx)) return
        Watch.begin(ctx)
        Motion.record(ctx, if (intent.action == Intent.ACTION_BOOT_COMPLETED) "boot" else "updated", -1, -1)
        // transition requests don't survive a restart or an update: ask again, and bring the
        // watcher back now, while Android allows it
        val pending = goAsync()
        if (!Motion.isOn(ctx)) { Watch.wake(ctx, "boot", false) { pending.finish() }; return }
        Motion.start(ctx) { result ->
          if (result != "ok") Motion.record(ctx, "register-failed", -1, -1, result)
          Watch.wake(ctx, "boot", false) { pending.finish() }
        }
      }
      Motion.ACTION_TEST -> {
        if (!testHookEnabled(ctx)) { Log.w(Motion.TAG, "test event ignored: not a test build"); return }
        if (intent.hasExtra("steps")) { Steps.pretend(intent.getIntExtra("steps", 0)); return } // a pretend phone has no step counter
        if (intent.hasExtra("forget")) { Watch.forget(ctx); return }
        if (intent.hasExtra("sensor")) { Motion.pretend(ctx, intent.getIntExtra("sensor", 0) == 0); return } // nor a movement sensor: 0 gives it one, 1 has it fire
        val a = intent.getIntExtra("activity", DetectedActivity.IN_VEHICLE)
        Motion.record(ctx, "transition", a, ActivityTransition.ACTIVITY_TRANSITION_ENTER, "simulated (test build)")
        if (Motion.isOn(ctx) && Watch.sleeps(ctx)) wakeForTrip(ctx, a == DetectedActivity.IN_VEHICLE, a == DetectedActivity.WALKING, "test")
        else if (Motion.isOn(ctx)) {
          val pending = goAsync()
          Watch.begin(ctx)
          Watch.wake(ctx, "test", a == DetectedActivity.IN_VEHICLE) { pending.finish() }
          if (a == DetectedActivity.WALKING) Motion.walking(ctx) else Motion.hint(ctx, a == DetectedActivity.IN_VEHICLE)
        }
      }
      else -> {
        if (!ActivityTransitionResult.hasResult(intent)) return
        val result = ActivityTransitionResult.extractResult(intent) ?: return
        var moving = false
        var riding = false
        var driving = false
        var still = false
        var walking = false
        for (ev in result.transitionEvents) {
          Motion.record(ctx, "transition", ev.activityType, ev.transitionType)
          if (ev.transitionType == ActivityTransition.ACTIVITY_TRANSITION_ENTER &&
            ev.activityType in setOf(DetectedActivity.IN_VEHICLE, DetectedActivity.ON_BICYCLE, DetectedActivity.WALKING, DetectedActivity.RUNNING)
          ) {
            moving = true
            if (ev.activityType == DetectedActivity.IN_VEHICLE) driving = true
            if (ev.activityType == DetectedActivity.WALKING || ev.activityType == DetectedActivity.RUNNING) walking = true
            if (ev.activityType == DetectedActivity.IN_VEHICLE || ev.activityType == DetectedActivity.ON_BICYCLE) riding = true
          }
          if (ev.transitionType == ActivityTransition.ACTIVITY_TRANSITION_ENTER && ev.activityType == DetectedActivity.STILL) still = true
        }
        if (Motion.isOn(ctx) && Watch.sleeps(ctx)) { wakeForTrip(ctx, driving, walking, "transition"); return }
        // put down after a busy hour, when the sensor may have been left unasked (Motion.again): a phone lying still gives no look to ask it again
        if (still && Motion.isOn(ctx)) Motion.arm(ctx)
        if (moving && Motion.isOn(ctx)) {
          val pending = goAsync()
          Watch.begin(ctx)
          Watch.wake(ctx, "transition", driving) { pending.finish() }
          if (riding) Motion.hint(ctx, true) else Motion.walking(ctx) // already watching: look more closely now, not in a minute
        }
      }
    }
  }

  /**
   * The store version, asleep between trips: is this one? A vehicle is; somebody walking only once they are away from where they
   * stopped. Otherwise nothing starts, and leaving the zone will tell. A zone the phone has forgotten is asked for again.
   */
  private fun wakeForTrip(ctx: Context, vehicle: Boolean, walking: Boolean, why: String) {
    try { Class.forName("expo.modules.location.taskConsumers.GeofencingTaskConsumer").getMethod("putBack").invoke(null) } catch (e: Throwable) { Log.w(Motion.TAG, "zones not asked for again", e) }
    val ride = vehicle && Motion.wantsDrives(ctx)
    if (!ride && !(walking && Motion.wantsWalks(ctx))) return
    val pending = goAsync()
    if (ride) Watch.wakeForTrip(ctx, why, true) { pending.finish() }
    else Motion.hasLeft(ctx) { left -> if (left) Watch.wakeForTrip(ctx, why, false) { pending.finish() } else pending.finish() }
  }

  private fun testHookEnabled(ctx: Context): Boolean = try {
    val ai = ctx.packageManager.getApplicationInfo(ctx.packageName, PackageManager.GET_META_DATA)
    ai.metaData?.get("app.roadlesstravelled.MOTION_TEST_HOOK")?.toString() == "true" // Android reads "true" as a boolean
  } catch (e: Exception) { false }
}
