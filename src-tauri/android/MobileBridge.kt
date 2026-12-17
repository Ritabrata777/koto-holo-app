package app.kotoholo.mobile

import android.app.Activity
import android.app.Application
import android.content.ContentValues
import android.content.Intent
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.MediaStore
import android.util.Base64
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import com.clerk.api.Clerk
import com.clerk.api.hostedauth.HostedAuthCancellationException
import com.clerk.api.network.serialization.ClerkResult
import com.clerk.api.session.Session
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeout

class KotoApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        Clerk.initialize(this, getString(R.string.clerk_publishable_key))
    }
}

@InvokeArg
class UpiArgs { lateinit var url: String }

@InvokeArg
class ShareInviteArgs {
    lateinit var url: String
    lateinit var title: String
}

@InvokeArg
class ImageArgs {
    lateinit var filename: String
    lateinit var data: String
}

@TauriPlugin
class MobileBridge(private val host: Activity) : Plugin(host) {
    private val main = CoroutineScope(Dispatchers.Main.immediate)
    private val io = CoroutineScope(Dispatchers.IO)

    private fun snapshot(session: Session? = Clerk.session): JSObject {
        val result = JSObject()
        val user = session?.user ?: Clerk.user
        if (session?.status != Session.SessionStatus.ACTIVE || user == null) return result
        val metadata = JSObject().apply {
            put("full_name", listOfNotNull(user.firstName, user.lastName).joinToString(" ").trim())
        }
        val identity = JSObject().apply {
            put("id", user.id)
            put("email", user.primaryEmailAddress?.emailAddress ?: "")
            put("user_metadata", metadata)
        }
        result.put("user", identity)
        return result
    }

    @Command
    fun session(invoke: Invoke) {
        main.launch {
            try {
                withTimeout(15000) { Clerk.isInitialized.first { it } }
                invoke.resolve(snapshot())
            } catch (_: Exception) {
                invoke.reject("Could not connect to Clerk. Check your connection and try again.")
            }
        }
    }

    @Command
    fun token(invoke: Invoke) {
        main.launch {
            try {
                if (Clerk.session == null) {
                    invoke.resolve(JSObject())
                    return@launch
                }
                when (val result = Clerk.auth.getToken()) {
                    is ClerkResult.Success -> invoke.resolve(JSObject().apply { put("token", result.value) })
                    is ClerkResult.Failure -> invoke.reject("Could not refresh your Clerk session.")
                }
            } catch (_: Exception) {
                invoke.reject("Could not refresh your Clerk session.")
            }
        }
    }

    @Command
    fun signIn(invoke: Invoke) {
        main.launch {
            try {
                when (val result = Clerk.auth.startHostedAuth()) {
                    is ClerkResult.Success -> invoke.resolve(snapshot(result.value))
                    is ClerkResult.Failure -> {
                        if (result.throwable is HostedAuthCancellationException) invoke.resolve(snapshot())
                        else invoke.reject("Could not complete sign-in. Please try again.")
                    }
                }
            } catch (_: Exception) {
                invoke.reject("Could not open Clerk sign-in.")
            }
        }
    }

    @Command
    fun signOut(invoke: Invoke) {
        main.launch {
            try {
                when (Clerk.auth.signOut()) {
                    is ClerkResult.Success -> invoke.resolve()
                    is ClerkResult.Failure -> invoke.reject("Could not sign out. Please try again.")
                }
            } catch (_: Exception) {
                invoke.reject("Could not sign out. Please try again.")
            }
        }
    }

    @Command
    @Suppress("DEPRECATION")
    fun haptic(invoke: Invoke) {
        main.launch {
            try {
                val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    host.getSystemService(VibratorManager::class.java)?.defaultVibrator
                } else {
                    host.getSystemService(Vibrator::class.java)
                }
                if (vibrator?.hasVibrator() != true) {
                    invoke.resolve(JSObject().apply { put("unavailable", "no_vibrator") })
                    return@launch
                }
                val pulse = VibrationEffect.createOneShot(120, VibrationEffect.DEFAULT_AMPLITUDE)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    vibrator.vibrate(pulse, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_MEDIA))
                } else {
                    val media = AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                    vibrator.vibrate(pulse, media)
                }
                invoke.resolve(JSObject().apply { put("requested", true) })
            } catch (_: Exception) {
                invoke.reject("Could not play receipt vibration.")
            }
        }
    }

    @Command
    fun takeInvite(invoke: Invoke) {
        main.launch {
            val token = (host as? MainActivity)?.takeInvite()
            invoke.resolve(JSObject().apply { if (token != null) put("token", token) })
        }
    }

    @Command
    fun appVersion(invoke: Invoke) {
        val result = JSObject()
        result.put("code", BuildConfig.VERSION_CODE)
        result.put("name", BuildConfig.VERSION_NAME)
        result.put("upgraded", UpgradeHistory.pending(host))
        invoke.resolve(result)
    }

    @Command
    fun notesShown(invoke: Invoke) {
        UpgradeHistory.record(host)
        invoke.resolve()
    }

    @Command
    fun downloadProgress(invoke: Invoke) {
        val result = JSObject()
        result.put("percent", ApkUpdate.progress)
        invoke.resolve(result)
    }

    @Command
    fun downloadUpdate(invoke: Invoke) {
        val minimum = invoke.parseArgs(UpdateArgs::class.java).minimum
        io.launch {
            try {
                ApkUpdate.download(host, minimum)
                invoke.resolve()
            } catch (_: Exception) {
                invoke.reject("Could not download or verify the update.")
            }
        }
    }

    @Command
    fun installUpdate(invoke: Invoke) {
        val minimum = invoke.parseArgs(UpdateArgs::class.java).minimum
        io.launch {
            try {
                val (intent, settings) = ApkUpdate.installIntent(host, minimum)
                kotlinx.coroutines.withContext(Dispatchers.Main) { host.startActivity(intent) }
                val result = JSObject()
                result.put("settings", settings)
                invoke.resolve(result)
            } catch (_: Exception) {
                invoke.reject("Could not launch the installer.")
            }
        }
    }

    @Command
    fun pay(invoke: Invoke) {
        main.launch {
            try {
                val uri = Uri.parse(invoke.parseArgs(UpiArgs::class.java).url)
                val receiver = uri.getQueryParameters("pa").singleOrNull()
                val amount = uri.getQueryParameters("am").singleOrNull()?.toBigDecimalOrNull()
                require(uri.scheme == "upi" && uri.authority == "pay" && uri.userInfo == null)
                require(receiver != null && receiver.matches(Regex("[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9.-]{1,48}")))
                require(amount != null && amount.signum() > 0 && amount.scale() in 0..2 && uri.getQueryParameter("cu") == "INR")
                val payment = Intent(Intent.ACTION_VIEW, uri)
                host.startActivity(payment)
                invoke.resolve()
            } catch (_: Exception) {
                invoke.reject("No UPI app could open this payment.")
            }
        }
    }

    @Command
    fun shareInvite(invoke: Invoke) {
        main.launch {
            try {
                val args = invoke.parseArgs(ShareInviteArgs::class.java)
                val uri = Uri.parse(args.url)
                require(uri.scheme == "https" && uri.encodedAuthority == "kotoholo.vercel.app" &&
                    uri.encodedPath.orEmpty().matches(Regex("/join/[A-Za-z0-9_-]{24,64}")))
                val share = Intent(Intent.ACTION_SEND).apply {
                    type = "text/plain"
                    putExtra(Intent.EXTRA_TEXT, args.url)
                }
                host.startActivity(Intent.createChooser(share, args.title.take(60)))
                invoke.resolve()
            } catch (_: Exception) {
                invoke.reject("Could not share this invite.")
            }
        }
    }

    @Command
    fun savePng(invoke: Invoke) {
        io.launch {
            val resolver = host.contentResolver
            var pending: Uri? = null
            try {
                val args = invoke.parseArgs(ImageArgs::class.java)
                require(args.filename.matches(Regex("[a-zA-Z0-9_-]{1,96}\\.png")))
                require(args.data.length <= 12_000_000)
                val bytes = Base64.decode(args.data, Base64.DEFAULT)
                val signature = byteArrayOf(0x89.toByte(), 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)
                require(bytes.size > signature.size && bytes.take(signature.size) == signature.toList())
                val metadata = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, args.filename)
                    put(MediaStore.Downloads.MIME_TYPE, "image/png")
                    put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Koto Holo")
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, metadata)
                    ?: error("Downloads unavailable")
                pending = uri
                resolver.openOutputStream(uri)?.use { it.write(bytes) } ?: error("Could not open file")
                val ready = ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }
                check(resolver.update(uri, ready, null, null) == 1)
                invoke.resolve()
            } catch (_: Exception) {
                pending?.let { runCatching { resolver.delete(it, null, null) } }
                invoke.reject("Could not save the receipt to Downloads.")
            }
        }
    }
}
