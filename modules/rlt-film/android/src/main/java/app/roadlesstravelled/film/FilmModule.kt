package app.roadlesstravelled.film

import android.content.ContentValues
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.graphics.Typeface
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean

/** Everything here stays on the phone. The file is only ever put where the person asks. */
class FilmModule : Module() {
  private val ctx get() = requireNotNull(appContext.reactContext) { "no context" }.applicationContext
  @Volatile private var done = 0f
  @Volatile private var stop = false
  private val busy = AtomicBoolean(false)

  override fun definition() = ModuleDefinition {
    Name("RltFilm")
    Function("progress") { done.toDouble() }
    Function("cancel") { stop = true }
    AsyncFunction("make") { json: String ->
      check(busy.compareAndSet(false, true)) { "already making one" }
      try {
        done = 0f; stop = false
        val plan = JSONObject(json)
        val dir = File(ctx.cacheDir, "films").apply { mkdirs(); listFiles()?.forEach { it.delete() } } // one at a time: an old one never piles up
        val out = File(dir, "film-${System.currentTimeMillis()}.mp4")
        try { Encoder.write(Painter(plan, { u, ground -> load(ctx, u, ground) }, { face(ctx, it) }), plan.getInt("fps"), out) { done = it; !stop } }
        catch (e: Throwable) { out.delete(); throw if (e is OutOfMemoryError) IllegalStateException("not enough memory") else e }
        Uri.fromFile(out).toString()
      } finally { busy.set(false) }
    }
    AsyncFunction("keep") { file: String, name: String -> keep(ctx, File(requireNotNull(Uri.parse(file).path)), name) }
  }

  /** Android 10 and later let an app add its own video to the gallery without asking for the person's photos. */
  private fun keep(ctx: Context, file: File, name: String): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false
    val r = ctx.contentResolver
    val v = ContentValues().apply {
      put(MediaStore.Video.Media.DISPLAY_NAME, name); put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
      put(MediaStore.Video.Media.RELATIVE_PATH, "${Environment.DIRECTORY_MOVIES}/Road Less Travelled"); put(MediaStore.Video.Media.IS_PENDING, 1)
    }
    val uri = r.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, v) ?: return false
    try {
      requireNotNull(r.openOutputStream(uri)).use { o -> file.inputStream().use { it.copyTo(o) } }
      r.update(uri, ContentValues().apply { put(MediaStore.Video.Media.IS_PENDING, 0) }, null, null)
      return true
    } catch (e: Exception) { r.delete(uri, null, null); throw e }
  }

  /** A file on this phone, or a picture that came with the app. Never bigger than the video needs, and the right way up. */
  private fun load(ctx: Context, uri: String, ground: Boolean): Bitmap? = try {
    if (uri.startsWith("file:") || uri.startsWith("/")) {
      val path = if (uri.startsWith("/")) uri else requireNotNull(Uri.parse(uri).path)
      val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      BitmapFactory.decodeFile(path, o)
      var n = 1
      while (maxOf(o.outWidth, o.outHeight) / (n * 2) >= 1280) n *= 2
      val b = BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = n; if (ground) inPreferredConfig = Bitmap.Config.RGB_565 })
      // a map picture comes at the screen's own sharpness: no more of it is kept than the video can show
      if (ground && b != null) return (if (b.width > 1700) Bitmap.createScaledBitmap(b, 1552, 1552, true) else b).apply { setHasMipMap(true) }
      val turn = when (ExifInterface(path).getAttributeInt(ExifInterface.TAG_ORIENTATION, 0)) { 6 -> 90f; 3 -> 180f; 8 -> 270f; else -> 0f }
      if (b == null || turn == 0f) b else Bitmap.createBitmap(b, 0, 0, b.width, b.height, Matrix().apply { postRotate(turn) }, true)
    } else if (uri.contains(":")) null // nothing is ever fetched
    else {
      val res = ctx.resources
      val id = res.getIdentifier(uri, "drawable", ctx.packageName).takeIf { it != 0 } ?: res.getIdentifier(uri, "raw", ctx.packageName)
      if (id == 0) null else BitmapFactory.decodeResource(res, id, BitmapFactory.Options().apply { inScaled = false })
    }
  } catch (_: Exception) { null }

  /** The app's own lettering. In a finished app it is a raw resource; anything else falls back to the phone's. */
  private fun face(ctx: Context, name: String): Typeface? = try {
    val id = if (name.contains(":")) 0 else ctx.resources.getIdentifier(name, "raw", ctx.packageName)
    if (id == 0) null else {
      val f = File(File(ctx.cacheDir, "films").apply { mkdirs() }, "$name.ttf")
      ctx.resources.openRawResource(id).use { i -> f.outputStream().use { i.copyTo(it) } }
      Typeface.createFromFile(f)
    }
  } catch (_: Exception) { null }
}
