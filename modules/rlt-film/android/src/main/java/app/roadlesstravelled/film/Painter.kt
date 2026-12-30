package app.roadlesstravelled.film

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min

/**
 * Draws any moment of a film. The plan (src/core/tripFilm.ts) has already decided what may be shown: this only
 * draws it. Places are on a 360-wide picture and are scaled up to the video's size.
 */
class Painter(private val plan: JSONObject, private val pictures: (String) -> Bitmap?) {
  val w = plan.getInt("w")
  val h = plan.getInt("h")
  private val s = w / plan.getInt("dp").toFloat()
  private val maps = plan.getJSONArray("maps")
  private val scenes = plan.getJSONArray("scenes")
  private val note = plan.optString("note")
  private val mapCredit = plan.optString("mapCredit")
  val ms = (0 until scenes.length()).sumOf { scenes.getJSONObject(it).getInt("ms") }

  private val bold = Typeface.create("sans-serif-condensed", Typeface.BOLD)
  private val plain = Typeface.create("sans-serif", Typeface.NORMAL)
  private val smooth = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
  private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
  private val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
  private val ink = Paint(Paint.ANTI_ALIAS_FLAG)

  // a few big pictures at a time: a phone has room for that
  private val near = object : LinkedHashMap<String, Bitmap?>(8, 0.75f, true) {
    override fun removeEldestEntry(e: MutableMap.MutableEntry<String, Bitmap?>): Boolean = size > 4
  }
  private val small = HashMap<String, Bitmap?>()
  private fun big(uri: String) = near.getOrPut(uri) { pictures(uri) }

  fun draw(c: Canvas, atMs: Int) {
    var left = min(max(0, atMs), ms - 1)
    var i = 0
    while (left >= scenes.getJSONObject(i).getInt("ms")) { left -= scenes.getJSONObject(i).getInt("ms"); i++ }
    val x = scenes.getJSONObject(i)
    val k = left / x.getInt("ms").toFloat()
    c.drawColor(GREEN)
    when (x.getString("kind")) {
      "photo" -> photo(c, x, k)
      "end" -> end(c, x)
      else -> onTheMap(c, x, i, k)
    }
    if (note.isNotEmpty()) pill(c, note, h - 74 * s)
    // a short dip between scenes instead of a hard cut, except where the map simply carries on
    val before = if (i > 0) scenes.getJSONObject(i - 1) else null
    val same = before != null && before.has("map") && x.has("map") && before.getInt("map") == x.getInt("map")
    if (!same && left < 260) { fill.color = GREEN; fill.alpha = (255 * (1 - left / 260f)).toInt(); c.drawRect(0f, 0f, w.toFloat(), h.toFloat(), fill); fill.alpha = 255 }
  }

  private fun onTheMap(c: Canvas, x: JSONObject, i: Int, k: Float) {
    val m = x.getInt("map")
    big(maps.getJSONObject(m).getString("uri"))?.let { c.drawBitmap(it, null, RectF(0f, 0f, w.toFloat(), h.toFloat()), smooth) }
    for (j in 0 until i) { // what this map has already seen stays on it
      val e = scenes.getJSONObject(j)
      if (e.getString("kind") == "move" && e.getInt("map") == m) line(c, e, 1f, false)
    }
    when (x.getString("kind")) {
      "move" -> line(c, x, min(1f, k / 0.94f), true)
      "say" -> x.optJSONArray("at")?.let { a ->
        val cx = a.getDouble(0).toFloat() * s; val cy = a.getDouble(1).toFloat() * s
        fill.color = WHITE; c.drawCircle(cx, cy, 13 * s, fill)
        fill.color = AMBER; c.drawCircle(cx, cy, 10 * s, fill)
      }
    }
    if (x.getString("kind") == "title") {
      fill.color = GREEN; fill.alpha = 200; c.drawRect(0f, 0f, w.toFloat(), h.toFloat(), fill); fill.alpha = 255
      val rows = wrap(x.getString("head"), bold, 40f, w - 56 * s)
      var y = h / 2f - (rows.size - 1) * 22 * s
      for (r in rows) { text(c, r, w / 2f, y, bold, 40f, WHITE, true); y += 44 * s }
      text(c, x.optString("sub"), w / 2f, y, plain, 17f, CREAM, true)
    } else card(c, x.getString("head"), x.optString("sub"))
    val cr = 9f; ink.typeface = plain; ink.textSize = cr * s
    val cw = ink.measureText(mapCredit)
    fill.color = WHITE; fill.alpha = 215; c.drawRect(w - cw - 12 * s, h - 18 * s, w.toFloat(), h.toFloat(), fill); fill.alpha = 255
    text(c, mapCredit, w - cw - 6 * s, h - 6 * s, plain, cr, DARK, false)
  }

  /** The line as far as it has got, and who is travelling it. */
  private fun line(c: Canvas, x: JSONObject, k: Float, now: Boolean) {
    val l = x.getJSONArray("line")
    val p = Path()
    var px = l.f(0) * s; var py = l.f(1) * s
    var hx = 0f; var hy = -1f
    p.moveTo(px, py)
    var n = 3
    while (n < l.length()) {
      var qx = l.f(n) * s; var qy = l.f(n + 1) * s
      val a = l.f(n - 1); val b = l.f(n + 2)
      if (a > k) break
      val part = if (b > k && b > a) (k - a) / (b - a) else 1f
      qx = px + (qx - px) * part; qy = py + (qy - py) * part
      if (qx != px || qy != py) { hx = qx - px; hy = qy - py }
      p.lineTo(qx, qy); px = qx; py = qy
      n += 3
    }
    stroke.pathEffect = if (x.getBoolean("dashed")) DashPathEffect(floatArrayOf(9 * s, 8 * s), 0f) else null
    stroke.color = WHITE; stroke.strokeWidth = 8 * s; c.drawPath(p, stroke)
    stroke.color = colour(x.getString("color")); stroke.strokeWidth = 5 * s; c.drawPath(p, stroke)
    if (!now) return
    val art = x.optJSONArray("art")
    val walks = art != null && art.length() == 24
    val dirs = if (walks) 8 else 16
    val turn = ((Math.toDegrees(kotlin.math.atan2(hx.toDouble(), -hy.toDouble())) + 360) % 360)
    val at = (Math.round(turn / (360.0 / dirs)).toInt() % dirs) + if (walks && k < 1f) (if ((k * 24).toInt() % 2 == 0) 8 else 16) else 0
    val pic = if (art != null && at < art.length()) art.getString(at).let { u -> small.getOrPut(u) { pictures(u) } } else null
    if (pic != null) { val r = (if (walks) 27 else 30) * s; c.drawBitmap(pic, null, RectF(px - r, py - r, px + r, py + r), smooth) }
    else { fill.color = WHITE; c.drawCircle(px, py, 11 * s, fill); fill.color = colour(x.getString("color")); c.drawCircle(px, py, 8 * s, fill) }
  }

  private fun photo(c: Canvas, x: JSONObject, k: Float) {
    big(x.getString("uri"))?.let { b ->
      val W = w.toFloat(); val H = h.toFloat(); val bw = b.width.toFloat(); val bh = b.height.toFloat()
      val cover = max(W / bw, H / bh); val fit = min(W / bw, H / bh)
      // the whole picture, never cropped to fit, over a dark copy of itself
      put(c, b, cover * 1.1f)
      fill.color = 0xFF000000.toInt(); fill.alpha = 170; c.drawRect(0f, 0f, W, H, fill); fill.alpha = 255
      put(c, b, fit * (1f + 0.04f * k))
    }
    card(c, x.getString("head"), x.optString("sub"))
    val credit = x.optString("credit")
    if (credit.isNotEmpty()) pill(c, credit, h - 40 * s)
  }
  private fun put(c: Canvas, b: Bitmap, z: Float) {
    val hw = b.width * z / 2; val hh = b.height * z / 2
    c.drawBitmap(b, null, RectF(w / 2f - hw, h / 2f - hh, w / 2f + hw, h / 2f + hh), smooth)
  }

  private fun end(c: Canvas, x: JSONObject) {
    var y = h * 0.36f
    text(c, x.getString("head"), w / 2f, y, bold, 30f, WHITE, true)
    y += 38 * s
    val lines = x.getJSONArray("lines")
    val size = if (lines.length() > 14) 10f else 13f
    for (i in 0 until lines.length()) for (r in wrap(lines.getString(i), plain, size, w - 48 * s)) { text(c, r, w / 2f, y, plain, size, CREAM, true); y += size * 1.5f * s }
  }

  /** The words at the top: what is happening, and the day. */
  private fun card(c: Canvas, head: String, sub: String) {
    val rows = wrap(head, bold, 25f, w - 72 * s).take(2)
    val more = if (sub.isEmpty()) emptyList() else wrap(sub, plain, 14f, w - 72 * s).take(3)
    val top = 34 * s; val tall = (18 + rows.size * 28 + more.size * 19) * s
    ink.typeface = bold; ink.textSize = 25 * s
    var wide = rows.maxOf { ink.measureText(it) }
    ink.typeface = plain; ink.textSize = 14 * s
    more.forEach { wide = max(wide, ink.measureText(it)) }
    fill.color = GREEN; fill.alpha = 225
    c.drawRoundRect(RectF(18 * s, top, 18 * s + wide + 34 * s, top + tall), 16 * s, 16 * s, fill); fill.alpha = 255
    var y = top + 32 * s
    for (r in rows) { text(c, r, 35 * s, y, bold, 25f, WHITE, false); y += 28 * s }
    y -= 5 * s
    for (r in more) { text(c, r, 35 * s, y, plain, 14f, CREAM, false); y += 19 * s }
  }
  private fun pill(c: Canvas, words: String, y: Float) {
    val rows = wrap(words, plain, 12f, w - 60 * s)
    ink.typeface = plain; ink.textSize = 12 * s
    val wide = rows.maxOf { ink.measureText(it) }
    val top = y - (rows.size - 1) * 16 * s
    fill.color = 0xFF000000.toInt(); fill.alpha = 190
    c.drawRoundRect(RectF((w - wide) / 2 - 12 * s, top - 16 * s, (w + wide) / 2 + 12 * s, y + 8 * s), 12 * s, 12 * s, fill); fill.alpha = 255
    rows.forEachIndexed { i, r -> text(c, r, w / 2f, top + i * 16 * s, plain, 12f, WHITE, true) }
  }

  private fun text(c: Canvas, t: String, x: Float, y: Float, face: Typeface, size: Float, color: Int, middle: Boolean) {
    ink.typeface = face; ink.textSize = size * s; ink.color = color
    c.drawText(t, if (middle) x - ink.measureText(t) / 2 else x, y, ink)
  }
  private fun wrap(t: String, face: Typeface, size: Float, room: Float): List<String> {
    ink.typeface = face; ink.textSize = size * s
    val out = ArrayList<String>(); var row = ""
    for (word in t.split(' ').filter { it.isNotEmpty() }) {
      val next = if (row.isEmpty()) word else "$row $word"
      if (row.isNotEmpty() && ink.measureText(next) > room) { out.add(row); row = word } else row = next
    }
    if (row.isNotEmpty()) out.add(row)
    return out.ifEmpty { listOf("") }
  }
  private fun JSONArray.f(i: Int) = getDouble(i).toFloat()
  private fun colour(hex: String) = (0xFF000000 or hex.removePrefix("#").toLong(16)).toInt()

  companion object {
    val GREEN = 0xFF123A2F.toInt(); val WHITE = 0xFFFFFFFF.toInt(); val CREAM = 0xFFF5ECD9.toInt(); val AMBER = 0xFFD68A35.toInt(); val DARK = 0xFF22302A.toInt()
    fun frames(ms: Int, fps: Int) = ceil(ms * fps / 1000.0).toInt()
  }
}
