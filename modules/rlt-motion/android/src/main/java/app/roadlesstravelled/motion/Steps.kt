package app.roadlesstravelled.motion

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener2
import android.hardware.SensorManager
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import org.json.JSONArray

/**
 * What the phone's own step counter said over the last half hour, while a walk could begin (automatic walks on, nothing
 * recorded, not paused). The counter is part of the phone's low-power chip and counts all the time whoever asks; this only
 * has it hand over what it has, a minute at a time. So when a walk is noticed, the steps since it began are known.
 * Kept in memory only: nothing is stored, and nothing says where.
 */
object Steps {
  private const val KEEP_MS = 30 * 60_000L
  private const val EVERY_MS = 5_000L
  /** Handed over together at most this late: the phone isn't woken for it. */
  private const val TOGETHER_US = 60_000_000
  private val main = Handler(Looper.getMainLooper())
  /** when, and the counter's total then */
  private val seen = ArrayDeque<LongArray>()
  private val waiting = ArrayList<() -> Unit>()
  @Volatile var on = false
    private set

  private val listener = object : SensorEventListener2 {
    override fun onSensorChanged(e: SensorEvent) {
      val age = (SystemClock.elapsedRealtimeNanos() - e.timestamp) / 1_000_000
      val now = System.currentTimeMillis()
      if (age in -1_000L..10 * 60_000L) add(now - maxOf(0L, age), e.values[0].toLong())
      // the total as it stood when first asked, from steps taken long ago: what later ones are counted from. Any other odd
      // time is a phone whose sensor clock isn't the usual one: better nothing than a wrong time
      else if (synchronized(seen) { seen.isEmpty() }) add(now, e.values[0].toLong())
    }
    override fun onFlushCompleted(s: Sensor?) = answer()
    override fun onAccuracyChanged(s: Sensor?, a: Int) {}
  }

  private fun add(t: Long, n: Long) = synchronized(seen) {
    if (seen.isNotEmpty() && (n < seen.last()[1] || t < seen.last()[0])) seen.clear() // counted from nought again, or the clock was changed
    // one about every five seconds is plenty
    if (seen.size > 1 && t - seen[seen.size - 2][0] < EVERY_MS) seen.removeLast()
    seen.addLast(longArrayOf(t, n))
    // one from before that stays: what the first of them is counted from
    while (seen.size > 1 && t - seen[1][0] > KEEP_MS) seen.removeFirst()
  }

  private fun counter(ctx: Context): Pair<SensorManager, Sensor>? {
    val m = ctx.applicationContext.getSystemService(Context.SENSOR_SERVICE) as? SensorManager ?: return null
    return m.getDefaultSensor(Sensor.TYPE_STEP_COUNTER)?.let { m to it }
  }

  fun watch(ctx: Context, want: Boolean): String {
    if (!want) {
      if (on) counter(ctx)?.first?.unregisterListener(listener)
      on = false
      synchronized(seen) { seen.clear() }
      answer()
      return "off"
    }
    if (on) return "ok"
    if (!Motion.hasPermission(ctx)) return "no-permission"
    val (m, s) = counter(ctx) ?: return "no-sensor"
    on = try { m.registerListener(listener, s, SensorManager.SENSOR_DELAY_NORMAL, TOGETHER_US, main) } catch (e: RuntimeException) { Log.w(Motion.TAG, "step counter refused", e); false }
    return if (on) "ok" else "refused"
  }

  /** The readings, once the phone has handed over what it was holding (or after a second without an answer). */
  fun readings(ctx: Context, done: (String) -> Unit) {
    var said = false
    val tell = { if (!said) { said = true; done(json()) } }
    main.post {
      val m = if (on) counter(ctx)?.first else null
      if (m == null) { tell(); return@post }
      waiting.add(tell)
      val asked = try { m.flush(listener) } catch (e: RuntimeException) { false }
      if (!asked) answer() else main.postDelayed({ tell() }, 1_000)
    }
  }

  private fun answer() { main.post { val all = waiting.toList(); waiting.clear(); all.forEach { it() } } }

  private fun json(): String = synchronized(seen) {
    JSONArray().also { a -> for (x in seen) a.put(org.json.JSONObject().put("t", x[0]).put("n", x[1])) }.toString()
  }

  /** Test builds only (Motion.ACTION_TEST). */
  fun pretend(total: Int) { on = true; add(System.currentTimeMillis(), total.toLong()) }
}
