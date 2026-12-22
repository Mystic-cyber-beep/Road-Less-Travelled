plugins {
  id("com.android.application")
  id("org.jetbrains.kotlin.android")
}
android {
  namespace = "app.roadlesstravelled.widgethost"
  compileSdk = 35
  defaultConfig {
    applicationId = "app.roadlesstravelled.widgethost"
    minSdk = 26
    targetSdk = 35
    versionCode = 1
    versionName = "1"
  }
  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
  }
  kotlinOptions { jvmTarget = "17" }
}
