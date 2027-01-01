package expo.modules.taskmanager
class TaskService(c: android.content.Context) { init { threads += Thread.currentThread() } companion object { @JvmField val threads = mutableListOf<Thread>() } }
