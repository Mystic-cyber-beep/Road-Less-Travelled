package app.roadlesstravelled.motion

import android.Manifest
import android.annotation.SuppressLint
import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorManager
import android.hardware.TriggerEvent
import android.hardware.TriggerEventListener
import android.os.Build
import android.os.SystemClock
import android.util.Log
import androidx.core.content.ContextCompat
import com.google.android.gms.location.ActivityRecognition
import com.google.android.gms.location.ActivityTransition
import com.google.android.gms.location.ActivityTransitionRequest
import com.google.android.gms.location.CurrentLocationRequest
import com.google.android.gms.location.DetectedActivity
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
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

  // ── the store version: nothing runs between trips (src/config/release.ts, WATCH_ASLEEP)
  private const val KEY_WALKS = "asleepWalks"
  private const val KEY_UNTIL = "asleepUntil"
  private const val KEY_DRIVES = "asleepDrives"
  /** ASLEEP in src/core/asleep.ts */
  private const val LEFT_M = 40f
  private const val EXACT_M = 60f
  /** Which trips the app is to be woken for, and not before when: paused until then, or for as long as a trip is left paused. */
  fun asleepFor(ctx: Context, drives: Boolean, walks: Boolean, until: Long) = prefs(ctx).edit().putBoolean(KEY_DRIVES, drives).putBoolean(KEY_WALKS, walks).putLong(KEY_UNTIL, until).apply()
  fun asleepUntil(ctx: Context) = prefs(ctx).getLong(KEY_UNTIL, 0L)
  fun wantsDrives(ctx: Context) = prefs(ctx).getBoolean(KEY_DRIVES, false)
  fun wantsWalks(ctx: Context) = prefs(ctx).getBoolean(KEY_WALKS, false)

  /**
   * "Walking" is said indoors too. One rough look (no service, no GPS), kept nowhere: have they left the place they stopped?
   * Five seconds at most, because Android allows a service to start only for a few seconds after it has spoken.
   */
  @SuppressLint("MissingPermission")
  fun hasLeft(ctx: Context, done: (Boolean) -> Unit) {
    try {
      LocationServices.getFusedLocationProviderClient(ctx.applicationContext)
        .getCurrentLocation(CurrentLocationRequest.Builder().setPriority(Priority.PRIORITY_BALANCED_POWER_ACCURACY).setMaxUpdateAgeMillis(15_000).setDurationMillis(5_000).build(), null)
        .addOnSuccessListener { l ->
          val m = if (l == null || !l.hasAccuracy() || l.accuracy > EXACT_M) null
          else Class.forName("expo.modules.location.taskConsumers.GeofencingTaskConsumer").getMethod("metresFrom", android.location.Location::class.java).invoke(null, l) as Float?
          done(m != null && m - l.accuracy > LEFT_M)
        }
        .addOnFailureListener { done(false) }
    } catch (e: Exception) {
      Log.w(TAG, "could not look where they are", e)
      done(false)
    }
  }

  // ── closer looks after a hint of movement, while the quiet watch runs (src/core/departure.ts decides what they mean)
  private const val KEY_QUICK = "quick"
  /** The phone's own end to a run of closer looks, whatever the app does (QUICK.max in departure.ts). */
  private const val QUICK_MS = 120_000L
  /** FOOT.gpsRest in onFoot.ts */
  private const val FOOT_GPS_REST = 5 * 60_000L
  private var armed = false
  private var since = 0L
  private var vehicle = false
  private var gps = false
  private var footGpsAt = 0L
  private var rest = 0L
  /** Until then (this clock runs while the phone sleeps) the sensor is still asked, but what it says brings no looks. */
  private var restUntil = 0L
  /** When a run of closer looks is over, whether or not the phone gave any look to end it by. */
  private var runUntil = 0L
  /** The brake: how often the sensor has spoken in this minute and this hour with nothing to come of it. */
  private const val MINUTE = 60_000L
  private const val PER_MINUTE = 12
  private const val PER_HOUR = 400
  private var minute = 0L
  private var hour = 0L
  private var inMinute = 0
  private var inHour = 0
  private var listener: TriggerEventListener? = null
  /** Emulator test build only (MotionReceiver): stands in for the sensor a pretend phone hasn't got. */
  private var pretend = false

  /** On: wait for the phone to say it is moving. Off (recording, paused, turned off): wait for nothing. */
  fun quickLooks(ctx: Context, on: Boolean): String {
    prefs(ctx).edit().putBoolean(KEY_QUICK, on).apply()
    if (on) return arm(ctx)
    val sensors = ctx.applicationContext.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
    val sensor = sensors?.getDefaultSensor(Sensor.TYPE_SIGNIFICANT_MOTION)
    synchronized(this) {
      if (armed && sensor != null) listener?.let { sensors.cancelTriggerSensor(it, sensor) }
      armed = false
      since = 0L
    }
    calm()
    synchronized(this) { restUntil = 0L; inMinute = 0; inHour = 0 }
    return "off"
  }

  /**
   * The significant-motion sensor: runs in the phone's low-power chip, needs no permission, wakes the phone once when
   * it is carried or driven off, and then has to be asked again. That is done the moment it has spoken: a timer would stop
   * with the phone's sleep, and leave it unasked for as long as it sleeps.
   */
  fun arm(ctx: Context): String {
    val app = ctx.applicationContext
    if (!prefs(app).getBoolean(KEY_QUICK, false)) return "off"
    if (ContextCompat.checkSelfPermission(app, Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) return "no-location" // nothing could come of it
    if (pretend) return synchronized(this) { armed = true; "ok" }
    val sensors = app.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
    val sensor = sensors?.getDefaultSensor(Sensor.TYPE_SIGNIFICANT_MOTION)
    if (sensors == null || sensor == null) { noteSensor(app, "no-sensor"); return "no-sensor" }
    return synchronized(this) {
      if (armed) return@synchronized "ok"
      val l = listener ?: object : TriggerEventListener() {
        override fun onTrigger(event: TriggerEvent?) {
          fired(app)
        }
      }.also { listener = it }
      armed = try { sensors.requestTriggerSensor(l, sensor) } catch (e: RuntimeException) { false }
      if (armed) "ok" else { noteSensor(app, "refused"); "refused" }
    }
  }

  /**
   * Asked again, unless it speaks far more often than a person moves: a sensor that answers at once must not go round and
   * round. Then the app's next slow look asks, or the next run of closer looks once the minute or the hour is over.
   */
  private fun again(app: Context) {
    val now = SystemClock.elapsedRealtime()
    val enough = synchronized(this) { (inMinute > PER_MINUTE && minute == now / MINUTE) || (inHour > PER_HOUR && hour == now / HOUR) }
    if (enough) noteSensor(app, "enough") else arm(app)
  }

  private fun fired(app: Context) {
    val now = SystemClock.elapsedRealtime()
    synchronized(this) {
      armed = false
      if (minute != now / MINUTE) { minute = now / MINUTE; inMinute = 0 }
      if (hour != now / HOUR) { hour = now / HOUR; inHour = 0 }
      inMinute++; inHour++
    }
    again(app)
    countSensor(app)
    if (synchronized(this) { since != 0L && now <= runUntil }) { noteSensor(app, "during"); return } // looking closely already
    if (synchronized(this) { now < restUntil }) { noteSensor(app, "resting"); return }
    noteSensor(app, "fired")
    hint(app, false)
  }

  /** Emulator test build only: `there` gives the pretend phone a sensor; otherwise that sensor fires, if it was asked to. */
  fun pretend(ctx: Context, there: Boolean) {
    val app = ctx.applicationContext
    if (there) { pretend = true; arm(app) } else if (synchronized(this) { armed }) fired(app) else noteSensor(app, "not-asked")
  }

  // ── what the sensor did, for the problem report: the last 20 of a few fixed words, and when. Never where
  private const val KEY_SENSOR = "sensor"
  private const val KEEP_SENSOR = 20

  /** The same word again soon after is counted with the one before, so a busy hour doesn't push the rest out. That there is no such sensor is said once. */
  private fun noteSensor(ctx: Context, what: String) = synchronized(KEY_SENSOR) {
    try {
      val p = prefs(ctx)
      val all = JSONArray(p.getString(KEY_SENSOR, "[]"))
      val now = System.currentTimeMillis()
      val last = (all.length() - 1 downTo 0).map { all.getJSONObject(it) }.firstOrNull { it.optString("e") == what }
      if (last != null && what == "no-sensor") return@synchronized
      if (last != null && now - last.optLong("u", last.optLong("t")) in 0L..MINUTE && now - last.optLong("t") <= 5 * MINUTE)
        last.put("u", now).put("n", last.optInt("n", 1) + 1)
      else all.put(JSONObject().put("t", now).put("e", what))
      val keep = JSONArray()
      for (i in maxOf(0, all.length() - KEEP_SENSOR) until all.length()) keep.put(all.get(i))
      p.edit().putString(KEY_SENSOR, keep.toString()).apply()
    } catch (e: Exception) { Log.w(TAG, "sensor note failed", e) }
  }

  /** How often it spoke, hour by hour ("hour:times", the last 24): what a real day costs. */
  private const val KEY_HOURS = "sensorHours"
  private const val HOUR = 3_600_000L
  private fun hours(ctx: Context): List<Pair<Long, Int>> {
    val h = System.currentTimeMillis() / HOUR
    return (prefs(ctx).getString(KEY_HOURS, "") ?: "").split(",").mapNotNull { x ->
      val (a, n) = x.split(":").takeIf { it.size == 2 } ?: return@mapNotNull null
      (a.toLongOrNull() ?: 0L) to (n.toIntOrNull() ?: 0)
    }.filter { it.first in h - 23..h }
  }
  private fun countSensor(ctx: Context) = synchronized(KEY_SENSOR) {
    val h = System.currentTimeMillis() / HOUR
    val all = hours(ctx).toMap().toMutableMap()
    all[h] = (all[h] ?: 0) + 1
    prefs(ctx).edit().putString(KEY_HOURS, all.entries.joinToString(",") { "${it.key}:${it.value}" }).apply()
  }
  fun sensorDay(ctx: Context): String = hours(ctx).map { it.second }.let { JSONObject().put("n", it.sum()).put("most", it.maxOrNull() ?: 0).toString() }

  fun sensorLog(ctx: Context): String = prefs(ctx).getString(KEY_SENSOR, "[]") ?: "[]"

  /**
   * The phone is moving. Look more closely for a short while, with GPS only when it says "in a vehicle", or for someone
   * `onFoot` who may have left (a walker goes from one house's Wi-Fi to the next; between them only GPS knows where).
   */
  fun hint(ctx: Context, inVehicle: Boolean, onFoot: Boolean = false) {
    val app = ctx.applicationContext
    if (!prefs(app).getBoolean(KEY_QUICK, false)) return
    // a run nothing has ended (no look came): over by now
    if (synchronized(this) { since != 0L && SystemClock.elapsedRealtime() > runUntil }) { calm(); synchronized(this) { since = 0L } }
    synchronized(this) { if (since != 0L && (vehicle || (!inVehicle && (!onFoot || gps)))) return }
    val done = Runnable {
      synchronized(Motion) { since = 0L; if (rest > 0L) restUntil = SystemClock.elapsedRealtime() + rest; rest = 0L }
      again(app)
    }
    val began = System.currentTimeMillis()
    val ok = try {
      consumer().getMethod("quickLooks", java.lang.Long.TYPE, java.lang.Boolean.TYPE, Runnable::class.java)
        .invoke(null, QUICK_MS, inVehicle || onFoot, done) as Boolean
    } catch (e: Throwable) {
      Log.w(TAG, "closer looks failed", e)
      false
    }
    noteSensor(app, if (ok) "looks" else "no-looks")
    if (ok) synchronized(this) { runUntil = SystemClock.elapsedRealtime() + QUICK_MS; since = began; vehicle = inVehicle; gps = inVehicle || onFoot }
    else { synchronized(this) { restUntil = SystemClock.elapsedRealtime() + 60_000 }; again(app) } // not watching just now
    Log.i(TAG, "[motion] ${if (inVehicle) "vehicle" else if (onFoot) "on foot" else "moving"}: closer looks ${if (ok) "on" else "not possible"}")
  }

  /** Android says "walking": GPS straight away, but not again and again on a day spent on their feet. */
  fun walking(ctx: Context) {
    val now = SystemClock.elapsedRealtime()
    val gpsNow = Steps.on && synchronized(this) { (footGpsAt == 0L || now - footGpsAt >= FOOT_GPS_REST).also { if (it) footGpsAt = now } }
    hint(ctx, false, gpsNow)
  }

  fun quickNow(): String = synchronized(this) { if (since == 0L) "null" else JSONObject().put("since", since).put("vehicle", vehicle).put("gps", gps).toString() }

  /** Back to the slow looks; that the phone moves counts again after `restMs`. */
  fun calm(restMs: Long = 0L) {
    synchronized(this) { rest = if (since != 0L) restMs else 0L }
    try { consumer().getMethod("endQuickLooks").invoke(null) } catch (e: Throwable) { Log.w(TAG, "could not end closer looks", e) }
  }

  private fun consumer() = Class.forName("expo.modules.location.taskConsumers.LocationTaskConsumer")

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
