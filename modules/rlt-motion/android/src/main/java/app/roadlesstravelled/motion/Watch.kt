package app.roadlesstravelled.motion

import android.app.AlarmManager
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
import android.os.SystemClock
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
 *   Location is off                     once until it is on again, then gone by itself; half an hour between two
 *   Your trip is paused                 once for a pause, on the watch's own notice, when somebody drives on without noticing
 *   Recording didn't start by itself    once for a drive, gone after two hours
 */
object Watch {
  /** PROMPT_ID in src/services/autoTrack.ts, and the number expo-notifications gives its own: the app can take it away. */
  private const val NAME = "rlt-drive-prompt"
  private const val NUMBER = 0
  /** MISSED in src/services/notices.ts */
  private const val CHANNEL = "missed"
  private const val QUIET_GAP = 30 * 60_000L
  private const val OFF_GAP = 30 * 60_000L
  private const val GONE_AFTER = 2 * 3_600_000L
  /** Switched off and straight back on is nobody's business. */
  private const val SETTLE = 5_000L
  private const val JOB = 73_110

  private val main = Handler(Looper.getMainLooper())
  private var listening = false
  private fun prefs(ctx: Context) = ctx.applicationContext.getSharedPreferences("rlt_watch", Context.MODE_PRIVATE)

  /** The module calls from the app's own threads; the service, its notice and the task list belong to the main one. */
  private fun onMain(f: () -> Unit) { if (Looper.myLooper() == Looper.getMainLooper()) f() else main.post { f() } }

  /**
   * What the person has switched on, as the app last said. `until`: paused until then. `say`: they want to be told of a missed
   * drive. `trip`: one is being recorded, whoever started it, and Location off matters to it whatever else is switched on.
   */
  fun want(ctx: Context, drives: Boolean, walks: Boolean, until: Long, say: Boolean, trip: Boolean) {
    val p = prefs(ctx)
    val same = p.contains("drives") && p.getBoolean("drives", false) == drives && p.getBoolean("walks", false) == walks &&
      p.getLong("until", 0L) == until && p.getBoolean("say", true) == say && p.getBoolean("trip", false) == trip
    if (!same) p.edit().putBoolean("drives", drives).putBoolean("walks", walks).putLong("until", until).putBoolean("say", say).putBoolean("trip", trip).apply()
    if (!same || !listening) begin(ctx) else look(ctx)
  }

  fun wanted(ctx: Context) = prefs(ctx).let { it.getBoolean("drives", false) || it.getBoolean("walks", false) }
  private fun recording(ctx: Context) = prefs(ctx).getBoolean("trip", false)
  private fun active(ctx: Context) = recording(ctx) || (wanted(ctx) && System.currentTimeMillis() >= prefs(ctx).getLong("until", 0L))

  fun locationOn(ctx: Context): Boolean = try {
    val m = ctx.getSystemService(Context.LOCATION_SERVICE) as LocationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) m.isLocationEnabled
    else m.isProviderEnabled(LocationManager.GPS_PROVIDER) || m.isProviderEnabled(LocationManager.NETWORK_PROVIDER)
  } catch (e: RuntimeException) { true } // not known: nothing is claimed

  /** In every process of the app that can say so: listen for the switch, and look at it now. */
  fun begin(ctx: Context, job: Boolean = true) = onMain {
    val app = ctx.applicationContext
    if (wanted(app) || recording(app)) {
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
  fun look(ctx: Context) = onMain { lookNow(ctx.applicationContext) }
  private fun lookNow(app: Context) {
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
    service("insteadOfWaiting", pausedTrip)
    if (!on && wanted(app)) lookAt(app, p.getLong("until", 0L)) // off as the pause ends, too: then it is said
    if (!wasOff) return
    p.edit().putBoolean("off", false).putBoolean("said", false).apply()
    clear(app)
    if (!on) return // paused or switched off meanwhile: nothing more to say
    Motion.record(app, "location-on", -1, -1)
    if (active(app)) carryOn(app)
  }

  private var telling: Context? = null
  private val tell = Runnable { telling?.let { sayOff(it) } }

  /** Look again then, or when the phone is next awake after that: it is never woken for this, and it ends with this process. */
  private fun lookAt(app: Context, t: Long) {
    if (t <= System.currentTimeMillis()) return
    telling = app
    try { (app.getSystemService(Context.ALARM_SERVICE) as AlarmManager).set(AlarmManager.RTC, t, "rlt-look", later, main) } catch (e: RuntimeException) { Log.w(Motion.TAG, "could not ask to look later", e) }
  }
  private val later = AlarmManager.OnAlarmListener { telling?.let { look(it) } }

  /** What the quiet notice says for a trip left paused, once they have driven on. Kept, for when Location has been off in between. */
  private var pausedTrip: Bundle? = null
  /** Null words: resumed, finished or gone. `done`: was there a notice to say it on? If not, the app sends one of its own. */
  fun tripPaused(ctx: Context, title: String?, body: String?, link: String?, done: (Boolean) -> Unit) = onMain {
    if (title == null && pausedTrip == null) { done(false); return@onMain }
    val words = title?.let { Bundle().apply { putString("title", it); putString("body", body); putString("opens", link); putString("channel", CHANNEL); putBoolean("aloud", true) } }
    channel(ctx)
    val carried = service("insteadOfWaiting", words) == true
    pausedTrip = if (carried) words?.let { Bundle(it).apply { putBoolean("aloud", false) } } else null
    if (!carried && words != null) service("insteadOfWaiting", null)
    done(carried)
  }

  private fun sayOff(ctx: Context) {
    if (locationOn(ctx) || !active(ctx)) return look(ctx)
    val p = prefs(ctx)
    val say = p.getBoolean("say", true)
    val now = System.currentTimeMillis()
    val first = say && !p.getBoolean("said", false)
    val last = p.getLong("offSaid", 0L)
    // switched on and off again and again: the notice that is there says what is true, and nothing new is put up
    val soon = last <= now && now - last < OFF_GAP
    val aloud = first && !soon
    val what = if (!p.getBoolean("walks", false)) "drives" else if (p.getBoolean("drives", false)) "drives and walks" else "walks"
    val title = "Location is off"
    val waiting = "So $what can’t be recorded. Tap to turn it on."
    val trip = "So this trip isn’t being recorded. Tap to turn it on."
    val body = if (recording(ctx)) trip else waiting
    if (say) channel(ctx)
    // "Ready for your next…" or "Recording…" is there already, and would be wrong: it says this instead. Else one of its own
    val carried = service("insteadOfWaiting", Bundle().apply {
      putString("title", title); putString("body", waiting); putString("recording", trip); putString("opens", Settings.ACTION_LOCATION_SOURCE_SETTINGS)
      if (say) putString("channel", CHANNEL)
      putBoolean("aloud", aloud)
    }) == true
    if (carried) clear(ctx)
    else if (aloud) post(ctx, title, body, Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS), 0L)
    if (aloud) p.edit().putBoolean("said", true).putLong("offSaid", now).apply()
    else if (first) lookAt(ctx, last + OFF_GAP) // still off by then: it is said after all
    Log.i(Motion.TAG, "[watch] location is off: ${if (carried) "the notice says so" else if (aloud) "said" else "not said"}")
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

  /**
   * After an update (and a restart) the request for positions is made while the phone is still busy with that, and Play services
   * then sometimes loses it without a word: the service stays in front and nothing ever comes, in the middle of a recording too
   * (practice phone, build 86). So it is made once more when that is over, and then again for as long as nothing has come. Asked
   * again, it takes the same request's place. Only in the first minutes after an update, so these may wake the phone.
   */
  private val ASK = longArrayOf(10_000L, 40_000L, 120_000L, 300_000L)
  private const val SILENT = 150_000L
  private var askingAt = 0
  private fun askOnceMore(ctx: Context) { askingAt = 0; askNext(ctx.applicationContext) }
  private fun askNext(app: Context) {
    if (askingAt >= ASK.size) return
    asking = app
    val wait = ASK[askingAt] - if (askingAt == 0) 0L else ASK[askingAt - 1]
    try { (app.getSystemService(Context.ALARM_SERVICE) as AlarmManager).set(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + wait, "rlt-ask", ask, main) }
    catch (e: RuntimeException) { Log.w(Motion.TAG, "could not ask for the alarm", e); main.postDelayed({ ask.onAlarm() }, wait) }
  }
  private var asking: Context? = null
  private val ask: AlarmManager.OnAlarmListener = AlarmManager.OnAlarmListener {
    asking?.let {
      val first = askingAt++ == 0
      if (first || silentFor(true) != null) { Log.i(Motion.TAG, "[watch] asked for positions again${if (first) "" else ": none came"}"); askAgain() }
      askNext(it)
    }
  }
  private fun silentFor(sinceAsked: Boolean): Long? = try {
    Class.forName("expo.modules.location.taskConsumers.LocationTaskConsumer").getMethod("silentFor", Boolean::class.javaPrimitiveType).invoke(null, sinceAsked) as Long?
  } catch (e: Throwable) { Log.w(Motion.TAG, "silentFor failed", e); null }

  /** Is the location service in front right now (our patch to expo-location keeps this)? Null if it can't be told. */
  fun running(): Boolean? = if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) null /* Android 7 has no such service */ else try {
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
  fun wake(ctx: Context, why: String, driving: Boolean, done: (Boolean) -> Unit) = onMain { wakeNow(ctx, why, driving, done) }
  private fun wakeNow(ctx: Context, why: String, driving: Boolean, done: (Boolean) -> Unit) {
    // the store version: nothing is started. Its zone is set as the tasks are restored, and again when that may have been lost
    if (sleeps(ctx)) {
      if (why == "boot") askOnceMore(ctx)
      if (why == "location") askAgain()
      done(true); return
    }
    Motion.arm(ctx)
    if (why == "boot") askOnceMore(ctx)
    try {
      if (running() == true) {
        Log.i(Motion.TAG, "[motion] already watching ($why)")
        // moving, and nothing heard for minutes: in front, but Play services has lost the request
        if ((silentFor(false) ?: 0L) > SILENT) { Log.i(Motion.TAG, "[watch] nothing heard for a while: asked again"); askAgain() }
        done(true); return
      }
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

  /**
   * Does the app sleep between trips (the store version, WATCH_ASLEEP in src/config/release.ts)? Its tasks are restored first, in
   * case this process has only just started. False while a trip is recorded.
   */
  fun sleeps(ctx: Context): Boolean = (Motion.wantsDrives(ctx) || Motion.wantsWalks(ctx)) && try {
    Class.forName("expo.modules.taskmanager.TaskService").getConstructor(Context::class.java).newInstance(ctx)
    Class.forName("expo.modules.location.taskConsumers.LocationTaskConsumer").getMethod("sleeps").invoke(null) as Boolean
  } catch (e: Throwable) { Log.w(Motion.TAG, "tasks not restored", e); false }

  /**
   * The store version, asleep between trips: is this one? A vehicle is; somebody walking only once they are away from where they
   * stopped. Otherwise nothing starts, and leaving the zone will tell. A zone the phone has forgotten is asked for again.
   * While recording is paused, or a trip is, nothing is looked at: not even the one rough place that walking asks for.
   */
  fun maybeTrip(ctx: Context, vehicle: Boolean, walking: Boolean, why: String, done: () -> Unit) {
    try { Class.forName("expo.modules.location.taskConsumers.GeofencingTaskConsumer").getMethod("putBack").invoke(null) } catch (e: Throwable) { Log.w(Motion.TAG, "zones not asked for again", e) }
    val ride = vehicle && Motion.wantsDrives(ctx)
    if (Motion.asleepUntil(ctx) > System.currentTimeMillis() || (!ride && !(walking && Motion.wantsWalks(ctx)))) { done(); return }
    if (ride) wakeForTrip(ctx, why, true, done)
    else Motion.hasLeft(ctx) { left -> if (left) wakeForTrip(ctx, why, false, done) else done() }
  }

  /** The store version: a trip may have begun, and Android allows its service to start just now. */
  fun wakeForTrip(ctx: Context, why: String, driving: Boolean, done: () -> Unit) = onMain {
    if (!locationOn(ctx)) { look(ctx); done(); return@onMain }
    try {
      // false: paused, or a trip has begun meanwhile
      if (Class.forName("expo.modules.location.taskConsumers.LocationTaskConsumer").getMethod("wakeForTrip").invoke(null) != true) { done(); return@onMain }
      main.postDelayed({
        try {
          val up = running() != false
          if (up) Motion.record(ctx, "woke", -1, -1, why) else Motion.record(ctx, "wake-failed", -1, -1, "refused")
          if (!up && driving) missed(ctx)
        } finally { done() }
      }, 2000)
    } catch (e: Throwable) {
      Log.w(Motion.TAG, "could not wake for a trip", e)
      Motion.record(ctx, "wake-failed", -1, -1, e.javaClass.simpleName)
      if (driving) missed(ctx)
      done()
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

  /** Practice phone only: one part of a test doesn't keep the next one quiet. */
  fun forget(ctx: Context) = prefs(ctx).edit().remove("told").remove("offSaid").apply()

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
