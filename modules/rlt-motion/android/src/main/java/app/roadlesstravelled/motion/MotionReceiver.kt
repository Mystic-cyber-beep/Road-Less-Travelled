package app.roadlesstravelled.motion

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.util.Log
import com.google.android.gms.location.ActivityTransition
import com.google.android.gms.location.ActivityTransitionResult
import com.google.android.gms.location.DetectedActivity
import expo.modules.location.taskConsumers.LocationTaskConsumer
import expo.modules.taskmanager.TaskService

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
          wake(ctx, "boot")
          pending.finish()
        }
      }
      Motion.ACTION_TEST -> {
        if (!testHookEnabled(ctx)) { Log.w(Motion.TAG, "test event ignored: not a test build"); return }
        val a = intent.getIntExtra("activity", DetectedActivity.IN_VEHICLE)
        Motion.record(ctx, "transition", a, ActivityTransition.ACTIVITY_TRANSITION_ENTER, "simulated (test build)")
        if (Motion.isOn(ctx)) wake(ctx, "test")
      }
      else -> {
        if (!ActivityTransitionResult.hasResult(intent)) return
        val result = ActivityTransitionResult.extractResult(intent) ?: return
        var moving = false
        for (ev in result.transitionEvents) {
          Motion.record(ctx, "transition", ev.activityType, ev.transitionType)
          if (ev.transitionType == ActivityTransition.ACTIVITY_TRANSITION_ENTER &&
            ev.activityType in setOf(DetectedActivity.IN_VEHICLE, DetectedActivity.ON_BICYCLE, DetectedActivity.WALKING, DetectedActivity.RUNNING)
          ) moving = true
        }
        if (moving && Motion.isOn(ctx)) wake(ctx, "transition")
      }
    }
  }

  /** Restore the app's location tasks in this process, then start the watcher's service. */
  private fun wake(ctx: Context, why: String) {
    try {
      TaskService(ctx) // restores the registered location tasks if this process has just started
      LocationTaskConsumer.promoteFromBackgroundEvent()
      Motion.record(ctx, "woke", -1, -1, why)
    } catch (e: Exception) {
      Log.w(Motion.TAG, "could not wake the location watcher", e)
      Motion.record(ctx, "wake-failed", -1, -1, e.javaClass.simpleName)
    }
  }

  private fun testHookEnabled(ctx: Context): Boolean = try {
    val ai = ctx.packageManager.getApplicationInfo(ctx.packageName, PackageManager.GET_META_DATA)
    ai.metaData?.getString("app.roadlesstravelled.MOTION_TEST_HOOK") == "true"
  } catch (e: Exception) { false }
}
