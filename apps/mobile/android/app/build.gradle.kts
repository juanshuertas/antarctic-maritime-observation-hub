plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "io.github.juanshuertas.olea"
    compileSdk = 35

    defaultConfig {
        // Cámbialo antes de publicar si quieres otro identificador: en Google Play no se puede cambiar después.
        applicationId = "io.github.juanshuertas.olea"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"
    }

    // La pantalla de inicio es la misma de iPhone: apps/mobile/shared/www → assets/www.
    sourceSets["main"].assets.srcDirs("../../shared")

    buildTypes {
        release {
            isMinifyEnabled = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            // La firma de la versión para la tienda es tuya: se configura en Android Studio
            // (Build › Generate Signed App Bundle) con tu propia llave, nunca en este repositorio.
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
}
