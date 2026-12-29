import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.google.devtools.ksp")
}

val keystoreFile: String? =
    System.getenv("ANDROID_KEYSTORE_FILE") ?: (project.findProperty("ANDROID_KEYSTORE_FILE") as String?)
val hasReleaseKeystore = !keystoreFile.isNullOrBlank() && file(keystoreFile).exists()

android {
    namespace = "mz.ribcloud.financasmt"
    compileSdk = 35

    defaultConfig {
        applicationId = "mz.ribcloud.financasmt"
        minSdk = 26
        buildConfigField("boolean", "ENABLE_APP_CHECK", (project.findProperty("enableAppCheck") == "true").toString())
        targetSdk = 35
        versionCode = (project.findProperty("versionCode") as String?)?.toIntOrNull() ?: 1
        versionName = (project.findProperty("versionName") as String?) ?: "1.0.0"

        buildConfigField(
            "String",
            "UPDATE_MANIFEST_URL",
            "\"https://github.com/ribcloud/personal_MT/releases/latest/download/latest.json\""
        )
        // Configuração pública do Firebase (a mesma conta/conta web). Não é segredo.
        buildConfigField("String", "FIREBASE_API_KEY", "\"AIzaSyCtqrC6La8tkfxmFOqX-tsboyzECSh0_Zs\"")
        buildConfigField("String", "FIREBASE_APP_ID", "\"1:321516502203:android:97f9f390e6067637627d9e\"")
        buildConfigField(
            "String",
            "FIREBASE_DATABASE_URL",
            "\"https://personalfineceapp-default-rtdb.europe-west1.firebasedatabase.app\""
        )
        buildConfigField("String", "FIREBASE_PROJECT_ID", "\"personalfineceapp\"")
        buildConfigField("String", "FIREBASE_STORAGE_BUCKET", "\"personalfineceapp.firebasestorage.app\"")
        buildConfigField("String", "FIREBASE_GCM_SENDER_ID", "\"321516502203\"")
    }

    signingConfigs {
        create("release") {
            if (hasReleaseKeystore) {
                storeFile = file(keystoreFile!!)
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("ANDROID_KEY_ALIAS")
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        val stagingFile = rootProject.file(".env.staging.local")
        if (stagingFile.isFile) {
            create("staging") {
                initWith(getByName("debug"))
                isDebuggable = false
                applicationIdSuffix = ".staging"
                versionNameSuffix = "-staging"
                matchingFallbacks += "debug"
                val config = Properties()
                stagingFile.inputStream().use { config.load(it) }
                require(config.getProperty("FIREBASE_PROJECT_ID") == "financas-mt-staging")
                require(config.getProperty("FIREBASE_DATABASE_URL") ==
                    "https://financas-mt-staging-default-rtdb.europe-west1.firebasedatabase.app")
                for (key in listOf("API_KEY", "APP_ID", "DATABASE_URL", "PROJECT_ID", "STORAGE_BUCKET", "GCM_SENDER_ID")) {
                    val field = "FIREBASE_$key"
                    val value = requireNotNull(config.getProperty(field)) { field }
                    require(value.isNotBlank())
                    buildConfigField("String", field, "\"$value\"")
                }
            }
        }
        release {
            isMinifyEnabled = false
            if (hasReleaseKeystore) {
                signingConfig = signingConfigs.getByName("release")
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2024.12.01"))
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.fragment:fragment-ktx:1.8.5")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-core")

    implementation("androidx.navigation:navigation-compose:2.8.5")

    implementation("androidx.room:room-runtime:2.6.1")
    implementation("androidx.room:room-ktx:2.6.1")
    ksp("androidx.room:room-compiler:2.6.1")

    implementation("androidx.work:work-runtime-ktx:2.10.0")

    implementation(platform("com.google.firebase:firebase-bom:33.7.0"))
    implementation("com.google.firebase:firebase-appcheck-playintegrity")
    implementation("com.google.firebase:firebase-auth-ktx")
    implementation("com.google.firebase:firebase-database-ktx")

    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-play-services:1.9.0")

    debugImplementation("androidx.compose.ui:ui-tooling")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
