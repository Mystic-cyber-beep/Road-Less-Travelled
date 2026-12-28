#!/usr/bin/env python3
"""Simulator test copy only: says in the phone's log who takes a touch back from the app.
Adds itself to the generated ios/ project after `expo prebuild`; ios/ is never committed and no real build runs this.
    touch-probe.py <AppDelegate.swift>"""
import re, sys
f = sys.argv[1]; s = open(f, encoding='utf8').read()
if 'RLTTouchProbe' in s: sys.exit(0)
start = re.search(r'didFinishLaunchingWithOptions[^{]*\{\n', s)
if not start: sys.exit('touch-probe: no didFinishLaunching in ' + f)
s = s[:start.end()] + '    RLTTouchProbe.start()\n' + s[start.end():]
s += r'''

import ObjectiveC.runtime
import UIKit
import os

/// Test copy only (tools/live-test/touch-probe.py).
@MainActor
enum RLTTouchProbe {
  nonisolated static func say(_ s: String) { os_log("[rlt-touch] %{public}@", s) }
  static func name(_ g: UIGestureRecognizer) -> String {
    var on = "nothing"
    if let v = g.view { on = NSStringFromClass(type(of: v)) }
    let cancels = g.cancelsTouchesInView ? " cancels" : ""
    return NSStringFromClass(type(of: g)) + " state " + String(g.state.rawValue) + cancels + " on " + on
  }
  nonisolated static func stack() -> String {
    var out: [String] = []
    for line in Thread.callStackSymbols.dropFirst(2).prefix(16) {
      let words: [Substring] = line.split(separator: " ")
      out.append(words.dropFirst().prefix(5).joined(separator: " "))
    }
    return out.joined(separator: " < ")
  }

  static func start() {
    let c = NotificationCenter.default
    for n in [UIApplication.willResignActiveNotification, UIApplication.didBecomeActiveNotification, UIApplication.didEnterBackgroundNotification] {
      c.addObserver(forName: n, object: nil, queue: nil) { _ in say(n.rawValue) }
    }
    // what the phone itself delivers, before any gesture has a say
    let send = NSSelectorFromString("sendEvent:")
    if let m = class_getInstanceMethod(UIWindow.self, send) {
      typealias F = @convention(c) (AnyObject, Selector, UIEvent) -> Void
      let was = unsafeBitCast(method_getImplementation(m), to: F.self)
      let block: @convention(block) (AnyObject, UIEvent) -> Void = { me, e in
        for t in e.allTouches ?? [] where t.phase == .began || t.phase == .ended || t.phase == .cancelled {
          let at: CGPoint = t.location(in: nil)
          let late = Int((ProcessInfo.processInfo.systemUptime - t.timestamp) * 1000)
          var what = "CANCELLED"
          if t.phase == .began { what = "down" } else if t.phase == .ended { what = "up" }
          let place = String(Int(at.x)) + "," + String(Int(at.y))
          say("phone " + what + " " + place + " late " + String(late) + " ms in " + NSStringFromClass(type(of: me)))
        }
        was(me, send, e)
      }
      class_replaceMethod(UIWindow.self, send, imp_implementationWithBlock(block), method_getTypeEncoding(m))
    }
    guard let h: AnyClass = NSClassFromString("RCTSurfaceTouchHandler") else { say("no touch handler to watch"); return }
    let off = NSSelectorFromString("setEnabled:")
    if let m = class_getInstanceMethod(h, off) {
      typealias F = @convention(c) (AnyObject, Selector, Bool) -> Void
      let was = unsafeBitCast(method_getImplementation(m), to: F.self)
      let block: @convention(block) (AnyObject, Bool) -> Void = { me, on in if !on { say("switched off by \(stack())") }; was(me, off, on) }
      class_replaceMethod(h, off, imp_implementationWithBlock(block), method_getTypeEncoding(m))
    }
    let gone = NSSelectorFromString("touchesCancelled:withEvent:")
    if let m = class_getInstanceMethod(h, gone) {
      typealias F = @convention(c) (AnyObject, Selector, NSSet, UIEvent) -> Void
      let was = unsafeBitCast(method_getImplementation(m), to: F.self)
      let block: @convention(block) (AnyObject, NSSet, UIEvent) -> Void = { me, touches, e in
        let trace = stack()
        for case let t as UITouch in touches.allObjects {
          var all: [String] = []
          for g in t.gestureRecognizers ?? [] { all.append(name(g)) }
          say("TAKEN " + all.joined(separator: " ; "))
        }
        say("TAKEN by " + trace)
        was(me, gone, touches, e)
      }
      class_replaceMethod(h, gone, imp_implementationWithBlock(block), method_getTypeEncoding(m))
    }
    for q in ["gestureRecognizer:shouldRecognizeSimultaneouslyWithGestureRecognizer:"] {
      let sel = NSSelectorFromString(q)
      guard let m = class_getInstanceMethod(h, sel) else { continue }
      typealias F = @convention(c) (AnyObject, Selector, UIGestureRecognizer, UIGestureRecognizer) -> Bool
      let was = unsafeBitCast(method_getImplementation(m), to: F.self)
      let block: @convention(block) (AnyObject, UIGestureRecognizer, UIGestureRecognizer) -> Bool = { me, g, other in
        if let v = other.view, let mine = g.view, !v.isDescendant(of: mine) { say("outside gesture asks: \(name(other))") }
        return was(me, sel, g, other)
      }
      class_replaceMethod(h, sel, imp_implementationWithBlock(block), method_getTypeEncoding(m))
    }
    say("watching")
  }
}
'''
open(f, 'w', encoding='utf8').write(s)
print('touch-probe: added')
