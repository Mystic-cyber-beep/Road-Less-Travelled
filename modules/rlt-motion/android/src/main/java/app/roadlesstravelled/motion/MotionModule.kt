package app.roadlesstravelled.motion

import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class MotionModule : Module() {
  private val ctx get() = requireNotNull(appContext.reactContext) { "no context" }.applicationContext

  override fun definition() = ModuleDefinition {
    Name("RltMotion")
    Function("hasPermission") { Motion.hasPermission(ctx) }
    Function("isOn") { Motion.isOn(ctx) }
    AsyncFunction("start") { promise: Promise -> Motion.start(ctx) { promise.resolve(it) } }
    AsyncFunction("stop") { Motion.stop(ctx) }
    Function("events") { Motion.events(ctx) }
    Function("exits") { Motion.exits(ctx) }
  }
}
