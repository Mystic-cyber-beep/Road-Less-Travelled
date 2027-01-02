package app.roadlesstravelled.voice

import android.app.NotificationManager
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.HandlerThread
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.util.Locale

/**
 * Says one direction at a time. Three things expo-speech doesn't do on Android, each of which can make directions silent in a car:
 *  - it says the sound is navigation guidance and asks for everything else to be turned down meanwhile. Without that it is ordinary media, which
 *    a car plays only while it is set to play the phone, and not over its radio;
 *  - it can come out of the phone's own speaker with the phone connected to a car: made into a small file in the app's private cache, played
 *    there, and deleted;
 *  - the phone's voice is never shut when the app's page closes (the recording keeps the app alive then, and expo-speech stays silent from that
 *    moment on, without an error), and one that has died is opened again.
 * Everything here happens on a thread of its own, and whatever goes wrong is an answer, never a crash: the recording is in this same app.
 */
class VoiceModule : Module() {
  private class Job(val id: String, val text: String, val voice: String?, val language: String?, val rate: Float, val phone: Boolean, val promise: Promise) {
    var file: File? = null; var from: String? = null; var again = false; var over = false
    /** said back with the answer: a file on the phone's own speaker, or the voice itself; and that it did begin */
    var by = "live"; var began = false
  }

  private val thread = HandlerThread("rlt-voice").apply { start() }
  private val work = Handler(thread.looper)
  /** How many are waiting or being said. */
  private val busy = java.util.concurrent.atomic.AtomicInteger()
  private var tts: TextToSpeech? = null
  private var ready = false
  private val whenReady = ArrayList<(Boolean) -> Unit>()
  private var job: Job? = null
  private var player: MediaPlayer? = null
  private var focus: AudioFocusRequest? = null
  private val context: Context? get() = appContext.reactContext?.applicationContext
  private val audio: AudioManager? get() = context?.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
  private val guidance: AudioAttributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()

  override fun definition() = ModuleDefinition {
    Name("RltVoice")

    OnCreate { on { folder()?.listFiles()?.forEach { it.delete() } } } // one left behind by an app closed in the middle of a word

    AsyncFunction("state") { promise: Promise ->
      on({ promise.resolve(mapOf("volume" to 1.0, "silent" to false, "outside" to emptyList<String>(), "car" to false, "aids" to false, "playing" to false)) }) { promise.resolve(state()) }
    }

    AsyncFunction("voices") { promise: Promise ->
      on({ promise.resolve(emptyList<Map<String, Any>>()) }) {
        open { ok -> promise.resolve(if (ok) try { tts?.voices?.map { record(it) } ?: emptyList() } catch (_: Exception) { emptyList() } else emptyList<Map<String, Any>>()) }
      }
    }

    AsyncFunction("say") { text: String, voice: String?, language: String?, rate: Float, phone: Boolean, promise: Promise ->
      busy.incrementAndGet()
      val j = Job("rlt-${System.nanoTime()}", text, voice, language, rate, phone, promise)
      on({ finish(j, "failed") }) {
        job?.let { finish(it, "newer") }
        job = j
        begin(j)
      }
      Unit
    }

    /** Lines made once and kept on the phone, one after the other as one line: a character's voice (docs/voices). */
    AsyncFunction("play") { files: List<String>, phone: Boolean, promise: Promise ->
      busy.incrementAndGet()
      val j = Job("rlt-${System.nanoTime()}", "", null, null, 1f, phone, promise)
      on({ finish(j, "failed") }) {
        job?.let { finish(it, "newer") }
        job = j
        if (files.isEmpty()) finish(j, "failed") else { j.by = "clips"; hold(); later(j, 45_000) { finish(j, "failed") }; clip(j, files, 0) }
      }
      Unit
    }

    AsyncFunction("stop") { promise: Promise -> on({ promise.resolve(null) }) { job?.let { finish(it, "stopped") }; promise.resolve(null) } }

    Function("speaking") { busy.get() > 0 }

    OnDestroy { on { job?.let { finish(it, "stopped") }; close(); thread.quitSafely() } }
  }

  /** On our own thread, with nothing that goes wrong getting any further. */
  private fun on(failed: () -> Unit = { job?.let { finish(it, "failed") } }, f: () -> Unit) {
    val sent = work.post { try { f() } catch (_: Throwable) { try { failed() } catch (_: Throwable) { } } }
    if (!sent) try { failed() } catch (_: Throwable) { }
  }
  private fun later(j: Job, ms: Long, f: () -> Unit) { work.postDelayed({ if (job === j && !j.over) try { f() } catch (_: Throwable) { finish(j, "failed") } }, ms) }

  // ——— what the phone is connected to

  private fun kind(type: Int): String = when (type) {
    AudioDeviceInfo.TYPE_BUILTIN_SPEAKER, AudioDeviceInfo.TYPE_BUILTIN_EARPIECE, 24 /* the speaker, kept safe for ears */, AudioDeviceInfo.TYPE_TELEPHONY, AudioDeviceInfo.TYPE_UNKNOWN -> "phone"
    AudioDeviceInfo.TYPE_BLUETOOTH_A2DP, AudioDeviceInfo.TYPE_BLUETOOTH_SCO, 23 /* hearing aid */, 26, 27, 30 /* Bluetooth LE */ -> "bluetooth"
    AudioDeviceInfo.TYPE_WIRED_HEADSET, AudioDeviceInfo.TYPE_WIRED_HEADPHONES, AudioDeviceInfo.TYPE_AUX_LINE, AudioDeviceInfo.TYPE_LINE_ANALOG, AudioDeviceInfo.TYPE_LINE_DIGITAL -> "wired"
    AudioDeviceInfo.TYPE_USB_DEVICE, AudioDeviceInfo.TYPE_USB_ACCESSORY, 22 /* USB headset */ -> "usb"
    else -> "other"
  }
  private fun outputs(): List<AudioDeviceInfo> = try { audio?.getDevices(AudioManager.GET_DEVICES_OUTPUTS)?.toList() ?: emptyList() } catch (_: Exception) { emptyList() }
  private fun outside(): List<String> = outputs().map { kind(it.type) }.filter { it != "phone" }.distinct()
  /** Android Auto's own answer, the one androidx.car.app's CarConnection reads: 2 is a phone shown on a car's screen. */
  private fun inCar(): Boolean = try {
    context?.contentResolver?.query(Uri.parse("content://androidx.car.app.connection"), arrayOf("CarConnectionState"), null, null, null)?.use { c ->
      val i = c.getColumnIndex("CarConnectionState"); i >= 0 && c.moveToNext() && c.getInt(i) > 0
    } ?: false
  } catch (_: Exception) { false }

  private fun state(): Map<String, Any> {
    val a = audio
    val max = a?.getStreamMaxVolume(AudioManager.STREAM_MUSIC) ?: 0
    val quiet = (context?.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager)?.currentInterruptionFilter == NotificationManager.INTERRUPTION_FILTER_NONE
    return mapOf(
      "volume" to if (a == null || max <= 0) 1.0 else a.getStreamVolume(AudioManager.STREAM_MUSIC).toDouble() / max,
      "silent" to quiet, "outside" to outside(), "car" to inCar(), "aids" to outputs().any { it.type == 23 }, "playing" to (a?.isMusicActive ?: false))
  }

  // ——— the phone's voice

  private fun open(then: (Boolean) -> Unit) {
    if (ready && tts != null) { then(true); return }
    whenReady.add(then)
    if (tts != null) return // on its way
    val c = context ?: return opened(false)
    var made: TextToSpeech? = null
    // Android may answer before it has even handed the voice over, so the answer waits its turn
    val t = TextToSpeech(c) { status -> on { if (made != null && tts === made) opened(status == TextToSpeech.SUCCESS) } }
    made = t; tts = t
    t.setOnUtteranceProgressListener(Told())
    work.postDelayed({ if (tts === t && !ready) opened(false) }, 8_000)
  }
  private fun opened(ok: Boolean) {
    ready = ok
    if (!ok) close()
    val all = ArrayList(whenReady); whenReady.clear()
    all.forEach { try { it(ok) } catch (_: Throwable) { job?.let { j -> finish(j, "failed") } } }
  }
  private fun close() { try { tts?.shutdown() } catch (_: Exception) { }; tts = null; ready = false }

  private fun record(v: Voice): Map<String, Any> = mapOf(
    "identifier" to v.name, "name" to v.name, "quality" to if (v.quality > Voice.QUALITY_NORMAL) "Enhanced" else "Default", "language" to said(v.locale))
  /** Samsung's voices say "eng-AUS" where others say "en-AU". */
  private fun said(l: Locale): String {
    val lang = Locale.getISOLanguages().firstOrNull { it == l.language || short { Locale(it).isO3Language } == l.language } ?: l.language
    val land = Locale.getISOCountries().firstOrNull { it == l.country || short { Locale("", it).isO3Country } == l.country } ?: l.country
    return if (land.isNullOrEmpty()) lang else "$lang-$land"
  }
  private fun short(f: () -> String): String? = try { f() } catch (_: Exception) { null }

  private fun begin(j: Job) = open { ok ->
    if (job === j && !j.over) { if (ok) speak(j) else finish(j, "none") }
  }

  private fun speak(j: Job) {
    val t = tts ?: return finish(j, "none")
    t.setSpeechRate(j.rate)
    if (j.voice != null) {
      val v = try { t.voices?.firstOrNull { it.name == j.voice } } catch (_: Exception) { null }
      if (v == null || t.setVoice(v) != TextToSpeech.SUCCESS) { if (!reopen(j)) finish(j, "voice"); return }
    } else t.setLanguage(j.language?.let { Locale.forLanguageTag(it) } ?: Locale.getDefault())
    t.setAudioAttributes(guidance)
    hold()
    val out = outside()
    if (j.phone && Build.VERSION.SDK_INT >= 28 && (out.isNotEmpty() || inCar())) make(j, t) else direct(j, t, out.isNotEmpty())
  }

  /** The voice that answers nothing has gone: one new one, once. */
  private fun reopen(j: Job): Boolean {
    if (j.again) return false
    j.again = true
    close(); begin(j)
    return true
  }

  private fun direct(j: Job, t: TextToSpeech, far: Boolean) {
    // a sound system that was asleep swallows the first half second
    if (far) t.playSilentUtterance(350, TextToSpeech.QUEUE_FLUSH, null)
    if (t.speak(j.text, if (far) TextToSpeech.QUEUE_ADD else TextToSpeech.QUEUE_FLUSH, null, j.id) != TextToSpeech.SUCCESS) { if (!reopen(j)) finish(j, "failed"); return }
    later(j, 45_000) { finish(j, "failed") }
  }

  /** For the phone's own speaker: Android's voice can't be told where to come out, a file can. */
  private fun make(j: Job, t: TextToSpeech) {
    val dir = folder() ?: return direct(j, t, true)
    val f = File(dir, "${j.id}.wav")
    j.file = f
    if (t.synthesizeToFile(j.text, Bundle(), f, j.id) != TextToSpeech.SUCCESS) { if (!reopen(j)) finish(j, "failed"); return }
    later(j, 6_000) { if (player == null && j.file != null) { t.stop(); drop(j); direct(j, t, true) } } // heard late and in the car is better than not at all
    later(j, 45_000) { finish(j, "failed") }
  }

  private fun play(j: Job) {
    val f = j.file ?: return
    val p = MediaPlayer()
    player = p
    p.setAudioAttributes(guidance)
    p.setOnCompletionListener { on { if (player === p) finish(j, "said") } }
    p.setOnErrorListener { _, _, _ -> on { if (player === p) finish(j, "failed") }; true }
    f.inputStream().use { p.setDataSource(it.fd) }
    p.prepare()
    if (Build.VERSION.SDK_INT >= 28) outputs().firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }?.let { p.setPreferredDevice(it) }
    p.start()
    j.by = "file"; j.began = true
    // where it really came out, as Android tells it
    if (Build.VERSION.SDK_INT >= 28) later(j, 300) { try { j.from = player?.routedDevice?.let { kind(it.type) } } catch (_: Exception) { } }
  }

  private fun clip(j: Job, files: List<String>, i: Int) {
    val was = player
    if (i >= files.size) { finish(j, "said"); return }
    val c = context ?: return finish(j, "failed")
    val p = MediaPlayer()
    player = p
    try { was?.release() } catch (_: Exception) { }
    p.setAudioAttributes(guidance)
    p.setOnCompletionListener { on { if (player === p) clip(j, files, i + 1) } }
    p.setOnErrorListener { _, _, _ -> on { if (player === p) finish(j, "failed") }; true }
    p.setDataSource(c, Uri.parse(files[i]))
    p.prepare()
    if (j.phone && Build.VERSION.SDK_INT >= 28) outputs().firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }?.let { p.setPreferredDevice(it) }
    p.start()
    j.began = true
    if (i == 0 && Build.VERSION.SDK_INT >= 28) later(j, 200) { try { j.from = player?.routedDevice?.let { kind(it.type) } } catch (_: Exception) { } }
  }

  private inner class Told : UtteranceProgressListener() {
    private fun of(id: String?, f: (Job) -> Unit) = on { job?.let { if (it.id == id && !it.over) f(it) } }
    override fun onStart(id: String?) = of(id) { if (it.file == null) it.began = true }
    override fun onDone(id: String?) = of(id) { if (it.file != null) play(it) else finish(it, "said") }
    @Deprecated("Android asks for it all the same")
    override fun onError(id: String?) = of(id) { finish(it, if (it.voice != null) "voice" else "failed") }
    override fun onError(id: String?, why: Int) = of(id) { finish(it, if (it.voice != null) "voice" else "failed") }
  }

  // ——— everything else a little quieter meanwhile. Refused (in a phone call, say), it speaks all the same: a turn is worth hearing

  private val old = AudioManager.OnAudioFocusChangeListener { }
  private fun hold() {
    if (Build.VERSION.SDK_INT >= 26) {
      if (focus != null) return
      val r = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(guidance).setWillPauseWhenDucked(false).setOnAudioFocusChangeListener(old, work).build()
      focus = r
      try { audio?.requestAudioFocus(r) } catch (_: Exception) { }
    } else try { @Suppress("DEPRECATION") audio?.requestAudioFocus(old, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK) } catch (_: Exception) { }
  }
  private fun letGo() {
    if (Build.VERSION.SDK_INT >= 26) focus?.let { try { audio?.abandonAudioFocusRequest(it) } catch (_: Exception) { } }
    else try { @Suppress("DEPRECATION") audio?.abandonAudioFocus(old) } catch (_: Exception) { }
    focus = null
  }

  private fun folder(): File? = context?.cacheDir?.let { File(it, "rlt-voice") }?.takeIf { it.isDirectory || it.mkdirs() }
  private fun drop(j: Job) { try { j.file?.delete() } catch (_: Exception) { }; j.file = null }

  private fun finish(j: Job, how: String) {
    if (j.over) return
    j.over = true
    if (job === j) job = null
    if (how != "said") try { tts?.stop() } catch (_: Exception) { }
    player?.let { try { it.release() } catch (_: Exception) { } }; player = null
    drop(j)
    letGo()
    busy.decrementAndGet()
    j.promise.resolve(mapOf("how" to how, "from" to j.from, "by" to j.by, "began" to j.began))
  }
}
