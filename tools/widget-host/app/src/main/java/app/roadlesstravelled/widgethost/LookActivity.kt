package app.roadlesstravelled.widgethost

import android.annotation.SuppressLint
import android.app.Activity
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.util.Log

/**
 * Another app that looks where the phone is, for as long as it is open (tools/live-test/store-auto.sh): a map or the weather on
 * a real phone. It knows nothing of Road Less Travelled and tells it nothing. Needs: pm grant ACCESS_FINE_LOCATION.
 */
class LookActivity : Activity() {
  private val manager by lazy { getSystemService(LocationManager::class.java) }
  private val seen = LocationListener { Log.i("RltLook", "${it.provider} ${it.latitude},${it.longitude}") }

  @SuppressLint("MissingPermission")
  override fun onStart() {
    super.onStart()
    for (p in listOf("fused", "gps")) try {
      if (manager.allProviders.contains(p)) manager.requestLocationUpdates(p, 1000L, 0f, seen)
    } catch (e: RuntimeException) { Log.w("RltLook", "no $p", e) }
  }

  override fun onStop() {
    manager.removeUpdates(seen)
    super.onStop()
  }
}
