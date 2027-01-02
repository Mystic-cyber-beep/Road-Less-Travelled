// The Simulator's CarPlay window, for car.sh: where it is on the Mac's screen, where a word is in a picture of it, and a press or a swipe there.
//   car-window list                      every Simulator window: number x y width height title
//   car-window find <picture> <word>     where that word is, as two parts of one from the top left: 0.31 0.62. "one|other": either
//   car-window differ <picture> <other>  how much of the one isn't the same in the other, in hundredths
//   car-window flat <picture>            how much of its middle, clear of the car's own bar, our buttons and the credit, is one colour, in hundredths
//   car-window gold <picture>            how much of it is the gold of somebody's own roads, in thousandths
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
/// Every dot of it, or only of its middle, as red, green and blue.
func colours(_ file: String, middle: Bool = false) -> [UInt32]? {
  guard let whole = NSImage(contentsOfFile: file)?.cgImage(forProposedRect: nil, context: nil, hints: nil),
    let image = !middle ? whole : whole.cropping(to: CGRect(x: whole.width * 15 / 100, y: whole.height * 5 / 100, width: whole.width * 70 / 100, height: whole.height * 85 / 100)) else { return nil }
  let w = image.width, h = image.height
  var dots = [UInt8](repeating: 0, count: w * h * 4)
  let done = dots.withUnsafeMutableBytes { p -> Bool in
    guard let c = CGContext(data: p.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return false }
    c.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
    return true
  }
  return done ? stride(from: 0, to: dots.count, by: 4).map { UInt32(dots[$0]) << 16 | UInt32(dots[$0 + 1]) << 8 | UInt32(dots[$0 + 2]) } : nil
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
  // spaces and signs don't count, and small words are looked for again along the bottom, three times as big: run 143 couldn't read our credit
  // off a picture where anybody can see it
  let plain = { (s: String) in s.lowercased().filter { $0.isLetter || $0.isNumber } }
  let wanted = a[3].split(separator: "|").map { plain(String($0)) }
  guard let whole = NSImage(contentsOfFile: a[2])?.cgImage(forProposedRect: nil, context: nil, hints: nil) else { complain("no picture to read"); exit(1) }
  func read(_ image: CGImage, _ place: (CGRect) -> (Double, Double)) throws {
    let ask = VNRecognizeTextRequest()
    ask.recognitionLevel = .accurate
    ask.usesLanguageCorrection = false
    try VNImageRequestHandler(cgImage: image).perform([ask])
    for seen in ask.results ?? [] {
      let words = seen.topCandidates(1).first?.string ?? ""
      complain("read: \(words)")
      if wanted.contains(where: { plain(words).contains($0) }) { let p = place(seen.boundingBox); print(p.0, p.1); exit(0) }
    }
  }
  try read(whole) { ($0.midX, 1 - $0.midY) }
  let h = whole.height / 7
  if let strip = whole.cropping(to: CGRect(x: 0, y: whole.height - h, width: whole.width, height: h)),
    let c = CGContext(data: nil, width: strip.width * 3, height: h * 3, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) {
    c.interpolationQuality = .high
    c.draw(strip, in: CGRect(x: 0, y: 0, width: strip.width * 3, height: h * 3))
    if let big = c.makeImage() { try read(big) { ($0.midX, 1 - $0.midY * Double(h) / Double(whole.height)) } }
  }
  exit(1)
case "differ" where a.count == 4:
  guard let one = small(a[2]), let two = small(a[3]) else { print(0); complain("no picture to compare"); exit(1) }
  print(zip(one, two).filter { abs(Int($0) - Int($1)) > 12 }.count * 100 / one.count)
case "flat" where a.count == 3:
  guard let dots = colours(a[2], middle: true), !dots.isEmpty else { complain("no picture to look at"); exit(1) }
  var n: [UInt32: Int] = [:]
  for d in dots { n[d, default: 0] += 1 }
  print((n.values.max() ?? 0) * 100 / dots.count)
case "gold" where a.count == 3:
  guard let dots = colours(a[2]), !dots.isEmpty else { complain("no picture to look at"); exit(1) }
  print(dots.filter { let r = Int($0 >> 16), g = Int($0 >> 8 & 255), b = Int($0 & 255); return r > 235 && abs(g - 190) < 22 && b < 120 }.count * 1000 / dots.count)
case "press" where a.count == 4:
  mouse(.mouseMoved, n(2), n(3)); mouse(.leftMouseDown, n(2), n(3)); usleep(80_000); mouse(.leftMouseUp, n(2), n(3))
case "swipe" where a.count == 6:
  mouse(.leftMouseDown, n(2), n(3))
  for i in 1...12 { let t = Double(i) / 12; mouse(.leftMouseDragged, n(2) + (n(4) - n(2)) * t, n(3) + (n(5) - n(3)) * t) }
  mouse(.leftMouseUp, n(4), n(5))
default: complain("see the top of car-window.swift"); exit(2)
}
