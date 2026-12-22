package app.roadlesstravelled.widgethost

import android.app.Activity
import android.appwidget.AppWidgetHost
import android.appwidget.AppWidgetManager
import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.util.SizeF
import android.view.Gravity
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView

/**
 * Places Road Less Travelled widgets at given sizes, like a launcher would, so CI can screenshot
 * them. Start with: am start -n app.roadlesstravelled.widgethost/.MainActivity --es spec
 * "RoadTracker:150x80,RoadExplorer:330x170" (needs: appwidget grantbind --package this app).
 */
class MainActivity : Activity() {
  private lateinit var host: AppWidgetHost

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val spec = intent.getStringExtra("spec") ?: "RoadTracker:150x80"
    val d = resources.displayMetrics.density
    fun px(dp: Int) = (dp * d).toInt()

    host = AppWidgetHost(this, 4242)
    host.startListening()
    val mgr = AppWidgetManager.getInstance(this)
    val providers = mgr.installedProviders.filter { it.provider.packageName == "app.roadlesstravelled" }
    Log.i("WidgetHost", "providers: " + providers.joinToString { it.provider.className })

    // a soft wallpaper-like backdrop, as on a home screen
    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(px(16), px(36), px(16), px(16))
      background = GradientDrawable(GradientDrawable.Orientation.TL_BR, intArrayOf(Color.parseColor("#7C9A86"), Color.parseColor("#33503F")))
    }
    var row: LinearLayout? = null
    var rowWidth = 0
    val maxWidth = resources.displayMetrics.widthPixels / d - 32
    for (item in spec.split(',')) {
      val (name, dims) = item.split(':')
      val (w, h) = dims.split('x').map { it.toInt() }
      val info = providers.firstOrNull { it.provider.className.endsWith("${name}Provider") } ?: continue
      val id = host.allocateAppWidgetId()
      val opts = Bundle().apply {
        putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, w)
        putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, w)
        putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, h)
        putInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, h)
        if (Build.VERSION.SDK_INT >= 31) putParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES, arrayListOf(SizeF(w.toFloat(), h.toFloat())))
      }
      val bound = mgr.bindAppWidgetIdIfAllowed(id, info.provider, opts)
      Log.i("WidgetHost", "$name ${w}x$h bound=$bound id=$id")
      val view = host.createView(applicationContext, id, info)
      if (Build.VERSION.SDK_INT >= 31) view.updateAppWidgetSize(Bundle(opts), listOf(SizeF(w.toFloat(), h.toFloat())))

      val cell = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(px(6), px(6), px(6), px(6))
      }
      cell.addView(FrameLayout(this).apply { addView(view, FrameLayout.LayoutParams(px(w), px(h))) })
      cell.addView(TextView(this).apply {
        text = "$name ${w}×$h"
        setTextColor(Color.WHITE)
        textSize = 10f
        gravity = Gravity.CENTER
      }, LinearLayout.LayoutParams(px(w), ViewGroup.LayoutParams.WRAP_CONTENT))
      if (row == null || rowWidth + w + 12 > maxWidth) {
        row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        root.addView(row)
        rowWidth = 0
      }
      row!!.addView(cell)
      rowWidth += w + 12

      // ask the app to draw it
      sendBroadcast(Intent(AppWidgetManager.ACTION_APPWIDGET_UPDATE).setComponent(info.provider).putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, intArrayOf(id)))
    }
    setContentView(root)
  }

  override fun onDestroy() {
    host.stopListening()
    super.onDestroy()
  }
}
