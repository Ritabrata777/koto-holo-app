package app.kotoholo.mobile

import android.content.Intent
import android.os.Bundle
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.updatePadding

class MainActivity : TauriActivity() {
    private var inviteToken: String? = null
    private var webView: WebView? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        inviteToken = if (savedInstanceState == null) parseInvite(intent) else savedInstanceState.getString("inviteToken")
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        val content = findViewById<android.view.View>(android.R.id.content)
        ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val keyboard = insets.getInsets(WindowInsetsCompat.Type.ime())
            view.updatePadding(left = bars.left, top = bars.top, right = bars.right, bottom = maxOf(bars.bottom, keyboard.bottom))
            WindowInsetsCompat.CONSUMED
        }
        ViewCompat.requestApplyInsets(content)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        outState.putString("inviteToken", inviteToken)
        super.onSaveInstanceState(outState)
    }

    override fun onWebViewCreate(webView: WebView) {
        super.onWebViewCreate(webView)
        this.webView = webView
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        inviteToken = parseInvite(intent) ?: return
        webView?.evaluateJavascript("window.dispatchEvent(new Event('koto-invite'))", null)
    }

    fun takeInvite(): String? = inviteToken.also { inviteToken = null }

    private fun parseInvite(intent: Intent): String? {
        val uri = intent.data ?: return null
        if (intent.action != Intent.ACTION_VIEW) return null
        val token = when {
            uri.scheme == "kotoholo" && uri.encodedAuthority == "join" -> uri.encodedPath?.removePrefix("/")
            uri.scheme in listOf("https", "http") && uri.encodedAuthority == "kotoholo.vercel.app" &&
                uri.encodedPath?.startsWith("/join/") == true -> uri.encodedPath?.removePrefix("/join/")
            else -> null
        }?.removeSuffix("/")
        return token?.takeIf { it.matches(Regex("[A-Za-z0-9_-]{24,64}")) }
    }
}
