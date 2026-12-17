package app.kotoholo.mobile

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import androidx.core.content.FileProvider
import app.tauri.annotation.InvokeArg
import java.io.File
import java.net.URL
import javax.net.ssl.HttpsURLConnection

@InvokeArg
class UpdateArgs { var minimum: Int = 0 }

// The system sends this only after replacement, including upgrades from pre-updater builds.
class UpgradeReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) {
            UpgradeHistory.replaced(context)
            File(context.cacheDir, "updates/koto.apk").delete()
        }
    }
}

object UpgradeHistory {
    private fun seen(c: Context) = File(c.noBackupFilesDir, "version-seen")
    private fun marker(c: Context) = File(c.noBackupFilesDir, "version-replaced")
    private fun read(file: File) = if (file.isFile) file.readText().toIntOrNull() else null
    fun replaced(c: Context) {
        marker(c).writeText(BuildConfig.VERSION_CODE.toString())
    }
    fun pending(c: Context): Boolean {
        val previous = read(seen(c))
        if (previous != null) return previous < BuildConfig.VERSION_CODE
        if (read(marker(c)) == BuildConfig.VERSION_CODE) return true
        record(c)
        return false
    }
    fun record(c: Context) {
        seen(c).writeText(BuildConfig.VERSION_CODE.toString())
        marker(c).delete()
    }
}

object ApkUpdate {
    private const val LIMIT = 150L * 1024 * 1024
    private const val SOURCE = "https://github.com/Ritabrata777/koto-holo-app/releases/latest/download/Koto-Holo.apk"
    @Volatile var progress = -1
        private set

    private fun verify(c: Context, file: File, minimum: Int) {
        val pm = c.packageManager
        val flags = PackageManager.GET_SIGNING_CERTIFICATES
        val current = pm.getPackageInfo(c.packageName, flags)
        val next = requireNotNull(pm.getPackageArchiveInfo(file.absolutePath, flags))
        require(next.packageName == c.packageName && next.longVersionCode > current.longVersionCode)
        require(minimum > 0 && next.longVersionCode >= minimum)
        val signers = requireNotNull(current.signingInfo).apkContentsSigners.toSet()
        require(signers.isNotEmpty() && signers == requireNotNull(next.signingInfo).apkContentsSigners.toSet())
    }

    private fun connect(): HttpsURLConnection {
        var url = URL(SOURCE)
        repeat(5) {
            require(url.protocol == "https" && url.host in setOf("github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com"))
            val conn = url.openConnection() as HttpsURLConnection
            conn.instanceFollowRedirects = false
            conn.connectTimeout = 15000
            conn.readTimeout = 30000
            conn.useCaches = false
            conn.setRequestProperty("Accept-Encoding", "identity")
            try {
                when (conn.responseCode) {
                    200 -> return conn
                    301, 302, 303, 307, 308 -> url = URL(url, requireNotNull(conn.getHeaderField("Location")))
                    else -> error("Release unavailable")
                }
            } catch (e: Exception) {
                conn.disconnect()
                throw e
            }
            conn.disconnect()
        }
        error("Redirect limit exceeded")
    }

    @Synchronized fun download(c: Context, minimum: Int) {
        progress = -1
        val dir = File(c.cacheDir, "updates").apply { mkdirs() }
        val temp = File(dir, "pending.apk")
        val apk = File(dir, "koto.apk")
        val conn = connect()
        try {
            val size = conn.contentLengthLong
            require(size == -1L || size in 1..LIMIT)
            var total = 0L
            conn.inputStream.use { input ->
                temp.outputStream().use { output ->
                    val buffer = ByteArray(65536)
                    while (true) {
                        val count = input.read(buffer)
                        if (count < 0) break
                        total += count
                        require(total <= LIMIT)
                        output.write(buffer, 0, count)
                        if (size > 0) progress = (total * 100 / size).toInt().coerceAtMost(99)
                    }
                }
            }
            require(size < 0 || total == size)
            verify(c, temp, minimum)
            check(temp.renameTo(apk))
            progress = 100
        } finally {
            conn.disconnect()
            temp.delete()
        }
    }

    @Synchronized fun installIntent(c: Context, minimum: Int): Pair<Intent, Boolean> {
        val apk = File(c.cacheDir, "updates/koto.apk")
        verify(c, apk, minimum)
        if (!c.packageManager.canRequestPackageInstalls()) {
            return Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + c.packageName)) to true
        }
        val uri = FileProvider.getUriForFile(c, c.packageName + ".fileprovider", apk)
        return Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        } to false
    }
}
