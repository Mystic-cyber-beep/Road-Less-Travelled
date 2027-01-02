// What Watch.kt and the service reach for elsewhere in the app, reduced to a note of it
package app.roadlesstravelled.motion
object Motion { const val TAG = "RltMotion"; val log = mutableListOf<String>(); var drives = false; fun wantsDrives(c: android.content.Context) = drives; fun wantsWalks(c: android.content.Context) = false; fun arm(c: android.content.Context) = "ok"; fun record(c: android.content.Context, what: String, a: Int, t: Int, extra: String? = null) { log += what } }
