package app.roadlesstravelled.motion

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.Log
import androidx.core.content.ContextCompat

/**
 * Is the quiet watch for the next drive really running, and can the phone give it any positions?
 *
 * The phone's Location switch: Android only tells an app that is running (since Android 11 the broadcast is marked
 * "registered only", and before that Android 8 stopped it reaching a closed app). So it is listened to while this process
 * lives, which the watch's own service sees to, and a job asks Android to start it when the setting itself changes, for a
 * phone that has closed the app. Nothing here knows or keeps a place.
 *
 * One quiet notice at a time, always with the same name, so a later one takes the earlier one's place:
 *   Location is off                     once until it is on again, then gone by itself
 *   Recording didn't start by itself    once for a drive, gone after two hours
 */
object Watch {
  /** PROMPT_ID in src/services/autoTrack.ts, and the number expo-notifications gives its own: the app can take it away. */
  private const val NAME = "rlt-drive-prompt"
  private const val NUMBER = 0
  /** MISSED in src/services/notices.ts */
  private const val CHANNEL = "missed"
  private const val QUIET_GAP = 30 * 60_000L
  private const val GONE_AFTER = 2 * 3_600_000L
  /** Switched off and straight back on is nobody's business. */
  private const val SETTLE = 5_000L
  private const val JOB = 73_110

  private val main = Handler(Looper.getMainLooper())
  private var listening = false
  private fun prefs(ctx: Context) = ctx.applicationContext.getSharedPreferences("rlt_watch", Context.MODE_PRIVATE)

  /** What the person has switched on, as the app last said. `until`: paused until then. `say`: they want to be told of a missed drive. */
  @Synchronized
  fun want(ctx: Context, drives: Boolean, walks: Boolean, until: Long, say: Boolean) {
    val p = prefs(ctx)
    val same = p.contains("drives") && p.getBoolean("drives", false) == drives && p.getBoolean("walks", false) == walks &&
      p.getLong("until", 0L) == until && p.getBoolean("say", true) == say
    if (!same) p.edit().putBoolean("drives", drives).putBoolean("walks", walks).putLong("until", until).putBoolean("say", say).apply()
    if (!same || !listening) begin(ctx) else look(ctx)
  }

  fun wanted(ctx: Context) = prefs(ctx).let { it.getBoolean("drives", false) || it.getBoolean("walks", false) }
  private fun active(ctx: Context) = wanted(ctx) && System.currentTimeMillis() >= prefs(ctx).getLong("until", 0L)

  fun locationOn(ctx: Context): Boolean = try {
    val m = ctx.getSystemService(Context.LOCATION_SERVICE) as LocationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) m.isLocationEnabled
    else m.isProviderEnabled(LocationManager.GPS_PROVIDER) || m.isProviderEnabled(LocationManager.NETWORK_PROVIDER)
  } catch (e: RuntimeException) { true } // not known: nothing is claimed

  /** In every process of the app that can say so: listen for the switch, and look at it now. */
  @Synchronized
  fun begin(ctx: Context, job: Boolean = true) {
    val app = ctx.applicationContext
    if (wanted(app)) {
      if (!listening) {
        try {
          ContextCompat.registerReceiver(app, object : BroadcastReceiver() {
            override fun onReceive(c: Context, i: Intent) { look(app) }
          }, IntentFilter(LocationManager.MODE_CHANGED_ACTION).apply { addAction(LocationManager.PROVIDERS_CHANGED_ACTION) }, ContextCompat.RECEIVER_NOT_EXPORTED)
          listening = true
        } catch (e: RuntimeException) { Log.w(Motion.TAG, "cannot listen for the Location switch", e) }
      }
      if (job) askForJob(app) // (asked for while it runs, Android would stop it)
    } else try {
      (app.getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler).cancel(JOB)
    } catch (e: RuntimeException) { Log.w(Motion.TAG, "could not cancel the job", e) }
    look(app)
  }

  /** Called by the watch's own service as it starts (our patch to expo-location), perhaps in a process with nothing else in it. */
  @JvmStatic
  fun serviceStarted(ctx: Context) = begin(ctx)

  /** Android starts the app for a moment when the Location setting changes. Once each time it is asked. */
  fun askForJob(ctx: Context) {
    try {
      val setting = Settings.Secure.getUriFor("location_mode") // LOCATION_MODE: an old name, and still the one Android writes
      val job = JobInfo.Builder(JOB, ComponentName(ctx, WatchJob::class.java))
        .addTriggerContentUri(JobInfo.TriggerContentUri(setting, 0))
        .setTriggerContentUpdateDelay(1_000L)
        .setTriggerContentMaxDelay(10_000L)
        .build()
      (ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler).schedule(job)
    } catch (e: RuntimeException) { Log.w(Motion.TAG, "could not ask for the Location job", e) }
  }

  /** Is the phone's Location on, and does what is being said agree with it? */
  @Synchronized
  fun look(ctx: Context) {
    val app = ctx.applicationContext
    val p = prefs(app)
    val on = locationOn(app)
    val wasOff = p.getBoolean("off", false)
    if (!on && active(app)) {
      if (!wasOff) { p.edit().putBoolean("off", true).putBoolean("said", false).apply(); Motion.record(app, "location-off", -1, -1) }
      main.removeCallbacks(tell)
      telling = app
      main.postDelayed(tell, SETTLE)
      return
    }
    main.removeCallbacks(tell)
    service("insteadOfWaiting", null)
    if (!wasOff) return
    p.edit().putBoolean("off", false).putBoolean("said", false).apply()
    clear(app)
    if (!on) return // paused or switched off meanwhile: nothing more to say
    Motion.record(app, "location-on", -1, -1)
    if (active(app)) carryOn(app)
  }

  private var telling: Context? = null
  private val tell = Runnable { telling?.let { sayOff(it) } }

  @Synchronized
  private fun sayOff(ctx: Context) {
    if (locationOn(ctx) || !active(ctx)) return look(ctx)
    val p = prefs(ctx)
    val say = p.getBoolean("say", true)
    val what = if (!p.getBoolean("walks", false)) "drives" else if (p.getBoolean("drives", false)) "drives and walks" else "walks"
    val title = "Location is off"
    val body = "So $what can’t be recorded. Tap to turn it on."
    if (say) channel(ctx)
    // the quiet notice is there already, and would be wrong: it says this instead. Else one of its own
    val carried = service("insteadOfWaiting", Bundle().apply {
      putString("title", title); putString("body", body); putString("opens", Settings.ACTION_LOCATION_SOURCE_SETTINGS)
      if (say) putString("channel", CHANNEL)
      putBoolean("aloud", say && !p.getBoolean("said", false))
    }) == true
    if (carried) clear(ctx)
    else if (say && !p.getBoolean("said", false)) post(ctx, title, body, Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS), 0L)
    if (say) p.edit().putBoolean("said", true).apply()
    Log.i(Motion.TAG, "[watch] location is off: ${if (carried) "the quiet notice says so" else if (say) "said" else "not to be said"}")
  }

  /** Location is back. A service still in front only has to ask for positions again; one that is gone is tried again. */
  private fun carryOn(ctx: Context) {
    if (running() == true) askAgain() else wake(ctx, "location", false) {}
  }
  private fun askAgain() {
    for (c in listOf("LocationTaskConsumer", "GeofencingTaskConsumer")) try {
      Class.forName("expo.modules.location.taskConsumers.$c").getMethod("askAgain").invoke(null)
    } catch (e: Throwable) { Log.w(Motion.TAG, "could not ask again", e) }
  }

  /** Is the location service in front right now (our patch to expo-location keeps this)? Null if it can't be told. */
  fun running(): Boolean? = try {
    val companion = Class.forName(SERVICE).getField("Companion").get(null)!!
    companion.javaClass.getMethod("isAnyPromoted").invoke(companion) as Boolean
  } catch (e: Throwable) { null }

  private const val SERVICE = "expo.modules.location.services.LocationTaskService"
  private fun service(method: String, words: Bundle?): Boolean? = try {
    Class.forName(SERVICE).getMethod(method, Bundle::class.java).invoke(null, words) as Boolean
  } catch (e: Throwable) { Log.w(Motion.TAG, "$method failed", e); null }

  /**
   * Restore the app's location tasks in this process, then start the watcher's service. Whether Android
   * allowed it is only known a moment later, so what is written down is what then turned out to be true.
   * The movement sensor is asked again as well: a request to it dies with the app's process, and after a restart or an
   * update nothing else would ask before the app is opened. (Not when it isn't wanted: paused, turned off, recording.)
   * `driving`: the phone has just said "in a vehicle", so a refusal means a drive is being missed, and that is said.
   */
  fun wake(ctx: Context, why: String, driving: Boolean, done: (Boolean) -> Unit) {
    Motion.arm(ctx)
    try {
      if (running() == true) { Log.i(Motion.TAG, "[motion] already watching ($why)"); done(true); return }
      // expo-task-manager and expo-location are prebuilt libraries in this app, so they are
      // reached at run time: TaskService restores the registered location tasks if this process
      // has just started; promoteFromBackgroundEvent (our patch to expo-location) starts the
      // watcher's foreground service while Android allows it.
      Class.forName("expo.modules.taskmanager.TaskService").getConstructor(Context::class.java).newInstance(ctx)
      if (why == "location") askAgain()
      // with Location off no drive can be recorded, and Android 14 refuses the service besides: `look` says it
      if (!locationOn(ctx)) { look(ctx); done(false); return }
      Class.forName("expo.modules.location.taskConsumers.LocationTaskConsumer").getMethod("promoteFromBackgroundEvent").invoke(null)
      main.postDelayed({
        var up = false
        try {
          up = running() != false
          if (up) Motion.record(ctx, "woke", -1, -1, why) else Motion.record(ctx, failed(why), -1, -1, "refused")
          if (!up && driving) missed(ctx)
        } finally { done(up) }
      }, 3000)
    } catch (e: Throwable) {
      val cause = (e as? java.lang.reflect.InvocationTargetException)?.targetException ?: e
      Log.w(Motion.TAG, "could not wake the location watcher", cause)
      Motion.record(ctx, failed(why), -1, -1, cause.javaClass.simpleName)
      if (driving) missed(ctx)
      done(false)
    }
  }

  /** "wake-failed" is a trip that was setting off; after a restart or the Location switch nobody need have gone anywhere. */
  private fun failed(why: String) = if (why == "boot" || why == "location" || why == "app") "not-back" else "wake-failed"

  /** A drive is going on and Android didn't let it be recorded. The same words as notifyPossibleDrive in autoTrack.ts. */
  private fun missed(ctx: Context) {
    val p = prefs(ctx)
    if (!p.getBoolean("drives", false) || !active(ctx) || !p.getBoolean("say", true) || !locationOn(ctx)) return
    if (!mayTell(ctx)) return
    channel(ctx)
    post(ctx, "Recording didn’t start by itself", "Once you’ve stopped safely, open Road Less Travelled to record or check automatic recording.",
      Intent(Intent.ACTION_VIEW, Uri.parse("roadlesstravelled://track?action=start")).setPackage(ctx.packageName), GONE_AFTER)
  }

  /** One notice for a drive, whoever notices first, this or the app (notices.ts). Counted from the latest refusal: a long drive has many. */
  @Synchronized
  fun mayTell(ctx: Context): Boolean {
    val now = System.currentTimeMillis()
    val last = prefs(ctx).getLong("told", 0L)
    prefs(ctx).edit().putLong("told", now).apply()
    return last > now || now - last >= QUIET_GAP
  }

  private fun channel(ctx: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val all = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (all.getNotificationChannel(CHANNEL) != null) return
    val c = NotificationChannel(CHANNEL, "A drive isn’t being recorded", NotificationManager.IMPORTANCE_LOW)
    c.description = "When Location is off, or Android stops one from starting. No sound."
    c.setShowBadge(false)
    all.createNotificationChannel(c)
  }

  @Suppress("DEPRECATION")
  private fun post(ctx: Context, title: String, body: String, opens: Intent, goneAfter: Long) {
    try {
      val b = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(ctx, CHANNEL) else Notification.Builder(ctx)
      val icon = ctx.resources.getIdentifier("notification_icon", "drawable", ctx.packageName).takeIf { it != 0 } ?: ctx.applicationInfo.icon
      b.setContentTitle(title).setContentText(body).setStyle(Notification.BigTextStyle().bigText(body)).setSmallIcon(icon).setAutoCancel(true).setOnlyAlertOnce(true)
        .setContentIntent(PendingIntent.getActivity(ctx, 2, opens.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
      if (goneAfter > 0 && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) b.setTimeoutAfter(goneAfter)
      (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(NAME, NUMBER, b.build())
    } catch (e: RuntimeException) { Log.w(Motion.TAG, "could not say it", e) }
  }

  private fun clear(ctx: Context) {
    try { (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(NAME, NUMBER) } catch (e: RuntimeException) { Log.w(Motion.TAG, "could not take the notice away", e) }
  }

  /** How long a look takes that may end in saying something: the job waits for it. */
  const val LOOKS_FOR = SETTLE + 4_000L
}

/** Started by Android when the phone's Location setting changes, also when it has closed the app (Watch.askForJob). */
class WatchJob : JobService() {
  override fun onStartJob(params: JobParameters): Boolean {
    val ctx = applicationContext
    Watch.begin(ctx, false)
    Handler(Looper.getMainLooper()).postDelayed({
      // asked for again just before this one ends: a change in between isn't lost
      if (Watch.wanted(ctx)) Watch.askForJob(ctx)
      jobFinished(params, false)
    }, Watch.LOOKS_FOR)
    return true
  }
  /** Ended early by the phone: asked for again, or the next change would go unheard. */
  override fun onStopJob(params: JobParameters): Boolean { if (Watch.wanted(applicationContext)) Watch.askForJob(applicationContext); return false }
}
