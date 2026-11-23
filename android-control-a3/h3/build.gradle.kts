plugins {
    id("com.android.application") version "8.7.3"
    id("org.jetbrains.kotlin.android") version "2.0.21"
}
android {
    namespace = "lab.h3"
    compileSdk = 35
    defaultConfig { applicationId = "lab.h3"; minSdk = 26; targetSdk = 35 }
}
kotlin {
    compilerOptions.jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_1_8)
}
