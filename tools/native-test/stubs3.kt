package expo.modules.location.taskConsumers
class LocationTaskConsumer { companion object {
  /** Play services: `asked` counts the requests, `lost` forgets each one, `heard`: a place has come since */
  @JvmField var asked = 0; @JvmField var lost = false; @JvmField var silent = 0L
  @JvmStatic fun askAgain() { asked++ } @JvmStatic fun silentFor(sinceAsked: Boolean): Long? = if (sinceAsked && !lost) null else silent
  @JvmStatic fun promoteFromBackgroundEvent() {} } }
class GeofencingTaskConsumer { companion object { @JvmStatic fun askAgain() {} } }
