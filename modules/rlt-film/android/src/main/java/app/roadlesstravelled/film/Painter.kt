package app.roadlesstravelled.film

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/**
 * Draws any moment of a film. The plan (src/core/tripFilm.ts) has already decided what may be shown: this only
 * draws it. Everything is in points on a 360-wide picture and is scaled up to the video's size. The ground is
 * flat pictures of the map, leaned back here with the same sum the app's own chase view uses.
 */
class Painter(private val plan: JSONObject, private val pictures: (String, Boolean) -> Bitmap?, faces: (String) -> Typeface?) {
  val w = plan.getInt("w")
  val h = plan.getInt("h")
  private val s = w / plan.getInt("dp").toFloat()
  private val W = plan.getInt("dp").toFloat()
  private val H = h / s
  private val sky = plan.getInt("sky").toFloat()
  private val eye = plan.getInt("eye").toFloat()
  private val far = 1.5f * (H - sky)
  private val side = plan.getInt("side").toFloat()
  private val bleed = plan.getInt("bleed").toFloat()
  private val maps = plan.getJSONArray("maps")
  private val scenes = List(plan.getJSONArray("scenes").length()) { plan.getJSONArray("scenes").getJSONObject(it) }
  private val note = plan.optString("note")
  private val mapCredit = plan.optString("mapCredit")
  private val look = plan.getJSONObject("look")
  private val skies = look.getJSONArray("sky").let { a -> IntArray(3) { colour(a.getString(it)) } }
  private val land = colour(look.getString("land"))
  private val words = colour(look.getString("text"))
  private val halo = colour(look.getString("halo"))
  private val edge = colour(look.getString("edge"))
  val ms = scenes.sumOf { it.getInt("ms") }

  private val big = plan.getJSONObject("fonts").let { faces(it.getString("big")) } ?: Typeface.create("sans-serif-black", Typeface.NORMAL)
  private val hand = plan.getJSONObject("fonts").let { faces(it.getString("hand")) } ?: Typeface.create("cursive", Typeface.BOLD)
  private val plain = Typeface.create("sans-serif-medium", Typeface.NORMAL)
  private val smooth = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
  private val flat = Paint(Paint.FILTER_BITMAP_FLAG) // squares of ground meet exactly: soft edges would leave a net of seams
  private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
  private val shade = Paint()
  private val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
  private val ink = Paint(Paint.ANTI_ALIAS_FLAG)

  // a few pictures at a time: a phone has room for that
  private class Few(private val most: Int) : LinkedHashMap<String, Bitmap?>(16, 0.75f, true) {
    override fun removeEldestEntry(e: MutableMap.MutableEntry<String, Bitmap?>): Boolean = size > most
  }
  private val squares = Few(14)
  private val photos = Few(5)
  private val small = HashMap<String, Bitmap?>()
  private val numbers = java.util.IdentityHashMap<JSONArray, FloatArray>() // by itself, not by what is in it: comparing thousands of numbers takes time
  private fun nums(a: JSONArray) = numbers.getOrPut(a) { FloatArray(a.length()) { a.getDouble(it).toFloat() } }
  private fun square(i: Int) = maps.getString(i).let { u -> squares.getOrPut(u) { pictures(u, true) } }
  private fun photo(u: String) = photos.getOrPut(u) { pictures(u, false) }

  fun draw(c: Canvas, atMs: Int) {
    var left = min(max(0, atMs), ms - 1)
    var i = 0
    while (left >= scenes[i].getInt("ms")) { left -= scenes[i].getInt("ms"); i++ }
    c.save(); c.scale(s, s)
    val x = scenes[i]; val from = x.optJSONArray("from")
    if (i > 0 && left < SWAP) {
      scene(c, scenes[i - 1], scenes[i - 1].getInt("ms"))
      val k = soft(left / SWAP.toFloat())
      if (from != null) { // the photo opens out from where it stands
        c.save()
        val px = from.f(0); val py = from.f(1)
        c.clipPath(Path().apply { addCircle(px, py, 37f + k * hypot(max(px, W - px), max(py, H - py)), Path.Direction.CW) })
        scene(c, x, left); c.restore()
      } else { c.saveLayerAlpha(RectF(0f, 0f, W, H), (255 * k).toInt()); scene(c, x, left); c.restore() }
    } else scene(c, x, left)
    if (note.isNotEmpty()) pill(c, note, 607f)
    c.restore()
  }
  private fun scene(c: Canvas, x: JSONObject, t: Int) = when (x.getString("kind")) { "photo" -> picture(c, x, t); "end" -> end(c, x, t); else -> journey(c, x, t) }

  // ───────────────────────── the camera
  private var cx = 0f; private var cy = 0f; private var ck = 1f; private var cb = 0f; private var cp = 0f
  private var sb = 0f; private var cosb = 1f; private var sp = 0f; private var cosp = 1f
  private fun aim(x: JSONObject, k: Float) {
    val a = nums(x.getJSONArray("cams")); val n = a.size / 4
    val at = min(1f, max(0f, k)) * (n - 1); val i = min(n - 2, at.toInt()).coerceAtLeast(0); val f = if (n > 1) at - i else 0f
    fun v(j: Int) = a[i * 4 + j] + (if (n > 1) (a[(i + 1) * 4 + j] - a[i * 4 + j]) * f else 0f)
    cx = v(0); cy = v(1); ck = v(2); cb = (v(3) * PI / 180).toFloat(); cp = (x.getDouble("pitch") * PI / 180).toFloat()
    sb = sin(cb); cosb = cos(cb); sp = sin(cp); cosp = cos(cp)
  }
  private var ox = 0f; private var oy = 0f; private var od = 1f
  /** Where a place on the ground falls: ox, oy, and how many times bigger than at the middle (0: behind us). */
  private fun put(x: Float, y: Float) {
    val dx = (x - cx) * ck; val dy = (cy - y) * ck; val across = dx * cosb - dy * sb; val up = dx * sb + dy * cosb; val deep = far + up * sp
    if (deep < far * 0.12f) { od = 0f; return }
    od = far / deep; ox = W / 2 + across * od; oy = eye - up * cosp * od
  }

  /** The leaning ground, the ways on it, and the sky over it. */
  private fun ground(c: Canvas, x: JSONObject, lines: () -> Unit) {
    fill.color = land; c.drawRect(0f, sky, W, H, fill)
    c.save(); c.clipRect(0f, sky, W, H)
    val g = x.getJSONObject("ground")
    val tu = ck * (-sb * cx + cosb * cy); val ts = ck * (-cosb * cx - sb * cy)
    val m = Matrix().apply {
      // one line each for across, down and how deep, all in one go
      val w0 = ck * sb * sp; val w1 = -ck * cosb * sp; val w2 = far + tu * sp
      setValues(floatArrayOf(W / 2 * w0 + ck * cosb * far, W / 2 * w1 + ck * sb * far, W / 2 * w2 + ts * far, eye * w0 - ck * sb * cosp * far, eye * w1 + ck * cosb * cosp * far, eye * w2 - tu * cosp * far, w0, w1, w2))
    }
    val cells = g.getJSONArray("cells"); val step = (side - 2 * bleed) / 4
    val src = Rect(); val dst = RectF()
    for (i in 0 until cells.length()) {
      val q = nums(cells.getJSONArray(i)); var pic: Bitmap? = null
      for (a in 0 until 4) for (b in 0 until 4) {
        val l = q[1] + a * step; val t = q[2] + b * step
        var x0 = 1e9f; var x1 = -1e9f; var y0 = 1e9f; var y1 = -1e9f; var ok = true
        for (e in 0 until 4) { put(l + (e and 1) * step, t + (e shr 1) * step); if (od == 0f) { ok = false; break }; x0 = min(x0, ox); x1 = max(x1, ox); y0 = min(y0, oy); y1 = max(y1, oy) }
        if (!ok || x1 < 0 || x0 > W || y1 < sky || y0 > H) continue
        val p = pic ?: square(q[0].toInt()) ?: break
        pic = p
        val z = p.width / side
        src.set(((bleed + a * step) * z).toInt(), ((bleed + b * step) * z).toInt(), ((bleed + (a + 1) * step) * z).toInt(), ((bleed + (b + 1) * step) * z).toInt())
        dst.set(l, t, l + step, t + step)
        c.save(); c.concat(m); c.drawBitmap(p, src, dst, flat); c.restore()
      }
    }
    lines()
    // the far edge of the ground melts into the sky
    grade(c, sky, sky + (H - sky) * 0.2f, intArrayOf(skies[2], alpha(skies[2], 0.7f), alpha(skies[2], 0f)), floatArrayOf(0f, 0.3f, 1f))
    c.restore()
    grade(c, 0f, sky + 1, skies, floatArrayOf(0f, 0.5f, 1f))
    c.save(); c.clipRect(0f, 0f, W, sky); fill.color = colour(look.getString("sun")); c.drawCircle(W * 0.8f, sky - 14f, 36f, fill); c.restore()
  }
  private fun grade(c: Canvas, top: Float, bottom: Float, colours: IntArray, stops: FloatArray) {
    shade.shader = LinearGradient(0f, top, 0f, bottom, colours, stops, Shader.TileMode.CLAMP); c.drawRect(0f, top, W, bottom, shade); shade.shader = null
  }

  /** A way across the ground, thinner as it goes away from us. `size`: 2 numbers a point, or 3 with how far along. */
  private fun ribbon(c: Canvas, p: FloatArray, size: Int, from: Float, to: Float, wide: Float, color: Int, clear: Float) {
    val path = Path(); var n = 0
    var ax = 0f; var ay = 0f; var ad = 0f; var had = false
    fun point(x: Float, y: Float) {
      put(x, y); val bx = ox; val by = oy; val bd = od
      if (had && ad > 0f && bd > 0f && max(ax, bx) > -30 && min(ax, bx) < W + 30 && max(ay, by) > sky - 20 && min(ay, by) < H + 30) {
        val d = hypot(bx - ax, by - ay)
        if (d > 0.01f) {
          val nx = -(by - ay) / d; val ny = (bx - ax) / d; val ra = wide / 2 * thick(ad); val rb = wide / 2 * thick(bd)
          path.moveTo(ax + nx * ra, ay + ny * ra); path.lineTo(bx + nx * rb, by + ny * rb); path.lineTo(bx - nx * rb, by - ny * rb); path.lineTo(ax - nx * ra, ay - ny * ra); path.close()
          if (n++ == 0) path.addCircle(ax, ay, ra, Path.Direction.CCW)
          path.addCircle(bx, by, rb, Path.Direction.CCW)
        }
      }
      ax = bx; ay = by; ad = bd; had = true
    }
    val count = p.size / size
    fun k(i: Int) = if (size == 3) p[i * 3 + 2] else i / (count - 1f)
    for (i in 0 until count) {
      val a = k(i)
      if (i > 0 && k(i - 1) < from && a > from) { val b = k(i - 1); val f = (from - b) / (a - b); point(p[(i - 1) * size] + (p[i * size] - p[(i - 1) * size]) * f, p[(i - 1) * size + 1] + (p[i * size + 1] - p[(i - 1) * size + 1]) * f) }
      if (a > to) { if (i > 0 && k(i - 1) < to) { val b = k(i - 1); val f = (to - b) / (a - b); point(p[(i - 1) * size] + (p[i * size] - p[(i - 1) * size]) * f, p[(i - 1) * size + 1] + (p[i * size + 1] - p[(i - 1) * size + 1]) * f) }; break }
      if (a >= from) point(p[i * size], p[i * size + 1])
    }
    fill.color = alpha(color, clear); c.drawPath(path, fill)
  }
  private fun thick(d: Float) = min(2.2f, max(0.45f, d))
  /** A flight: a row of dots, so nobody takes it for a road. */
  private fun dots(c: Canvas, p: FloatArray, size: Int, to: Float, color: Int) {
    var ax = 0f; var ay = 0f; var run = 0f; var next = 0f; val count = p.size / size
    for (i in 0 until count) {
      if (i / (count - 1f) > to) break
      put(p[i * size], p[i * size + 1]); if (od == 0f) continue
      val bx = ox; val by = oy; val d = if (i == 0) 0f else hypot(bx - ax, by - ay)
      while (next <= run + d) { val f = if (d > 0) (next - run) / d else 0f; val qx = ax + (bx - ax) * f; val qy = ay + (by - ay) * f; if (i > 0) { fill.color = edge; c.drawCircle(qx, qy, 4.2f, fill); fill.color = color; c.drawCircle(qx, qy, 2.9f, fill) }; next += 11f }
      run += d; ax = bx; ay = by
    }
  }
  private fun way(c: Canvas, l: JSONObject, to: Float, wide: Float) {
    val p = nums(l.getJSONArray("pts")); val col = colour(l.getString("color"))
    if (p.size < 4 || to <= 0f) return
    if (l.getBoolean("dashed")) dots(c, p, 2, to, col) else { ribbon(c, p, 2, 0f, to, wide * 1.6f, edge, 1f); ribbon(c, p, 2, 0f, to, wide, col, 1f) }
  }

  /** One number a frame, and what is between two of them. */
  private fun along(a: JSONArray, k: Float, by: Int = 1, one: Int = 0): Float { val v = nums(a); val n = v.size / by; if (n == 0) return 0f; val at = min(1f, max(0f, k)) * (n - 1); val i = min(n - 1, at.toInt()); val j = min(n - 1, i + 1); val a0 = v[i * by + one]; return a0 + (v[j * by + one] - a0) * (at - i) }

  // ───────────────────────── the scenes
  private fun journey(c: Canvas, x: JSONObject, t: Int) {
    val k = min(1f, t / x.getInt("ms").toFloat()); val title = x.getBoolean("title"); val run = x.optJSONObject("run"); val lines = x.getJSONArray("lines")
    aim(x, k)
    val p = run?.let { nums(it.getJSONArray("pts")) }; val flies = run?.getBoolean("dashed") == true
    val going = if (run == null) 0f else along(run.getJSONArray("go"), k)
    ground(c, x) {
      // the opening draws the whole trip in the order it happened
      val sizes = List(lines.length()) { max(1, lines.getJSONObject(it).getJSONArray("pts").length()).toFloat() }
      var draw = if (title) soft(k / 0.78f) * sizes.sum() else Float.MAX_VALUE
      for (i in 0 until lines.length()) { way(c, lines.getJSONObject(i), min(1f, draw / sizes[i]), if (title) 5f else 5.5f); draw -= sizes[i] }
      if (run != null && p != null) {
        val col = colour(run.getString("color")); val wide = if (run.getBoolean("foot")) 5.5f else 6.5f
        if (flies) dots(c, p, 3, going, col) else { ribbon(c, p, 3, going, 1f, wide * 0.55f, col, 0.45f); ribbon(c, p, 3, 0f, going, wide * 1.55f, edge, 1f); ribbon(c, p, 3, 0f, going, wide, col, 1f) }
        if (run.has("feet")) steps(c, nums(run.getJSONArray("feet")), going)
      }
    }
    if (run != null && run.has("lamps")) lamps(c, nums(run.getJSONArray("lamps")), going, run.optDouble("glow", 0.0).toFloat())
    // photos stand on the ground, the far ones first, and whoever is travelling is always in front
    val pins = x.getJSONArray("pins"); val order = (0 until pins.length()).map { i -> val q = pins.getJSONObject(i); put(q.f("x"), q.f("y")); Triple(q, i, floatArrayOf(ox, oy, od)) }.filter { it.third[2] > 0f }.sortedBy { it.third[1] }
    for ((q, i, o) in order) {
      if (o[1] < sky + 8 || o[0] < -80 || o[0] > W + 80 || o[1] > H + 140) continue
      val pop = if (title) soft((k - 0.34f - i * 0.12f) / 0.2f) else 1f
      if (pop > 0f) pin(c, q, o[0], o[1], (if (title) 0.72f else min(1.3f, max(0.5f, o[2] * 0.9f))) * pop, min(1f, (o[1] - sky - 8) / 26f) * (if (title) 1f else min(1f, max(0f, 1 - (o[1] - eye - 10) / 34f)))) // one that has been passed fades, so nobody travels behind it
    }
    if (run != null && p != null) rider(c, x, run, p, going, k, flies)
    val says = x.getJSONArray("says"); var j = 0
    while (j + 1 < says.length() && says.getJSONObject(j + 1).getInt("from") <= t) j++
    val say = says.getJSONObject(j); val new = soft((t - say.getInt("from") - 150) / 500f)
    if (title) {
      val ink = colour(look.getString("skyText")); val (rows, size) = fit(say.getString("head"), W - 44, 58f, 30f, 2)
      var y = 40f + size * 0.72f
      for (r in rows) { text(c, r, 22f, y, big, size, ink, 1f); y += size * 0.94f }
      text(c, say.getString("sub"), 23f, y - size * 0.94f + 29f, plain, 17f, ink, 1f)
    } else {
      // big words only where there is only map, and none at all when there is nothing to say
      val sub = if (say.getString("sub").isEmpty()) emptyList() else wrap(say.getString("sub"), plain, 15f, W - 44).take(3); val (rows, size) = if (say.getString("head").isEmpty()) emptyList<String>() to 0f else fit(say.getString("head"), W - 44, 38f, 24f, 2)
      if (rows.isNotEmpty() || sub.isNotEmpty()) {
        val top = 574f - sub.size * 19f - rows.size * size * 0.96f; val clear = new * (if (j + 1 < says.length()) soft((says.getJSONObject(j + 1).getInt("from") - t) / 300f) else 1f)
        grade(c, top - 46, H, intArrayOf(alpha(land, 0f), alpha(land, 0.6f * clear), alpha(land, 0.8f * clear)), floatArrayOf(0f, 0.5f, 1f))
        var y = top + size * 0.86f
        for (r in rows) { ringed(c, r, 22f, y, big, size, clear); y += size * 0.96f }
        y = 574f - (sub.size - 1) * 19f
        for (r in sub) { ringed(c, r, 23f, y, plain, 15f, clear); y += 19f }
      }
      // how much of the film has gone
      val done = (scenes.takeWhile { it !== x }.sumOf { it.getInt("ms") } + t) / ms.toFloat()
      fill.color = alpha(words, 0.22f); c.drawRoundRect(RectF(22f, 586f, W - 22, 589f), 3f, 3f, fill)
      fill.color = words; c.drawRoundRect(RectF(22f, 586f, 22 + (W - 44) * done, 589f), 3f, 3f, fill)
    }
    set(plain, 9f)
    ringed(c, mapCredit, W - 10 - ink.measureText(mapCredit), 631f, plain, 9f, 1f)
  }

  /** Footprints along a walk, left and right, lying on the ground. */
  private fun steps(c: Canvas, p: FloatArray, to: Float) {
    for (i in 0 until p.size / 4) {
      if (p[i * 4 + 2] > to) break
      val a = (p[i * 4 + 3] * PI / 180).toFloat(); val side = if (i % 2 == 0) 1f else -1f
      val x = p[i * 4] + cos(a) * side * 2.6f; val y = p[i * 4 + 1] + sin(a) * side * 2.6f
      put(x, y); if (od == 0f || oy < sky + 14 || oy > H + 10) continue
      val hx = ox; val hy = oy; val z = thick(od)
      put(x + sin(a) * 5f, y - cos(a) * 5f); if (od == 0f) continue
      val long = hypot(ox - hx, oy - hy)
      c.save(); c.translate(hx, hy); c.rotate(Math.toDegrees(atan2((oy - hy).toDouble(), (ox - hx).toDouble())).toFloat())
      fill.color = 0xF2FFFFFF.toInt()
      c.drawOval(RectF(-0.9f * z, -0.9f * z, 0.9f * z, 0.9f * z), fill); c.drawOval(RectF(1.3f * z, -1.25f * z, 1.3f * z + long * 0.75f, 1.25f * z), fill)
      c.restore()
    }
  }

  /** The street lamps beside the way, the far ones first: each comes on as it is reached. They stand upright and lean over the road. */
  private fun lamps(c: Canvas, p: FloatArray, to: Float, glow: Float) {
    val art = plan.optJSONObject("lamps") ?: return
    val order = (0 until p.size / 4).map { i -> put(p[i * 4], p[i * 4 + 1]); floatArrayOf(ox, oy, od, i.toFloat()) }.filter { it[2] > 0f && it[1] > sky + 10 && it[1] < H + 40 && it[0] > -30 && it[0] < W + 30 }.sortedBy { it[1] }
    for ((x, y, d, at) in order) {
      val i = at.toInt(); val near = min(1f, (y - sky - 10) / 26f); val on = if (glow <= 0f) 1f else soft((to - p[i * 4 + 2]) / glow)
      val lean = if (sin((p[i * 4 + 3] * PI / 180).toFloat() - cb) >= 0f) "r" else "l"
      val z = min(1.15f, max(0.45f, d)) * 0.62f; val box = RectF(x - 25f * z, y - 46f * z, x + 25f * z, y + 2f * z)
      for ((state, clear) in listOf("off" to 1f - on, "lit" to on)) {
        if (clear <= 0f) continue
        val u = art.optString("$state-$lean"); val b = small.getOrPut(u) { pictures(u, false) } ?: continue
        smooth.alpha = (255 * clear * near).toInt(); c.drawBitmap(b, null, box, smooth)
      }
    }
    smooth.alpha = 255
  }

  /** Whoever is travelling: small, and turned a little at a time. Or only a light leading the line. */
  private fun rider(c: Canvas, x: JSONObject, run: JSONObject, p: FloatArray, at: Float, k: Float, flies: Boolean) {
    val n = p.size / 3
    fun spot(f: Float): FloatArray { var lo = 1; var hi = n - 1; while (lo < hi) { val mid = (lo + hi) / 2; if (p[mid * 3 + 2] < f) lo = mid + 1 else hi = mid }; val i = lo; val a = p[i * 3 - 1]; val b = p[i * 3 + 2]; val q = if (b > a) min(1f, max(0f, (f - a) / (b - a))) else 1f; return floatArrayOf(p[i * 3 - 3] + (p[i * 3] - p[i * 3 - 3]) * q, p[i * 3 - 2] + (p[i * 3 + 1] - p[i * 3 - 2]) * q) }
    val seen = run.optJSONArray("spot"); val here = if (seen == null || seen.length() < 2) spot(at) else floatArrayOf(along(seen, k, 2, 0), along(seen, k, 2, 1)); put(here[0], here[1]); if (od == 0f) return
    val px = ox; val py = oy; val col = colour(run.getString("color"))
    if (flies) { // a plain paper plane
      val a = spot(max(0f, at - 0.03f)); val b = spot(min(1f, at + 0.03f)); put(a[0], a[1]); val ax = ox; val ay = oy; put(b[0], b[1])
      c.save(); c.translate(px, py); c.rotate(Math.toDegrees(atan2((oy - ay).toDouble(), (ox - ax).toDouble())).toFloat())
      for ((grow, col1) in listOf(1.3f to edge, 1f to col)) { fill.color = col1; c.drawPath(Path().apply { moveTo(16f * grow, 0f); lineTo(-10f * grow, -10f * grow); lineTo(-5f, 0f); lineTo(-10f * grow, 10f * grow); close() }, fill) }
      c.restore(); return
    }
    val art = x.optJSONArray("art")
    if (run.getBoolean("dot") || art == null) {
      for (i in 5 downTo 1) { fill.color = alpha(col, 0.09f); c.drawCircle(px, py, 6f + i * 4.2f, fill) }
      fill.color = WHITE; c.drawCircle(px, py, 8.5f, fill); fill.color = col; c.drawCircle(px, py, 5.8f, fill); return
    }
    val turn = ((along(run.getJSONArray("face"), k) - Math.toDegrees(cb.toDouble()).toFloat()) % 360 + 360) % 360
    val walks = run.getBoolean("foot"); val dirs = if (walks) 8 else 16; val each = 360f / dirs; val still = at <= 0.0005f || at >= 0.9995f
    val step = if (walks && !still) (if ((k * x.getInt("ms") / 260).toInt() % 2 == 0) 8 else 16) else 0
    fun face(i: Int) = art.getString(i % dirs + step).let { u -> small.getOrPut(u) { pictures(u, false) } }
    val z = if (walks) 20f else plan.optDouble("car", 29.0).toFloat() * 0.57f; val lift = if (walks) z * 0.42f else 0f; val low = i2(turn / each); val part = turn / each - low
    fill.color = 0x30000000; c.drawOval(RectF(px - z * (if (walks) 0.3f else 0.6f), py - z * 0.1f + 3, px + z * (if (walks) 0.3f else 0.6f), py + z * 0.24f + 3), fill)
    if (look.getBoolean("night")) for (i in 4 downTo 1) { fill.color = alpha(words, 0.085f); c.drawCircle(px, py - lift * 0.6f, z * (0.45f + i * 0.2f), fill) } // a little light round it, or it is lost on a dark map
    if (walks) { face(Math.round(turn / each))?.let { c.drawBitmap(it, null, RectF(px - z, py - z - lift, px + z, py + z - lift), smooth) }; return }
    // there are 16 pictures of it. The two nearest, each turned by what is left over, one fading into the other: it never snaps round
    val swap = soft((part - 0.1f) / 0.8f)
    for ((i, clear) in listOf(low to 1f, low + 1 to swap)) { if (clear <= 0f || (i == low && swap >= 1f)) continue; val b = face(i) ?: continue; c.save(); c.rotate((turn / each - i) * each, px, py); smooth.alpha = (255 * clear).toInt(); c.drawBitmap(b, null, RectF(px - z, py - z, px + z, py + z), smooth); smooth.alpha = 255; c.restore() }
  }
  private fun i2(v: Float) = kotlin.math.floor(v).toInt()

  private fun pin(c: Canvas, q: JSONObject, x: Float, y: Float, z: Float, clear: Float) {
    if (clear <= 0f) return
    val u = q.optString("uri").takeIf { !q.isNull("uri") && it.isNotEmpty() }; val pic = u?.let { photo(it) }
    val rim = if (look.getBoolean("night")) words else WHITE
    if (pic == null) {
      fill.color = alpha(edge, clear); c.drawCircle(x, y, 8f * z, fill); fill.color = alpha(words, clear); c.drawCircle(x, y, 5f * z, fill); return // its name is said in the big words as it goes by
    }
    val r = 36f * z; val up = y - 24f * z - r
    fill.color = alpha(0xFF000000.toInt(), 0.25f * clear); c.drawOval(RectF(x - 12 * z, y - 3 * z, x + 12 * z, y + 4 * z), fill)
    fill.color = alpha(rim, clear); c.drawRoundRect(RectF(x - 2.6f * z, up + r - 3, x + 2.6f * z, y), 2f * z, 2f * z, fill); c.drawCircle(x, up, r + 4.5f * z, fill)
    c.save(); c.clipPath(Path().apply { addCircle(x, up, r, Path.Direction.CW) }); smooth.alpha = (255 * clear).toInt(); cover(c, pic, x - r, up - r, x + r, up + r, 0.5f, 1f); smooth.alpha = 255; c.restore()
  }
  /** A picture filling a space. `across`: which part of a wide one shows, 0 to 1. */
  private fun cover(c: Canvas, b: Bitmap, l: Float, t: Float, r: Float, d: Float, across: Float, closer: Float) {
    val z = max((r - l) / b.width, (d - t) / b.height) * closer; val sw = (r - l) / z; val sh = (d - t) / z; val x = (b.width - sw) * across; val y = (b.height - sh) * 0.5f
    c.drawBitmap(b, Rect(x.toInt(), y.toInt(), (x + sw).toInt(), (y + sh).toInt()), RectF(l, t, r, d), smooth)
  }

  private fun picture(c: Canvas, x: JSONObject, t: Int) {
    val k = min(1f, t / x.getInt("ms").toFloat())
    fill.color = 0xFF0B1512.toInt(); c.drawRect(0f, 0f, W, H, fill)
    photo(x.getString("uri"))?.let { cover(c, it, 0f, 0f, W, H, 0.4f + 0.2f * k, 1.02f + 0.03f * k) } // a slow look across, so a wide photo is mostly seen
    // it is their photo: only small words at the very bottom, which go again. The credit stays
    val clear = soft((t - 450) / 350f) * soft((1_950 - t) / 450f); val room = W - 40; val foot = if (note.isEmpty()) 626f else 588f
    val credit = x.getString("credit").let { if (it.isEmpty()) emptyList() else wrap(it, plain, 10.5f, room).take(3) }; val sub = x.getString("sub").let { if (it.isEmpty()) emptyList() else wrap(it, plain, 14f, room).take(2) }
    grade(c, H - 150f, H, intArrayOf(0x000B1512, 0x5C0B1512), floatArrayOf(0f, 1f))
    var y = foot - credit.size * 14f - (if (credit.isEmpty()) 0f else 4f) - sub.size * 18f
    text(c, x.getString("head").let { set(big, 19f); cut(it, room) }, 20f, y, big, 19f, WHITE, clear); y += 19f
    for (r in sub) { text(c, r, 20f, y, plain, 14f, WHITE, clear); y += 18f }
    y = foot - (credit.size - 1) * 14f
    for (r in credit) { text(c, r, 20f, y, plain, 10.5f, WHITE, 0.95f); y += 14f }
  }

  /** A postcard lying on the whole trip: the photo, the trip's own map as its stamp, and the day as its postmark. */
  private fun end(c: Canvas, x: JSONObject, t: Int) {
    val k = min(1f, t / x.getInt("ms").toFloat())
    if (x.isNull("ground")) { grade(c, 0f, H, skies, floatArrayOf(0f, 0.5f, 1f)) } else { aim(x, k); val lines = x.getJSONArray("lines"); ground(c, x) { for (i in 0 until lines.length()) way(c, lines.getJSONObject(i), 1f, 5.5f) } }
    val skyInk = colour(look.getString("skyText"))
    text(c, "Road Less Travelled", 22f, 52f, big, 27f, skyInk, 1f)

    val drop = soft(t / 900f); val pad = 11f; val cw = 322f; val pw = cw - 2 * pad; val ph = 300f; val stamp = x.optJSONObject("stamp"); val pic = if (x.isNull("uri")) null else photo(x.getString("uri")); val stamped = pic != null && stamp != null
    val notes = x.getJSONArray("small").let { a -> List(a.length()) { a.getString(it) } }.flatMap { wrap(it, plain, 9f, pw - 4) }
    val line = x.getString("hand"); val (rows, size) = fit(x.getString("head"), pw - (if (stamped) 96f else 8f), 29f, 19f, 2)
    val strip = 16f + rows.size * size * 0.98f + (if (line.isEmpty()) 0f else 30f); val ch = pad + ph + max(strip, if (stamped) 78f else 0f) + 10f + notes.size * 12f + 6f
    c.save(); c.translate(W / 2, 84f + ch / 2 + (1 - drop) * 60f); c.rotate(-2.5f + (1 - drop) * 5f); val z = 1f + (1 - drop) * 0.06f; c.scale(z, z)
    if (drop < 1f) c.saveLayerAlpha(RectF(-W, -H, W, H), (255 * drop).toInt()) else c.save()
    c.translate(-cw / 2, -ch / 2)
    for (d in 1..4) { fill.color = 0x12000000; c.drawRoundRect(RectF(-1f * d, 3f * d, cw + 1f * d, ch + 4f * d), 6f, 6f, fill) }
    fill.color = CARD; c.drawRoundRect(RectF(0f, 0f, cw, ch), 5f, 5f, fill)
    c.save(); c.clipPath(Path().apply { addRoundRect(RectF(pad, pad, pad + pw, pad + ph), 3f, 3f, Path.Direction.CW) })
    if (pic != null) cover(c, pic, pad, pad, pad + pw, pad + ph, 0.5f, 1.01f)
    else if (stamp != null) chart(c, stamp, pad, pad, pw, ph, 5f, 1.25f)
    else { fill.color = colour(look.getString("sea")); c.drawRect(pad, pad, pad + pw, pad + ph, fill) }
    c.restore()
    // the photo is left alone: the words are on the card's own white
    var y = pad + ph + 12f + size * 0.8f
    for (r in rows) { text(c, r, pad + 3f, y, big, size, INK, 1f); y += size * 0.98f }
    if (line.isNotEmpty()) text(c, line, pad + 4f, y + 2f, hand, 26f, colour(look.getString("sea")).let { if (look.getBoolean("night")) INK else it }, 1f)
    if (stamped) {
      val w0 = 58f; val h0 = 70f; c.save(); c.translate(pad + pw - w0 - 12f, pad + ph - 20f); c.rotate(4f, w0 / 2, h0 / 2)
      c.save(); c.translate(1.5f, 2.5f); fill.color = 0x40000000; c.drawPath(teeth(w0, h0), fill); c.restore()
      fill.color = CARD; c.drawPath(teeth(w0, h0), fill)
      c.save(); c.clipRect(0f, 0f, w0, h0); chart(c, stamp!!, 0f, 0f, w0, h0, 2.6f, 1f); c.restore(); c.restore()
    }
    val hit = soft((t - 1_250) / 450f); val day = x.getString("day")
    if (hit > 0f && day.isNotEmpty()) {
      c.save(); c.translate(if (stamped) pad + pw - 82f else pad + pw - 44f, pad + ph + (if (stamped) 45f else -40f)); c.rotate(-12f)
      val col = alpha(INK, 0.78f * hit); if (!stamped) { fill.color = alpha(CARD, 0.92f * hit); c.drawCircle(0f, 0f, 30f, fill) }
      stroke.color = col; stroke.strokeWidth = 1.6f; c.drawCircle(0f, 0f, 27f, stroke); stroke.strokeWidth = 1f; c.drawCircle(0f, 0f, 18f, stroke)
      val round = "ROAD LESS TRAVELLED  •  "; set(plain, 6f); ink.textSize = 6f * 128f / ink.measureText(round); ink.color = col
      c.drawTextOnPath(round, Path().apply { addArc(RectF(-20.4f, -20.4f, 20.4f, 20.4f), 180f, 359f) }, 0f, 0f, ink)
      middle(c, day, 0f, 2.4f, big, 10.5f, col); middle(c, x.getString("year"), 0f, 10.5f, plain, 7f, col)
      if (stamped) { stroke.strokeWidth = 1.5f; for (r in 0 until 4) { val wy = -12f + r * 8f; c.drawPath(Path().apply { moveTo(30f, wy); for (q in 0 until 3) { val l = 30f + q * 16f; quadTo(l + 4f, wy - 3.6f, l + 8f, wy); quadTo(l + 12f, wy + 3.6f, l + 16f, wy) } }, stroke) } }
      c.restore()
    }
    var ny = ch - 6f - (notes.size - 1) * 12f - 4f
    for (r in notes) { text(c, r, pad + 2f, ny, plain, 9f, INK, 1f); ny += 12f }
    c.restore(); c.restore()
  }
  /** The trip's own flat map in a frame, with the way travelled across it. */
  private fun chart(c: Canvas, m: JSONObject, l: Float, t: Float, wide: Float, tall: Float, line: Float, closer: Float) {
    fill.color = land; c.drawRect(l, t, l + wide, t + tall, fill)
    // 400 of the picture's points fill the frame's height, more or less
    val z = max(tall / 410f, wide / 340f) * closer.coerceAtMost(1f); val px = side * z; val x0 = l + (wide - px) / 2; val y0 = t + (tall - px) / 2
    square(m.getInt("map"))?.let { c.drawBitmap(it, null, RectF(x0, y0, x0 + px, y0 + px), smooth) }
    val a = m.getJSONArray("lines")
    for (pass in 0..1) for (i in 0 until a.length()) {
      val q = a.getJSONObject(i); val p = nums(q.getJSONArray("pts")); if (p.size < 4) continue
      val path = Path().apply { moveTo(x0 + p[0] * px, y0 + p[1] * px); for (j in 1 until p.size / 2) lineTo(x0 + p[j * 2] * px, y0 + p[j * 2 + 1] * px) }
      stroke.color = if (pass == 0) edge else colour(q.getString("color")); stroke.strokeWidth = if (pass == 0) line * 1.7f else line; c.drawPath(path, stroke)
    }
  }
  private fun teeth(w0: Float, h0: Float) = Path().apply {
    val e = 6f; addRect(RectF(-e, -e, w0 + e, h0 + e), Path.Direction.CW)
    val nx = 11; val ny = 13
    for (i in 0..nx) { val x = -e + (w0 + 2 * e) * i / nx; addCircle(x, -e, 2f, Path.Direction.CW); addCircle(x, h0 + e, 2f, Path.Direction.CW) }
    for (i in 0..ny) { val y = -e + (h0 + 2 * e) * i / ny; addCircle(-e, y, 2f, Path.Direction.CW); addCircle(w0 + e, y, 2f, Path.Direction.CW) }
  }

  // ───────────────────────── words
  private fun pill(c: Canvas, t: String, y: Float) {
    set(plain, 11f); val wide = ink.measureText(t)
    fill.color = 0xC8000000.toInt(); c.drawRoundRect(RectF((W - wide) / 2 - 9, y - 12f, (W + wide) / 2 + 9, y + 5f), 9f, 9f, fill); middle(c, t, W / 2, y, plain, 11f, WHITE)
  }
  private fun set(face: Typeface, size: Float) { ink.typeface = face; ink.textSize = size; ink.letterSpacing = if (face === big) -0.02f else 0f }
  private fun text(c: Canvas, t: String, x: Float, y: Float, face: Typeface, size: Float, color: Int, clear: Float) { set(face, size); ink.color = alpha(color, clear * ((color ushr 24) / 255f)); c.drawText(t, x, y, ink) }
  private fun middle(c: Canvas, t: String, x: Float, y: Float, face: Typeface, size: Float, color: Int) { set(face, size); ink.color = color; c.drawText(t, x - ink.measureText(t) / 2, y, ink) }
  /** Words on the map keep a rim of the ground's own light or dark, so they read over anything. */
  private fun ringed(c: Canvas, t: String, x: Float, y: Float, face: Typeface, size: Float, clear: Float) {
    set(face, size); ink.style = Paint.Style.STROKE; ink.strokeJoin = Paint.Join.ROUND; ink.strokeWidth = max(2.4f, size * 0.13f); ink.color = alpha(halo, clear * 0.85f); c.drawText(t, x, y, ink); ink.style = Paint.Style.FILL
    text(c, t, x, y, face, size, words, clear)
  }
  /** The biggest these words can be in so many lines without breaking one. */
  private fun fit(t: String, room: Float, most: Float, least: Float, lines: Int): Pair<List<String>, Float> {
    var size = most
    while (true) {
      val rows = wrap(t, big, size, room)
      if (size <= least || (rows.size <= lines && rows.all { ink.measureText(it) <= room })) {
        if (rows.size <= lines) return rows.map { cut(it, room) } to size
        return (rows.take(lines - 1) + cut(rows.drop(lines - 1).joinToString(" "), room)) to size
      }
      size -= 2f
    }
  }
  private fun cut(t: String, room: Float): String { if (ink.measureText(t) <= room) return t; var n = t.length; while (n > 1 && ink.measureText(t.take(n).trimEnd() + "…") > room) n--; return t.take(n).trimEnd() + "…" }
  private fun wrap(t: String, face: Typeface, size: Float, room: Float): List<String> {
    set(face, size); val out = ArrayList<String>(); var row = ""
    for (word in t.split(' ').filter { it.isNotEmpty() }) { val next = if (row.isEmpty()) word else "$row $word"; if (row.isNotEmpty() && ink.measureText(next) > room) { out.add(row); row = word } else row = next }
    if (row.isNotEmpty()) out.add(row)
    return out.ifEmpty { listOf("") }
  }
  private fun soft(k: Float) = min(1f, max(0f, k)).let { it * it * (3 - 2 * it) }
  private fun ease(k: Float) = 1 - (1 - k) * (1 - k) * (1 - k)
  private fun alpha(c: Int, a: Float) = (c and 0xFFFFFF) or ((255 * min(1f, max(0f, a))).toInt() shl 24)
  private fun JSONArray.f(i: Int) = getDouble(i).toFloat()
  private fun JSONObject.f(k: String) = getDouble(k).toFloat()
  private fun colour(hex: String) = (0xFF000000 or hex.removePrefix("#").toLong(16)).toInt()

  companion object {
    const val SWAP = 700
    val WHITE = 0xFFFFFFFF.toInt(); val CARD = 0xFFFFFDF8.toInt(); val INK = 0xFF2A1410.toInt()
    fun frames(ms: Int, fps: Int) = ceil(ms * fps / 1000.0).toInt()
  }
}
