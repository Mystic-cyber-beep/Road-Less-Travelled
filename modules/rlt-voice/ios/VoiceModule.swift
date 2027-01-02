import AVFoundation
import ExpoModulesCore

/// Says one direction at a time, in the app's own sound session: marked as a spoken prompt, which is what Apple has a car play over its radio,
/// or sent to the iPhone's own speaker. Where the iPhone won't give us a session it speaks in one of the system's, as it always did.
/// Nothing is ever listened to here. Everything below happens on the main queue.
public class VoiceModule: Module {
  private let voice = AVSpeechSynthesizer()
  private let ears = Told()
  private var waiting: Promise?
  private var from = "other"
  /// it did begin to speak, and in whose sound session: said back with the answer
  private var began = false
  private var by = "system"
  private var held = false
  /// a line made of sounds kept on the phone: the one playing, and the ones after it
  private var player: AVAudioPlayer?
  private var after: [URL] = []
  private var line = 0
  private var before: (AVAudioSession.Category, AVAudioSession.Mode, AVAudioSession.CategoryOptions)?

  public func definition() -> ModuleDefinition {
    Name("RltVoice")

    OnCreate {
      self.ears.ended = { [weak self] in self?.finish("said") }
      // where it comes out is only sure once it is coming out
      self.ears.started = { [weak self] in self?.began = true; self?.from = self?.route() ?? "other" }
      self.ears.played = { [weak self] p, ok in
        guard let self, self.player === p else { return }
        if ok { self.next() } else { self.finish("failed") }
      }
      self.voice.delegate = self.ears
    }

    AsyncFunction("state") { () -> [String: Any] in
      let s = AVAudioSession.sharedInstance()
      let outs: [String] = s.currentRoute.outputs.map { self.kind($0.portType) }
      let aids = s.currentRoute.outputs.contains { $0.portType == .bluetoothLE }
      return ["volume": Double(s.outputVolume), "silent": false, "outside": outs.filter { $0 != "phone" }, "car": outs.contains("car"), "aids": aids, "playing": s.isOtherAudioPlaying]
    }.runOnQueue(.main)

    AsyncFunction("voices") { () -> [[String: String]] in
      AVSpeechSynthesisVoice.speechVoices().map { v -> [String: String] in
        ["identifier": v.identifier, "name": v.name, "language": v.language, "quality": v.quality == .default ? "Default" : "Enhanced"]
      }
    }

    AsyncFunction("say") { (text: String, chosen: String?, language: String?, rate: Double, phone: Bool, promise: Promise) in
      self.say(text, chosen, language, rate, phone, promise)
    }.runOnQueue(.main)

    AsyncFunction("play") { (files: [String], phone: Bool, promise: Promise) in
      self.play(files, phone, promise)
    }.runOnQueue(.main)

    AsyncFunction("stop") { self.stop("stopped") }.runOnQueue(.main)

    Function("speaking") { () -> Bool in self.voice.isSpeaking || self.player != nil }

    OnDestroy { DispatchQueue.main.async { self.stop("stopped") } }
  }

  private func say(_ text: String, _ chosen: String?, _ language: String?, _ rate: Double, _ phone: Bool, _ promise: Promise) {
    stop("newer")
    let u = AVSpeechUtterance(string: text)
    if let chosen {
      guard let v = AVSpeechSynthesisVoice(identifier: chosen) else { promise.resolve(["how": "voice"]); return }
      u.voice = v
    } else if let language { u.voice = AVSpeechSynthesisVoice(language: language) }
    u.rate = Float(rate) * AVSpeechUtteranceDefaultSpeechRate
    hold(phone)
    voice.usesApplicationAudioSession = held
    waiting = promise
    ears.mine = u
    from = route()
    began = false
    by = held ? "app" : "system"
    voice.speak(u)
    // a phone call can end it without a word to us
    DispatchQueue.main.asyncAfter(deadline: .now() + 45) { [weak self] in if let self, self.ears.mine === u { self.stop("failed") } }
  }

  /// Lines made once and kept on the phone, one after the other as one line: a character's voice (docs/voices).
  private func play(_ files: [String], _ phone: Bool, _ promise: Promise) {
    stop("newer")
    let urls = files.compactMap { URL(string: $0) }
    guard !urls.isEmpty, urls.count == files.count else { promise.resolve(["how": "failed"]); return }
    hold(phone)
    waiting = promise
    ears.mine = nil
    from = route()
    began = false
    by = "clips"
    after = urls
    next()
    let first = player
    line += 1
    let mine = line
    // a phone call pauses it without a word to us
    if first != nil { DispatchQueue.main.asyncAfter(deadline: .now() + 45) { [weak self] in if let self, self.line == mine, self.player != nil { self.stop("failed") } } }
  }
  private func next() {
    guard !after.isEmpty else { finish("said"); return }
    let url = after.removeFirst()
    guard let p = try? AVAudioPlayer(contentsOf: url) else { finish("failed"); return }
    p.delegate = ears
    player = p
    guard p.play() else { finish("failed"); return }
    if !began { began = true; from = route() }
  }

  private func route() -> String { AVAudioSession.sharedInstance().currentRoute.outputs.first.map { self.kind($0.portType) } ?? "other" }

  private func kind(_ p: AVAudioSession.Port) -> String {
    switch p {
    case .builtInSpeaker, .builtInReceiver: return "phone"
    case .bluetoothA2DP, .bluetoothHFP, .bluetoothLE: return "bluetooth"
    case .headphones, .lineOut: return "wired"
    case .usbAudio: return "usb"
    case .carAudio: return "car"
    default: return "other"
    }
  }

  private func hold(_ phone: Bool) {
    let s = AVAudioSession.sharedInstance()
    if before == nil { before = (s.category, s.mode, s.categoryOptions) }
    do {
      // the one kind of session that may be sent to the phone's own speaker with a car connected; it plays only
      if phone {
        try s.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .duckOthers])
      } else {
        try s.setCategory(.playback, mode: .voicePrompt, options: [.duckOthers, .interruptSpokenAudioAndMixWithOthers])
      }
      try s.setActive(true)
      held = true
      if phone { try? s.overrideOutputAudioPort(.speaker) }
    } catch { letGo() }
  }
  private func letGo() {
    let s = AVAudioSession.sharedInstance()
    if held { try? s.setActive(false, options: .notifyOthersOnDeactivation) }
    held = false
    if let b = before { try? s.setCategory(b.0, mode: b.1, options: b.2) }
    before = nil
  }

  private func stop(_ how: String) {
    guard waiting != nil else { return }
    ears.mine = nil
    line += 1
    voice.stopSpeaking(at: .immediate)
    player?.stop()
    finish(how)
  }
  private func finish(_ how: String) {
    guard let p = waiting else { return }
    waiting = nil
    player = nil
    after = []
    letGo()
    p.resolve(["how": how, "from": from, "by": by, "began": began])
  }
}

private class Told: NSObject, AVSpeechSynthesizerDelegate, AVAudioPlayerDelegate {
  var played: ((AVAudioPlayer, Bool) -> Void)?
  var ended: (() -> Void)?
  var started: (() -> Void)?
  var mine: AVSpeechUtterance?
  private func end(_ u: AVSpeechUtterance) {
    DispatchQueue.main.async {
      guard u === self.mine else { return }
      self.mine = nil
      self.ended?()
    }
  }
  func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
    DispatchQueue.main.async { self.played?(player, flag) }
  }
  func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didStart utterance: AVSpeechUtterance) {
    DispatchQueue.main.async { if utterance === self.mine { self.started?() } }
  }
  func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) { end(utterance) }
  func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) { end(utterance) }
}
