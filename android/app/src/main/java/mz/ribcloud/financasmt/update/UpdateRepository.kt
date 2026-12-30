package mz.ribcloud.financasmt.update

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationCompat
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mz.ribcloud.financasmt.BuildConfig
import mz.ribcloud.financasmt.MainActivity
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

data class UpdateInfo(
    val versionCode: Int,
    val versionName: String,
    val apkUrl: String,
    val sha256: String,
    val notes: String,
    val mandatory: Boolean,
    val sizeBytes: Long?
)

object UpdateRepository {
    private const val MAX_BYTES = 128L * 1024 * 1024
    private val hashFormat = Regex("[A-Fa-f0-9]{64}")
    private val releaseUrl = Regex("""https://github[.]com/ribcloud/personal_MT/releases/download/android-v([0-9]+[.][0-9]+[.][0-9]+)/financas-mt-\1[.]apk""")

    private const val STORE_APK = "https://personal-mt.store/Financas-MT.apk"
    private const val STORE_MANIFEST = "https://personal-mt.store/android-latest.json"
    private val fromStore = BuildConfig.BUILD_TYPE == "staging"
    internal val manifestUrl = if (fromStore) STORE_MANIFEST else BuildConfig.UPDATE_MANIFEST_URL

    internal fun validRelease(url: String, hash: String): Boolean {
        if (!hashFormat.matches(hash)) return false
        return if (fromStore) url == STORE_APK else releaseUrl.matches(url)
    }

    internal fun parseManifest(text: String): UpdateInfo? {
        val json = JSONObject(text)
        val versionCode = json.optInt("versionCode", 0)
        val apkUrl = json.optString("apkUrl", "")
        val hash = json.optString("sha256", "")
        val size = if (json.has("size")) json.optLong("size") else null
        val name = json.optString("versionName", versionCode.toString())
        if (versionCode <= 0 || !validRelease(apkUrl, hash)) return null
        if (size != null && size !in 1..MAX_BYTES) return null
        if (fromStore && (json.optString("packageName") != BuildConfig.APPLICATION_ID ||
                size == null || !name.matches(Regex("[0-9]+[.][0-9]+[.][0-9]+")))) return null
        return UpdateInfo(
            versionCode, name, apkUrl, hash, json.optString("notes", "").take(600),
            !fromStore && json.optBoolean("mandatory", false), size
        )
    }

    @Suppress("DEPRECATION")
    internal fun verifyPackage(context: Context, file: File, info: UpdateInfo) {
        require(file.canonicalFile.parentFile == File(context.cacheDir, "updates").canonicalFile)
        require(file.length() in 1..MAX_BYTES && validRelease(info.apkUrl, info.sha256))
        require(info.sizeBytes == null || file.length() == info.sizeBytes) { "O ficheiro está incompleto." }
        require(verifySha256(file, info.sha256)) { "O APK não corresponde ao resumo esperado." }
        val pm = context.packageManager
        val flags = if (Build.VERSION.SDK_INT >= 28) android.content.pm.PackageManager.GET_SIGNING_CERTIFICATES
                    else android.content.pm.PackageManager.GET_SIGNATURES
        val apk = requireNotNull(pm.getPackageArchiveInfo(file.absolutePath, flags))
        val installed = pm.getPackageInfo(context.packageName, flags)
        fun signers(pkg: android.content.pm.PackageInfo) =
            if (Build.VERSION.SDK_INT >= 28) pkg.signingInfo?.apkContentsSigners?.toSet()
            else pkg.signatures?.toSet()
        val trusted = signers(installed)
        val version = if (Build.VERSION.SDK_INT >= 28) apk.longVersionCode else apk.versionCode.toLong()
        require(apk.packageName == context.packageName && version == info.versionCode.toLong() &&
            (!fromStore || apk.versionName == info.versionName) &&
            isNewer(info) && !trusted.isNullOrEmpty() && signers(apk) == trusted) {
            "Pacote, versão ou assinatura inválidos."
        }
    }

    const val CHANNEL_ID = "updates"
    const val NOTIFICATION_ID = 9001

    suspend fun fetchLatest(): UpdateInfo? = withContext(Dispatchers.IO) {
        var connection: HttpURLConnection? = null
        try {
            connection = (URL(manifestUrl).openConnection() as HttpURLConnection).apply {
                connectTimeout = 15000
                readTimeout = 15000
                setRequestProperty("Accept", "application/json")
                useCaches = false
                instanceFollowRedirects = !fromStore
            }
            if (connection.responseCode !in 200..299) return@withContext null
            val text = connection.inputStream.bufferedReader().use { reader ->
                val buffer = CharArray(65537)
                var size = 0
                while (size < buffer.size) {
                    val count = reader.read(buffer, size, buffer.size - size)
                    if (count < 0) break
                    size += count
                }
                require(size < buffer.size)
                String(buffer, 0, size)
            }
            parseManifest(text)
        } catch (_: Exception) {
            null
        } finally {
            connection?.disconnect()
        }
    }

    fun isNewer(info: UpdateInfo): Boolean = info.versionCode > BuildConfig.VERSION_CODE

    suspend fun downloadApk(
        context: Context,
        info: UpdateInfo,
        onProgress: (Int) -> Unit = {}
    ): File = withContext(Dispatchers.IO) {
        require(isNewer(info) && validRelease(info.apkUrl, info.sha256))
        val dir = File(context.cacheDir, "updates").apply { mkdirs() }
        val target = File(dir, "financas-mt-${info.versionCode}.apk")
        if (target.exists() && verifySha256(target, info.sha256)) return@withContext target

        var connection: HttpURLConnection? = null
        try {
            connection = (URL(info.apkUrl).openConnection() as HttpURLConnection).apply {
                connectTimeout = 20000
                readTimeout = 60000
                useCaches = false
                instanceFollowRedirects = !fromStore
            }
            if (connection.responseCode !in 200..299) {
                throw IllegalStateException("Download falhou (${connection.responseCode})")
            }
            val total = info.sizeBytes ?: connection.contentLengthLong.takeIf { it > 0 }
            val temp = File(dir, "download-${info.versionCode}.tmp")
            connection.inputStream.use { input ->
                temp.outputStream().use { output ->
                    val buffer = ByteArray(64 * 1024)
                    var written = 0L
                    var lastPercent = -1
                    while (true) {
                        val read = input.read(buffer)
                        if (read <= 0) break
                        output.write(buffer, 0, read)
                        written += read
                        require(written <= (info.sizeBytes ?: MAX_BYTES)) { "O tamanho da atualização mudou. Procure novamente." }
                        if (total != null) {
                            val percent = ((written * 100) / total).toInt()
                            if (percent != lastPercent) {
                                lastPercent = percent
                                onProgress(percent)
                            }
                        }
                    }
                }
            }
            if ((info.sizeBytes != null && temp.length() != info.sizeBytes) || !verifySha256(temp, info.sha256)) {
                temp.delete()
                throw IllegalStateException("A atualização está incompleta ou mudou. Procure novamente.")
            }
            if (target.exists()) target.delete()
            if (!temp.renameTo(target)) {
                temp.copyTo(target, overwrite = true)
                temp.delete()
            }
            onProgress(100)
            target
        } finally {
            connection?.disconnect()
        }
    }

    fun verifySha256(file: File, expected: String): Boolean {
        if (!hashFormat.matches(expected)) return false
        return try {
            val digest = MessageDigest.getInstance("SHA-256")
            file.inputStream().use { input ->
                val buffer = ByteArray(64 * 1024)
                while (true) {
                    val read = input.read(buffer)
                    if (read <= 0) break
                    digest.update(buffer, 0, read)
                }
            }
            val actual = digest.digest().joinToString("") { "%02x".format(it) }
            actual.equals(expected.trim().lowercase(), ignoreCase = true)
        } catch (_: Exception) {
            false
        }
    }

    fun canInstallPackages(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.packageManager.canRequestPackageInstalls()
        } else {
            true
        }
    }

    fun openInstallPermissionSettings(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val intent = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${context.packageName}")
            ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
        }
    }

    suspend fun installApk(context: Context, file: File, info: UpdateInfo) {
        withContext(Dispatchers.IO) { verifyPackage(context, file, info) }
        val uri = FileProvider.getUriForFile(context, "${BuildConfig.APPLICATION_ID}.fileprovider", file)
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
    }

    fun ensureNotificationChannel(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (manager.getNotificationChannel(CHANNEL_ID) == null) {
                val channel = NotificationChannel(
                    CHANNEL_ID,
                    "Atualizações",
                    NotificationManager.IMPORTANCE_DEFAULT
                ).apply {
                    description = "Novas versões da app Finanças MT"
                }
                manager.createNotificationChannel(channel)
            }
        }
    }

    fun notifyUpdateAvailable(context: Context, info: UpdateInfo) {
        ensureNotificationChannel(context)
        val intent = Intent(context, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            putExtra("open_updates", true)
        }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val pending = PendingIntent.getActivity(context, 0, intent, flags)
        val notification = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.stat_sys_download_done)
            .setContentTitle("Nova versão disponível")
            .setContentText("Finanças MT ${info.versionName} está pronta a instalar.")
            .setContentIntent(pending)
            .setOnlyAlertOnce(true)
            .setAutoCancel(true)
            .build()
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        try {
            manager.notify(NOTIFICATION_ID, notification)
        } catch (_: SecurityException) {
            // Sem permissão POST_NOTIFICATIONS: o diálogo in-app continua a avisar.
        }
    }
}
