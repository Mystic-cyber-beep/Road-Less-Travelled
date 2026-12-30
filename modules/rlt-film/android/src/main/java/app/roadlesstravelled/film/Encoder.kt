package app.roadlesstravelled.film

import android.graphics.Bitmap
import android.graphics.Canvas
import android.media.Image
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMuxer
import java.io.File
import java.nio.ByteBuffer

/** The phone's own H.264 encoder, one frame at a time. No other library, no sound, no location in the file. */
object Encoder {
  class Stopped : Exception("stopped")

  fun write(p: Painter, fps: Int, out: File, going: (Float) -> Boolean) {
    val format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, p.w, p.h).apply {
      setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible)
      setInteger(MediaFormat.KEY_BIT_RATE, 5_000_000)
      setInteger(MediaFormat.KEY_FRAME_RATE, fps)
      setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 2)
      setInteger(MediaFormat.KEY_COLOR_STANDARD, MediaFormat.COLOR_STANDARD_BT709)
      setInteger(MediaFormat.KEY_COLOR_RANGE, MediaFormat.COLOR_RANGE_LIMITED)
      setInteger(MediaFormat.KEY_COLOR_TRANSFER, MediaFormat.COLOR_TRANSFER_SDR_VIDEO)
    }
    val codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
    var muxer: MediaMuxer? = null
    var muxing = false
    val picture = Bitmap.createBitmap(p.w, p.h, Bitmap.Config.ARGB_8888)
    try {
      codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
      codec.start()
      muxer = MediaMuxer(out.path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
      val canvas = Canvas(picture)
      val argb = IntArray(p.w * p.h)
      val info = MediaCodec.BufferInfo()
      val frames = Painter.frames(p.ms, fps)
      var next = 0
      var track = -1
      var quiet = System.nanoTime()
      while (true) {
        if (next <= frames) {
          val i = codec.dequeueInputBuffer(10_000)
          if (i >= 0) {
            val at = next * 1_000_000L / fps
            if (next == frames) codec.queueInputBuffer(i, 0, 0, at, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
            else {
              if (!going(next / frames.toFloat())) throw Stopped()
              p.draw(canvas, (next * 1000L / fps).toInt())
              picture.getPixels(argb, 0, p.w, 0, 0, p.w, p.h)
              val size = codec.getInputBuffer(i)!!.capacity() // asked first: the image takes the buffer over
              fill(codec.getInputImage(i) ?: throw IllegalStateException("no frame to draw in"), argb, p.w, p.h)
              codec.queueInputBuffer(i, 0, minOf(size, p.w * p.h * 3 / 2), at, 0)
            }
            next++; quiet = System.nanoTime()
          }
        }
        val o = codec.dequeueOutputBuffer(info, if (next > frames) 10_000 else 0)
        if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) { track = muxer.addTrack(codec.outputFormat); muxer.start(); muxing = true; quiet = System.nanoTime() }
        else if (o >= 0) {
          quiet = System.nanoTime()
          if (info.size > 0 && info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG == 0) muxer.writeSampleData(track, codec.getOutputBuffer(o)!!, info)
          codec.releaseOutputBuffer(o, false)
          if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) return
        }
        if (System.nanoTime() - quiet > 20_000_000_000L) throw IllegalStateException("the encoder stopped answering")
      }
    } finally {
      try { codec.stop() } catch (_: Exception) { }
      codec.release()
      if (muxing) try { muxer?.stop() } catch (_: Exception) { }
      try { muxer?.release() } catch (_: Exception) { }
      picture.recycle()
    }
  }

  private fun fill(image: Image, argb: IntArray, w: Int, h: Int) {
    val (y, u, v) = image.planes
    Yuv.fill(argb, w, h, y.buffer, y.rowStride, y.pixelStride, u.buffer, u.rowStride, u.pixelStride, v.buffer, v.rowStride, v.pixelStride)
  }
}

/** Screen colours to video colours (BT.709, limited range), into whatever layout this phone's encoder wants. */
object Yuv {
  fun fill(argb: IntArray, w: Int, h: Int, y: ByteBuffer, yRow: Int, yPix: Int, u: ByteBuffer, uRow: Int, uPix: Int, v: ByteBuffer, vRow: Int, vPix: Int) {
    val y0 = y.position(); val u0 = u.position(); val v0 = v.position()
    for (j in 0 until h) {
      val at = j * w; var to = y0 + j * yRow
      for (i in 0 until w) {
        val c = argb[at + i]; val r = c shr 16 and 255; val g = c shr 8 and 255; val b = c and 255
        y.put(to, (16 + (11966 * r + 40254 * g + 4064 * b + 32768 shr 16)).toByte()); to += yPix
      }
    }
    for (j in 0 until h / 2) for (i in 0 until w / 2) {
      var r = 0; var g = 0; var b = 0
      for (k in 0 until 4) { val c = argb[(j * 2 + (k shr 1)) * w + i * 2 + (k and 1)]; r += c shr 16 and 255; g += c shr 8 and 255; b += c and 255 }
      u.put(u0 + j * uRow + i * uPix, (128 + (-6596 * r - 22189 * g + 28784 * b + 131072 shr 18)).toByte())
      v.put(v0 + j * vRow + i * vPix, (128 + (28784 * r - 26145 * g - 2639 * b + 131072 shr 18)).toByte())
    }
  }
}
