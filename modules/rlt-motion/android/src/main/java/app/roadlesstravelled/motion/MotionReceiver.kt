package app.roadlesstravelled.motion

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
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
        if (!Motion.isOn(ctx)) return
        Motion.record(ctx, if (intent.action == Intent.ACTION_BOOT_COMPLETED) "boot" else "updated", -1, -1)
        // transition requests don't survive a restart or an update: ask again, and bring the
        // watcher back now, while Android allows it
        val pending = goAsync()
        Motion.start(ctx) { result ->
          if (result != "ok") Motion.record(ctx, "register-failed", -1, -1, result)
          // the store version: the zone is put back as the tasks are restored, and nothing is started
          if (sleeps(ctx)) pending.finish() else wake(ctx, "boot") { pending.finish() }
        }
      }
      Motion.ACTION_TEST -> {
        if (!testHookEnabled(ctx)) { Log.w(Motion.TAG, "test event ignored: not a test build"); return }
        if (intent.hasExtra("steps")) { Steps.pretend(intent.getIntExtra("steps", 0)); return } // a pretend phone has no step counter
        if (intent.hasExtra("sensor")) { Motion.pretend(ctx, intent.getIntExtra("sensor", 0) == 0); return } // nor a movement sensor: 0 gives it one, 1 has it fire
        val a = intent.getIntExtra("activity", DetectedActivity.IN_VEHICLE)
        Motion.record(ctx, "transition", a, ActivityTransition.ACTIVITY_TRANSITION_ENTER, "simulated (test build)")
        if (Motion.isOn(ctx) && sleeps(ctx)) wakeForTrip(ctx, a == DetectedActivity.IN_VEHICLE, a == DetectedActivity.WALKING, "test")
        else if (Motion.isOn(ctx)) {
          val pending = goAsync()
          wake(ctx, "test") { pending.finish() }
          if (a == DetectedActivity.WALKING) Motion.walking(ctx) else Motion.hint(ctx, a == DetectedActivity.IN_VEHICLE)
        }
      }
      else -> {
        if (!ActivityTransitionResult.hasResult(intent)) return
        val result = ActivityTransitionResult.extractResult(intent) ?: return
        var moving = false
        var riding = false
        var still = false
        var vehicle = false
        var walking = false
        for (ev in result.transitionEvents) {
          Motion.record(ctx, "transition", ev.activityType, ev.transitionType)
          if (ev.transitionType == ActivityTransition.ACTIVITY_TRANSITION_ENTER &&
            ev.activityType in setOf(DetectedActivity.IN_VEHICLE, DetectedActivity.ON_BICYCLE, DetectedActivity.WALKING, DetectedActivity.RUNNING)
          ) {
            moving = true
            if (ev.activityType == DetectedActivity.IN_VEHICLE) vehicle = true
            if (ev.activityType == DetectedActivity.WALKING || ev.activityType == DetectedActivity.RUNNING) walking = true
            if (ev.activityType == DetectedActivity.IN_VEHICLE || ev.activityType == DetectedActivity.ON_BICYCLE) riding = true
          }
          if (ev.transitionType == ActivityTransition.ACTIVITY_TRANSITION_ENTER && ev.activityType == DetectedActivity.STILL) still = true
        }
        if (Motion.isOn(ctx) && sleeps(ctx)) { wakeForTrip(ctx, vehicle, walking, "transition"); return }
        // put down after a busy hour, when the sensor may have been left unasked (Motion.again): a phone lying still gives no look to ask it again
        if (still && Motion.isOn(ctx)) Motion.arm(ctx)
        if (moving && Motion.isOn(ctx)) {
          val pending = goAsync()
          wake(ctx, "transition") { pending.finish() }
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
    if (ride) start(ctx, why) { pending.finish() }
    else Motion.hasLeft(ctx) { left -> if (left) start(ctx, why) { pending.finish() } else pending.finish() }
  }

  private fun start(ctx: Context, why: String, done: () -> Unit) {
    try {
      // false: paused, or a trip has begun meanwhile
      if (Class.forName("expo.modules.location.taskConsumers.LocationTaskConsumer").getMethod("wakeForTrip").invoke(null) != true) { done(); return }
      Handler(Looper.getMainLooper()).postDelayed({
        try {
          if (serviceRunning() == false) Motion.record(ctx, "wake-failed", -1, -1, "refused") else Motion.record(ctx, "woke", -1, -1, why)
        } finally { done() }
      }, 2000)
    } catch (e: Throwable) {
      Log.w(Motion.TAG, "could not wake for a trip", e)
      Motion.record(ctx, "wake-failed", -1, -1, e.javaClass.simpleName)
      done()
    }
  }

  /** Does the app sleep between trips? Its tasks are restored first, in case this process has only just started. */
  private fun sleeps(ctx: Context): Boolean = (Motion.wantsDrives(ctx) || Motion.wantsWalks(ctx)) && try {
    Class.forName("expo.modules.taskmanager.TaskService").getConstructor(Context::class.java).newInstance(ctx)
    Class.forName("expo.modules.location.taskConsumers.LocationTaskConsumer").getMethod("sleeps").invoke(null) as Boolean
  } catch (e: Throwable) { Log.w(Motion.TAG, "tasks not restored", e); false }

  /**
   * The movement sensor is asked again as well: a request to it dies with the app's process, and after a restart or an
   * update nothing else would ask before the app is opened. (Not when it isn't wanted: paused, turned off, recording.)
   * Restore the app's location tasks in this process, then start the watcher's service. Whether Android
   * allowed it is only known a moment later, so what is written down is what then turned out to be true.
   */
  private fun wake(ctx: Context, why: String, done: () -> Unit) {
    Motion.arm(ctx)
    try {
      if (serviceRunning() == true) { Log.i(Motion.TAG, "[motion] already watching ($why)"); done(); return }
      // expo-task-manager and expo-location are prebuilt libraries in this app, so they are
      // reached at run time: TaskService restores the registered location tasks if this process
      // has just started; promoteFromBackgroundEvent (our patch to expo-location) starts the
      // watcher's foreground service while Android allows it.
      Class.forName("expo.modules.taskmanager.TaskService").getConstructor(Context::class.java).newInstance(ctx)
      Class.forName("expo.modules.location.taskConsumers.LocationTaskConsumer").getMethod("promoteFromBackgroundEvent").invoke(null)
      Handler(Looper.getMainLooper()).postDelayed({
        try {
          if (serviceRunning() == false) Motion.record(ctx, "wake-failed", -1, -1, "refused") else Motion.record(ctx, "woke", -1, -1, why)
        } finally { done() }
      }, 3000)
    } catch (e: Throwable) {
      val cause = (e as? java.lang.reflect.InvocationTargetException)?.targetException ?: e
      Log.w(Motion.TAG, "could not wake the location watcher", cause)
      Motion.record(ctx, "wake-failed", -1, -1, cause.javaClass.simpleName)
      done()
    }
  }

  /** Is the location service in front right now (our patch to expo-location keeps this)? Null if it can't be told. */
  private fun serviceRunning(): Boolean? = try {
    val companion = Class.forName("expo.modules.location.services.LocationTaskService").getField("Companion").get(null)!!
    companion.javaClass.getMethod("isAnyPromoted").invoke(companion) as Boolean
  } catch (e: Throwable) { null }

  private fun testHookEnabled(ctx: Context): Boolean = try {
    val ai = ctx.packageManager.getApplicationInfo(ctx.packageName, PackageManager.GET_META_DATA)
    ai.metaData?.get("app.roadlesstravelled.MOTION_TEST_HOOK")?.toString() == "true" // Android reads "true" as a boolean
  } catch (e: Exception) { false }
}
