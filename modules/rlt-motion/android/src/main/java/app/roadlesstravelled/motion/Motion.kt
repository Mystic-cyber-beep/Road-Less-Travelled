package app.roadlesstravelled.motion

import android.Manifest
import android.annotation.SuppressLint
import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import androidx.core.content.ContextCompat
import com.google.android.gms.location.ActivityRecognition
import com.google.android.gms.location.ActivityTransition
import com.google.android.gms.location.ActivityTransitionRequest
import com.google.android.gms.location.DetectedActivity
import org.json.JSONArray
import org.json.JSONObject

/**
 * Activity transitions: Google Play services tells the app when the phone starts (or stops)
 * being in a vehicle or on foot, even while Android has closed the app. Android allows an app to
 * start its location service for a few seconds after such an event, which is how automatic
 * recording comes back after Samsung or Android shut the app down.
 *
 * Only the kind of movement and its time are kept (no position), on this phone, last 30 events.
 */
object Motion {
  const val TAG = "RltMotion"
  private const val PREFS = "rlt_motion"
  private const val KEY_ON = "on"
  private const val KEY_EVENTS = "events"
  const val ACTION_TRANSITIONS = "app.roadlesstravelled.motion.TRANSITIONS"
  /** Emulator test build only (see plugins/withMotionTestHook.js): simulate "driving started". */
  const val ACTION_TEST = "app.roadlesstravelled.motion.TEST"
  private const val REQUEST_CODE = 7311

  fun hasPermission(ctx: Context): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.Q ||
      ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED

  fun isOn(ctx: Context) = prefs(ctx).getBoolean(KEY_ON, false)

  private fun prefs(ctx: Context) = ctx.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  private fun pendingIntent(ctx: Context): PendingIntent {
    val intent = Intent(ctx, MotionReceiver::class.java).setAction(ACTION_TRANSITIONS)
    // Play services fills in the transition result, so the intent must be mutable
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0)
    return PendingIntent.getBroadcast(ctx.applicationContext, REQUEST_CODE, intent, flags)
  }

  private fun request(): ActivityTransitionRequest {
    val t = { a: Int, x: Int -> ActivityTransition.Builder().setActivityType(a).setActivityTransition(x).build() }
    val enter = ActivityTransition.ACTIVITY_TRANSITION_ENTER
    val exit = ActivityTransition.ACTIVITY_TRANSITION_EXIT
    return ActivityTransitionRequest(
      listOf(
        t(DetectedActivity.IN_VEHICLE, enter), t(DetectedActivity.IN_VEHICLE, exit),
        t(DetectedActivity.ON_BICYCLE, enter),
        t(DetectedActivity.WALKING, enter), t(DetectedActivity.WALKING, exit),
        t(DetectedActivity.RUNNING, enter),
        t(DetectedActivity.STILL, enter),
      )
    )
  }

  /** Ask Play services for transitions. Result: "ok", "no-permission" or "error: …". */
  @SuppressLint("MissingPermission")
  fun start(ctx: Context, onDone: (String) -> Unit) {
    prefs(ctx).edit().putBoolean(KEY_ON, true).apply()
    if (!hasPermission(ctx)) { onDone("no-permission"); return }
    try {
      ActivityRecognition.getClient(ctx.applicationContext)
        .requestActivityTransitionUpdates(request(), pendingIntent(ctx))
        .addOnSuccessListener { record(ctx, "registered", -1, -1); onDone("ok") }
        .addOnFailureListener { e -> Log.w(TAG, "transition request failed", e); onDone("error: ${e.javaClass.simpleName}") }
    } catch (e: Exception) {
      Log.w(TAG, "transition request failed", e)
      onDone("error: ${e.javaClass.simpleName}")
    }
  }

  @SuppressLint("MissingPermission")
  fun stop(ctx: Context) {
    prefs(ctx).edit().putBoolean(KEY_ON, false).apply()
    try {
      ActivityRecognition.getClient(ctx.applicationContext).removeActivityTransitionUpdates(pendingIntent(ctx))
    } catch (e: Exception) {
      Log.w(TAG, "remove transitions failed", e)
    }
  }

  fun activityName(a: Int) = when (a) {
    DetectedActivity.IN_VEHICLE -> "vehicle"
    DetectedActivity.ON_BICYCLE -> "bicycle"
    DetectedActivity.WALKING -> "walking"
    DetectedActivity.RUNNING -> "running"
    DetectedActivity.STILL -> "still"
    DetectedActivity.ON_FOOT -> "on-foot"
    else -> "other"
  }

  /** Keep a short local history: what happened and when, never where. */
  fun record(ctx: Context, what: String, activity: Int, transition: Int, extra: String? = null) {
    val p = prefs(ctx)
    val arr = try { JSONArray(p.getString(KEY_EVENTS, "[]")) } catch (e: Exception) { JSONArray() }
    val o = JSONObject().put("t", System.currentTimeMillis()).put("e", what)
    if (activity >= 0) o.put("a", activityName(activity))
    if (transition >= 0) o.put("x", if (transition == ActivityTransition.ACTIVITY_TRANSITION_ENTER) "enter" else "exit")
    if (extra != null) o.put("d", extra)
    arr.put(o)
    val keep = JSONArray()
    for (i in maxOf(0, arr.length() - 30) until arr.length()) keep.put(arr.get(i))
    p.edit().putString(KEY_EVENTS, keep.toString()).apply()
    Log.i(TAG, "[motion] $what ${if (activity >= 0) activityName(activity) else ""} ${extra ?: ""}")
  }

  fun events(ctx: Context): String = prefs(ctx).getString(KEY_EVENTS, "[]") ?: "[]"

  /**
   * Android's own record of why it ended this app (Android 11 and later): when, and one fixed word.
   * Reasons that don't say anything certain are left as "other".
   */
  fun exits(ctx: Context): String {
    val out = JSONArray()
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return out.toString()
    try {
      val am = ctx.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
      for (x in am.getHistoricalProcessExitReasons(ctx.packageName, 0, 10)) {
        val word = when (x.reason) {
          ApplicationExitInfo.REASON_LOW_MEMORY -> "memory"
          ApplicationExitInfo.REASON_USER_REQUESTED, ApplicationExitInfo.REASON_USER_STOPPED -> "user"
          ApplicationExitInfo.REASON_CRASH, ApplicationExitInfo.REASON_CRASH_NATIVE, ApplicationExitInfo.REASON_ANR -> "crash"
          ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE -> "busy"
          ApplicationExitInfo.REASON_PERMISSION_CHANGE -> "permission"
          16 -> "updated" // REASON_PACKAGE_UPDATED, Android 14 and later
          else -> "other"
        }
        out.put(JSONObject().put("t", x.timestamp).put("r", word))
      }
    } catch (e: Exception) {
      Log.w(TAG, "exit reasons unavailable", e)
    }
    return out.toString()
  }
}
