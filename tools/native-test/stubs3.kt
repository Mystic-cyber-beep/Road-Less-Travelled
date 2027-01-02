package expo.modules.location.taskConsumers
class LocationTaskConsumer { companion object {
  /** Play services: `asked` counts the requests, `lost` forgets each one, `heard`: a place has come since */
  @JvmField var asked = 0; @JvmField var lost = false; @JvmField var silent = 0L
  @JvmStatic fun askAgain() { asked++ } @JvmStatic fun silentFor(sinceAsked: Boolean): Long? = if (sinceAsked && !lost) null else silent
  /** the store version: `asleep` between trips, and how it starts when it is woken */
  @JvmField var asleep = false; @JvmField var starts: (() -> Boolean)? = null; @JvmStatic fun sleeps() = asleep; @JvmStatic fun wakeForTrip() = starts?.invoke() ?: false
  @JvmStatic fun promoteFromBackgroundEvent() {} } }
class GeofencingTaskConsumer { companion object { @JvmStatic fun askAgain() {} @JvmStatic fun putBack() {} } }
