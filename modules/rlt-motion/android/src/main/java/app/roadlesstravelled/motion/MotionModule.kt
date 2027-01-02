package app.roadlesstravelled.motion

import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class MotionModule : Module() {
  private val ctx get() = requireNotNull(appContext.reactContext) { "no context" }.applicationContext

  override fun definition() = ModuleDefinition {
    Name("RltMotion")
    // read from storage beside what is opening; the rest takes its turn on the main thread
    OnCreate { appContext.reactContext?.applicationContext?.let { c -> Thread { Watch.wanted(c); Watch.begin(c) }.start() } }
    Function("hasPermission") { Motion.hasPermission(ctx) }
    Function("isOn") { Motion.isOn(ctx) }
    AsyncFunction("start") { promise: Promise -> Motion.start(ctx) { promise.resolve(it) } }
    AsyncFunction("stop") { Motion.stop(ctx) }
    Function("events") { Motion.events(ctx) }
    Function("exits") { Motion.exits(ctx) }
    Function("quickLooks") { on: Boolean -> Motion.quickLooks(ctx, on) }
    Function("asleepFor") { drives: Boolean, walks: Boolean, until: Double -> Motion.asleepFor(ctx, drives, walks, until.toLong()) }
    Function("quickNow") { Motion.quickNow() }
    Function("sensorLog") { Motion.sensorLog(ctx) }
    Function("sensorDay") { Motion.sensorDay(ctx) }
    Function("calm") { rest: Double -> Motion.calm(rest.toLong()) }
    Function("closerOnFoot") { Motion.hint(ctx, false, true) }
    Function("stepWatch") { on: Boolean -> Steps.watch(ctx, on) }
    AsyncFunction("stepReadings") { promise: Promise -> Steps.readings(ctx) { promise.resolve(it) } }
    AsyncFunction("daySteps") { on: Boolean, promise: Promise -> DaySteps.keep(ctx, on) { promise.resolve(it) } }
    AsyncFunction("dayStepsIn") { spans: String, promise: Promise -> DaySteps.read(ctx, spans) { promise.resolve(it) } }
    Function("watching") { Watch.running() }
    AsyncFunction("bringBack") { promise: Promise -> Watch.wake(ctx, "app", false) { promise.resolve(it) } }
    Function("watchFor") { drives: Boolean, walks: Boolean, until: Double, say: Boolean, trip: Boolean -> Watch.want(ctx, drives, walks, until.toLong(), say, trip) }
    AsyncFunction("tripPaused") { title: String?, body: String?, link: String?, promise: Promise -> Watch.tripPaused(ctx, title, body, link) { promise.resolve(it) } }
    Function("mayTell") { Watch.mayTell(ctx) }
    Function("endNotice") { id: String, ms: Double -> endNotice(ctx, id, ms.toLong()) }
  }
}

/** Shows the same notice again with an end time, silently. False while it isn't up yet. */
private fun endNotice(ctx: Context, id: String, ms: Long): Boolean {
  if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true
  val all = ctx.getSystemService(NotificationManager::class.java) ?: return true
  val up = all.activeNotifications.firstOrNull { it.tag == id } ?: return false
  val again = Notification.Builder.recoverBuilder(ctx, up.notification).setTimeoutAfter(ms).setOnlyAlertOnce(true).build()
  all.notify(up.tag, up.id, again)
  return true
}
