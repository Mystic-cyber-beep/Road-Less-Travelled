package app.roadlesstravelled.ask

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import expo.modules.interfaces.permissions.Permissions
import expo.modules.interfaces.permissions.PermissionsStatus
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Hears one question and hands back the words. The sound goes to the phone's own recogniser and never comes here. Without the microphone
 * permission, which only a build made with EXPO_PUBLIC_ASK=1 has (plugins/withAsk.js), none of this can do anything.
 */
class AskModule : Module() {
  private val main = Handler(Looper.getMainLooper())
  private var ears: SpeechRecognizer? = null
  private var waiting: Promise? = null
  private var heard: List<String> = emptyList()
  private var limit: Runnable? = null

  private val context: Context? get() = appContext.reactContext
  private fun onDevice(c: Context) = Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(c)

  override fun definition() = ModuleDefinition {
    Name("RltAsk")

    Function("state") { _: String ->
      val c = context
      val own = c != null && onDevice(c)
      val allowed = c != null && c.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
      // Android doesn't say whether it was asked before without an open screen: asking again is answered at once when it was refused for good
      mapOf("any" to (c != null && (own || SpeechRecognizer.isRecognitionAvailable(c))), "onDevice" to own, "allowed" to if (allowed) "yes" else "not asked")
    }

    AsyncFunction("allow") { promise: Promise ->
      val p: Permissions? = appContext.permissions
      if (p == null) promise.resolve(false)
      else p.askForPermissions({ r -> promise.resolve(r[Manifest.permission.RECORD_AUDIO]?.status == PermissionsStatus.GRANTED) }, Manifest.permission.RECORD_AUDIO)
    }

    AsyncFunction("listen") { language: String, online: Boolean, names: List<String>, promise: Promise ->
      main.post { begin(language, online, names, promise) }
      Unit
    }

    AsyncFunction("stop") { main.post { finish(null) }; Unit }

    OnActivityEntersBackground { main.post { finish(null) } }
    OnDestroy { main.post { finish(null) } }
  }

  private fun begin(language: String, online: Boolean, names: List<String>, promise: Promise) {
    finish(null)
    val c = context
    if (c == null) { promise.reject(CodedException("ears", "No app to listen for", null)); return }
    val own = onDevice(c)
    if (!own && !online) { promise.reject(CodedException("language", "Not on this phone itself", null)); return }
    try {
      // the phone's own, or the one that may send the sound away, and that only when they said yes to it
      val r = if (own && !online && Build.VERSION.SDK_INT >= 31) SpeechRecognizer.createOnDeviceSpeechRecognizer(c) else SpeechRecognizer.createSpeechRecognizer(c)
      ears = r; waiting = promise; heard = emptyList()
      r.setRecognitionListener(Hears())
      r.startListening(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_WEB_SEARCH)
        putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
        putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5)
        putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
        if (!online) putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
        if (Build.VERSION.SDK_INT >= 33) putStringArrayListExtra(RecognizerIntent.EXTRA_BIASING_STRINGS, ArrayList(names))
      })
      limit = Runnable { ears?.stopListening(); main.postDelayed({ if (waiting === promise) finish(null) }, 2500) }.also { main.postDelayed(it, 14_000) }
    } catch (e: Exception) {
      if (waiting != null) finish("ears") else promise.reject(CodedException("ears", "Couldn't listen", null))
    }
  }

  private fun tone(kind: Int) {
    try {
      val t = ToneGenerator(AudioManager.STREAM_MUSIC, 70)
      t.startTone(kind, 140)
      main.postDelayed({ t.release() }, 400)
    } catch (_: RuntimeException) { /* no room for a sound just now: the sign on the screen still shows */ }
  }

  /** The microphone is let go of first, then the words are handed back. */
  private fun finish(failed: String?) {
    val p = waiting ?: return
    waiting = null
    limit?.let { main.removeCallbacks(it) }; limit = null
    ears?.let { try { it.cancel(); it.destroy() } catch (_: Exception) { } }; ears = null
    tone(ToneGenerator.TONE_PROP_ACK)
    val words = heard; heard = emptyList()
    if (failed != null) p.reject(CodedException(failed, "Couldn't listen", null)) else p.resolve(words)
  }

  private inner class Hears : RecognitionListener {
    private fun take(b: Bundle?) { b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.filter { it.isNotBlank() }?.let { if (it.isNotEmpty()) heard = it } }
    override fun onReadyForSpeech(params: Bundle?) { tone(ToneGenerator.TONE_PROP_BEEP) }
    override fun onPartialResults(partial: Bundle?) { take(partial) }
    override fun onResults(results: Bundle?) { take(results); finish(null) }
    override fun onError(error: Int) {
      when (error) {
        SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> finish(null)
        12, 13 -> finish("language") // ERROR_LANGUAGE_NOT_SUPPORTED, ERROR_LANGUAGE_UNAVAILABLE (Android 12 and later)
        else -> finish(if (heard.isEmpty()) "ears" else null)
      }
    }
    override fun onBeginningOfSpeech() {}
    override fun onRmsChanged(rms: Float) {}
    override fun onBufferReceived(buffer: ByteArray?) {}
    override fun onEndOfSpeech() {}
    override fun onEvent(type: Int, params: Bundle?) {}
  }
}
