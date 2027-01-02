// The Simulator's CarPlay window, for car.sh: where it is on the Mac's screen, where a word is in a picture of it, and a press or a swipe there.
//   car-window list                      every Simulator window: number x y width height title
//   car-window find <picture> <word>     where that word is, as two parts of one from the top left: 0.31 0.62
//   car-window differ <picture> <other>  how much of the one isn't the same in the other, in hundredths
//   car-window press <x> <y>   |   car-window swipe <x> <y> <x2> <y2>
import AppKit
import Vision

let a = CommandLine.arguments
func n(_ i: Int) -> Double { Double(a[i]) ?? 0 }
func complain(_ s: String) { FileHandle.standardError.write((s + "\n").data(using: .utf8)!) }
func mouse(_ type: CGEventType, _ x: Double, _ y: Double) {
  CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: CGPoint(x: x, y: y), mouseButton: .left)?.post(tap: .cghidEventTap)
  usleep(40_000)
}
/// Small and grey: a clock that moved on a minute hardly counts, a map that moved does.
func small(_ file: String) -> [UInt8]? {
  guard let image = NSImage(contentsOfFile: file)?.cgImage(forProposedRect: nil, context: nil, hints: nil) else { return nil }
  let w = 320, h = 200
  var dots = [UInt8](repeating: 0, count: w * h)
  let done = dots.withUnsafeMutableBytes { p -> Bool in
    guard let c = CGContext(data: p.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue) else { return false }
    c.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
    return true
  }
  return done ? dots : nil
}
switch a.count > 1 ? a[1] : "" {
case "list":
  for w in CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? [] {
    guard w[kCGWindowOwnerName as String] as? String == "Simulator", w[kCGWindowLayer as String] as? Int == 0,
      let b = w[kCGWindowBounds as String] as? [String: Double] else { continue }
    print(w[kCGWindowNumber as String] as? Int ?? 0, Int(b["X"] ?? 0), Int(b["Y"] ?? 0), Int(b["Width"] ?? 0), Int(b["Height"] ?? 0), w[kCGWindowName as String] as? String ?? "")
  }
case "find" where a.count == 4:
  let ask = VNRecognizeTextRequest()
  ask.recognitionLevel = .accurate
  try VNImageRequestHandler(url: URL(fileURLWithPath: a[2])).perform([ask])
  for seen in ask.results ?? [] {
    let words = seen.topCandidates(1).first?.string ?? ""
    complain("read: \(words)")
    if words.lowercased().contains(a[3].lowercased()) { print(seen.boundingBox.midX, 1 - seen.boundingBox.midY); exit(0) }
  }
  exit(1)
case "differ" where a.count == 4:
  guard let one = small(a[2]), let two = small(a[3]) else { print(0); complain("no picture to compare"); exit(1) }
  print(zip(one, two).filter { abs(Int($0) - Int($1)) > 12 }.count * 100 / one.count)
case "press" where a.count == 4:
  mouse(.mouseMoved, n(2), n(3)); mouse(.leftMouseDown, n(2), n(3)); usleep(80_000); mouse(.leftMouseUp, n(2), n(3))
case "swipe" where a.count == 6:
  mouse(.leftMouseDown, n(2), n(3))
  for i in 1...12 { let t = Double(i) / 12; mouse(.leftMouseDragged, n(2) + (n(4) - n(2)) * t, n(3) + (n(5) - n(3)) * t) }
  mouse(.leftMouseUp, n(4), n(5))
default: complain("see the top of car-window.swift"); exit(2)
}
