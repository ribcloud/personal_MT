package mz.ribcloud.financasmt.update

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters

class UpdateCheckWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {
    override suspend fun doWork(): Result {
        if (mz.ribcloud.financasmt.BuildConfig.BUILD_TYPE == "staging") return Result.success()
        val info = UpdateRepository.fetchLatest() ?: return Result.success()
        if (UpdateRepository.isNewer(info)) {
            UpdateRepository.notifyUpdateAvailable(applicationContext, info)
        }
        return Result.success()
    }
}
