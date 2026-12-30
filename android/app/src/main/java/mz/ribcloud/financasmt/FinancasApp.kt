package mz.ribcloud.financasmt

import android.app.Application
import androidx.work.Constraints
import androidx.work.NetworkType
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.database.FirebaseDatabase
import mz.ribcloud.financasmt.data.sync.SyncManager
import mz.ribcloud.financasmt.update.UpdateCheckWorker
import mz.ribcloud.financasmt.update.UpdateRepository
import java.util.concurrent.TimeUnit

internal fun configureAppCheck(app: FirebaseApp) {
    if (BuildConfig.ENABLE_APP_CHECK) {
        com.google.firebase.appcheck.FirebaseAppCheck.getInstance(app).installAppCheckProviderFactory(
            com.google.firebase.appcheck.playintegrity.PlayIntegrityAppCheckProviderFactory.getInstance()
        )
    }
}

class FinancasApp : Application() {
    override fun onCreate() {
        super.onCreate()
        if (FirebaseApp.getApps(this).isEmpty()) {
            val options = FirebaseOptions.Builder()
                .setApiKey(BuildConfig.FIREBASE_API_KEY)
                .setApplicationId(BuildConfig.FIREBASE_APP_ID)
                .setDatabaseUrl(BuildConfig.FIREBASE_DATABASE_URL)
                .setProjectId(BuildConfig.FIREBASE_PROJECT_ID)
                .setStorageBucket(BuildConfig.FIREBASE_STORAGE_BUCKET)
                .setGcmSenderId(BuildConfig.FIREBASE_GCM_SENDER_ID)
                .build()
            FirebaseApp.initializeApp(this, options)
        }
        configureAppCheck(FirebaseApp.getInstance())
        try {
            FirebaseDatabase.getInstance().setPersistenceEnabled(true)
        } catch (_: Exception) {
        }
        SyncManager.init(this)
        UpdateRepository.ensureNotificationChannel(this)
        try {
            val request = PeriodicWorkRequestBuilder<UpdateCheckWorker>(12, TimeUnit.HOURS)
                .setInitialDelay(12, TimeUnit.HOURS)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .build()
            WorkManager.getInstance(this).enqueueUniquePeriodicWork(
                "update_check",
                ExistingPeriodicWorkPolicy.KEEP,
                request
            )
        } catch (_: Exception) {
        }
    }
}
