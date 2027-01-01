package app.roadlesstravelled.motion

import android.content.Context
import android.util.Log
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.fitness.FitnessLocal
import com.google.android.gms.fitness.LocalRecordingClient
import com.google.android.gms.fitness.data.LocalDataType
import com.google.android.gms.fitness.request.LocalDataReadRequest
import org.json.JSONArray
import java.util.concurrent.TimeUnit

/**
 * Steps all day, with the app closed: Google Play services keeps the phone's own count on the phone, up to ten days of it, for
 * an app that has asked (the "Recording API on mobile"). No Google account, nothing sent, and only "Physical activity", which
 * the app has already. Asking again may begin its record afresh, so it is asked only when counting begins (services/stepDays.ts).
 */
object DaySteps {
  private fun usable(ctx: Context): String = when {
    !Motion.hasPermission(ctx) -> "no-permission"
    GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(ctx, LocalRecordingClient.LOCAL_RECORDING_CLIENT_MIN_VERSION_CODE) != ConnectionResult.SUCCESS -> "old"
    else -> "ok"
  }

  fun keep(ctx: Context, on: Boolean, done: (String) -> Unit) {
    try {
      val can = usable(ctx)
      if (can != "ok") { done(can); return }
      val client = FitnessLocal.getLocalRecordingClient(ctx)
      val task = if (on) client.subscribe(LocalDataType.TYPE_STEP_COUNT_DELTA) else client.unsubscribe(LocalDataType.TYPE_STEP_COUNT_DELTA)
      task.addOnSuccessListener { done("ok") }
        .addOnFailureListener { e -> Log.w(Motion.TAG, "day steps failed", e); done("error: ${e.javaClass.simpleName}") }
    } catch (e: Exception) {
      Log.w(Motion.TAG, "day steps failed", e)
      done("error: ${e.javaClass.simpleName}")
    }
  }

  /** `spans`: [[from, to], …] in milliseconds. The steps in each, or null where they can't be read. One after the other. */
  fun read(ctx: Context, spans: String, done: (String) -> Unit) {
    val out = JSONArray()
    try {
      if (usable(ctx) != "ok") { done("[]"); return }
      val all = JSONArray(spans)
      val client = FitnessLocal.getLocalRecordingClient(ctx)
      fun next(i: Int) {
        if (i >= all.length()) { done(out.toString()); return }
        val from = all.getJSONArray(i).getLong(0)
        val to = all.getJSONArray(i).getLong(1)
        // the whole stretch as one bucket
        val ask = LocalDataReadRequest.Builder()
          .aggregate(LocalDataType.TYPE_STEP_COUNT_DELTA)
          .bucketByTime((to - from).toInt(), TimeUnit.MILLISECONDS)
          .setTimeRange(from, to, TimeUnit.MILLISECONDS)
          .build()
        client.readData(ask).addOnSuccessListener { r ->
          var n = 0L
          for (set in r.buckets.flatMap { it.dataSets }) for (p in set.dataPoints)
            for (f in p.dataType.fields) if (f.name == "steps") n += p.getValue(f).asInt()
          out.put(n)
          next(i + 1)
        }.addOnFailureListener { e ->
          Log.w(Motion.TAG, "day steps not read", e)
          out.put(org.json.JSONObject.NULL)
          next(i + 1)
        }
      }
      next(0)
    } catch (e: Exception) {
      Log.w(Motion.TAG, "day steps not read", e)
      done("[]")
    }
  }
}
