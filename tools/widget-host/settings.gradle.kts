// Test-only app for CI: hosts the Road Less Travelled widgets on an emulator at chosen sizes
// so they can be screenshotted (see .github/workflows/android.yml, widget-preview job).
pluginManagement {
  repositories { google(); mavenCentral(); gradlePluginPortal() }
}
dependencyResolutionManagement {
  repositories { google(); mavenCentral() }
}
rootProject.name = "widget-host"
include(":app")
