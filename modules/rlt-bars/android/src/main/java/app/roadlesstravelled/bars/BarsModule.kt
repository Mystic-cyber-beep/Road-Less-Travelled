package app.roadlesstravelled.bars

import android.app.Activity
import android.graphics.Color
import android.os.Build
import android.view.View
import android.view.WindowInsetsController
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Android's back, home and recents buttons (or the gesture line). Left alone, Android follows the phone's
 * light or dark setting rather than the app's, and lays a pale veil over whatever is behind them. The app
 * draws its own plain strip there, so the veil goes and only the buttons' colour is chosen.
 */
class BarsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("RltBars")
    Function("setButtons") { dark: Boolean ->
      appContext.currentActivity?.let { activity -> activity.runOnUiThread { paint(activity, dark) } }
      Unit
    }
  }

  @Suppress("DEPRECATION")
  private fun paint(activity: Activity, dark: Boolean) {
    val window = activity.window ?: return
    window.navigationBarColor = Color.TRANSPARENT
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) window.isNavigationBarContrastEnforced = false
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      val light = WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
      window.insetsController?.setSystemBarsAppearance(if (dark) light else 0, light)
    } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val was = window.decorView.systemUiVisibility
      window.decorView.systemUiVisibility =
        if (dark) was or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR else was and View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR.inv()
    }
  }
}
