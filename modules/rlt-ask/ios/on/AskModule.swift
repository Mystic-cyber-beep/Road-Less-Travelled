import AVFoundation
import AudioToolbox
import ExpoModulesCore
import Speech

/// Hears one question and hands back the words. The sound goes from the microphone to the phone's own recogniser and is then gone: nothing
/// is written down here. Everything below happens on the main queue.
public class AskModule: Module {
  private static let quietAfterWords = 1.3, nothingSaid = 7.0, longest = 14.0

  private var engine: AVAudioEngine?
  private var request: SFSpeechAudioBufferRecognitionRequest?
  private var task: SFSpeechRecognitionTask?
  private var recognizer: SFSpeechRecognizer?
  private var waiting: Promise?
  private var heard: [String] = []
  private var quiet: DispatchWorkItem?
  private var end: DispatchWorkItem?
  /// Which question this is: an answer to an earlier one is ignored.
  private var turn = 0

  public func definition() -> ModuleDefinition {
    Name("RltAsk")

    Function("state") { (language: String) -> [String: Any] in
      let r = SFSpeechRecognizer(locale: Locale(identifier: language))
      let mic = AVAudioSession.sharedInstance().recordPermission, speech = SFSpeechRecognizer.authorizationStatus()
      let allowed = mic == .granted && speech == .authorized ? "yes" : mic == .denied || speech == .denied || speech == .restricted ? "no" : "not asked"
      return ["any": r != nil, "onDevice": r?.supportsOnDeviceRecognition ?? false, "allowed": allowed]
    }

    AsyncFunction("allow") { (promise: Promise) in
      AVAudioSession.sharedInstance().requestRecordPermission { mic in
        guard mic else { promise.resolve(false); return }
        SFSpeechRecognizer.requestAuthorization { promise.resolve($0 == .authorized) }
      }
    }

    AsyncFunction("listen") { (language: String, online: Bool, names: [String], promise: Promise) in
      self.begin(language, online, names, promise)
    }.runOnQueue(.main)

    AsyncFunction("stop") { self.finish() }.runOnQueue(.main)

    OnAppEntersBackground { DispatchQueue.main.async { self.finish() } }
    OnDestroy { DispatchQueue.main.async { self.finish() } }
  }

  private func begin(_ language: String, _ online: Bool, _ names: [String], _ promise: Promise) {
    finish()
    guard let r = SFSpeechRecognizer(locale: Locale(identifier: language)), r.isAvailable else { promise.reject("language", "No recogniser for this language just now"); return }
    guard online || r.supportsOnDeviceRecognition else { promise.reject("language", "Not on this phone itself"); return }
    turn += 1
    let mine = turn, req = SFSpeechAudioBufferRecognitionRequest(), e = AVAudioEngine()
    req.requiresOnDeviceRecognition = r.supportsOnDeviceRecognition
    req.shouldReportPartialResults = true
    req.taskHint = .search
    req.contextualStrings = names
    do {
      let s = AVAudioSession.sharedInstance()
      try s.setCategory(.playAndRecord, mode: .measurement, options: [.duckOthers, .defaultToSpeaker, .allowBluetooth])
      try s.setActive(true, options: .notifyOthersOnDeactivation)
      let format = e.inputNode.outputFormat(forBus: 0)
      guard format.sampleRate > 0, format.channelCount > 0 else { throw NSError(domain: "ask", code: 1) }
      e.inputNode.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in req.append(buffer) }
      e.prepare()
      try e.start()
    } catch {
      e.inputNode.removeTap(onBus: 0)
      try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
      promise.reject("ears", "The microphone is busy")
      return
    }
    engine = e; request = req; recognizer = r; waiting = promise; heard = []
    AudioServicesPlaySystemSound(1113)
    task = r.recognitionTask(with: req) { [weak self] result, error in
      DispatchQueue.main.async {
        guard let self, self.turn == mine, self.waiting != nil else { return }
        if let result {
          self.heard = Array(result.transcriptions.prefix(5)).map { $0.formattedString }.filter { !$0.isEmpty }
          if result.isFinal { self.finish(); return }
          if !self.heard.isEmpty { self.stopSoon(mine) }
        }
        if error != nil { self.finish() }
      }
    }
    quiet = after(Self.nothingSaid, mine)
    end = after(Self.longest, mine)
  }

  private func stopSoon(_ mine: Int) { quiet?.cancel(); quiet = after(Self.quietAfterWords, mine) }
  private func after(_ seconds: Double, _ mine: Int) -> DispatchWorkItem {
    let w = DispatchWorkItem { [weak self] in if self?.turn == mine { self?.finish() } }
    DispatchQueue.main.asyncAfter(deadline: .now() + seconds, execute: w)
    return w
  }

  /// The microphone is let go of first, then the words are handed back, and music comes back up.
  private func finish() {
    guard let p = waiting else { return }
    waiting = nil; turn += 1
    quiet?.cancel(); end?.cancel(); quiet = nil; end = nil
    engine?.stop(); engine?.inputNode.removeTap(onBus: 0); engine = nil
    request?.endAudio(); request = nil
    task?.cancel(); task = nil; recognizer = nil
    AudioServicesPlaySystemSound(1114)
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    let words = heard; heard = []
    p.resolve(words)
  }
}
