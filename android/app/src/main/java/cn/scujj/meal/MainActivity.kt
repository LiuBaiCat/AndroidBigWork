package cn.scujj.meal

import android.app.Activity
import android.os.Bundle
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import android.webkit.*
import android.view.WindowInsets
import android.view.View
import android.widget.FrameLayout

class MainActivity : Activity() {
    private lateinit var page: WebView
    private var selection: ValueCallback<Array<Uri>>? = null
    private val home = "https://appassets.androidplatform.net/index.html"
    private val demo by lazy { runCatching { assets.open("demo-url.txt").bufferedReader().use { it.readText().trim() } }.getOrDefault("") }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        page = WebView(this)
        val container = FrameLayout(this)
        container.setBackgroundColor(0xffffffff.toInt())
        container.addView(page)
        page.setBackgroundColor(0xffffffff.toInt())
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            window.setDecorFitsSystemWindows(false)
            container.setOnApplyWindowInsetsListener { view, insets ->
                val bars = insets.getInsets(WindowInsets.Type.systemBars() or
                    WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
                WindowInsets.CONSUMED
            }
        }
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or
            View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        page.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            blockNetworkLoads = false
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
        }
        page.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                selection?.onReceiveValue(null)
                selection = callback
                val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "image/*"
                }
                try { startActivityForResult(intent, 100) }
                catch (_: android.content.ActivityNotFoundException) {
                    selection = null
                    callback.onReceiveValue(null)
                    Toast.makeText(this@MainActivity, "未找到图片选择器", Toast.LENGTH_SHORT).show()
                }
                return true
            }
        }
        page.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (request.url.toString().trimEnd('/') == demo.trimEnd('/')) return false
                if (!request.isForMainFrame) return request.url.scheme != "https"
                return request.url.toString() != home
            }
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                if (request.url.toString().startsWith(home))
                    return WebResourceResponse("text/html", "UTF-8", assets.open("index.html"))
                val url=request.url
                val host=url.host ?: ""
                val localDemo=url.scheme=="http"&&url.port==4173&&
                    (host.startsWith("10.")||host.startsWith("192.168.")||host.matches(Regex("172\\.(1[6-9]|2[0-9]|3[01])\\..*"))||host=="127.0.0.1"||host=="localhost")
                if ((url.scheme == "https"||localDemo) && (url.toString().trimEnd('/')==demo.trimEnd('/')||!request.isForMainFrame)) return null
                return WebResourceResponse("text/plain", "UTF-8", null)
            }
            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame && demo.isNotEmpty() && request.url.toString().startsWith(demo)) view.loadUrl("$home?offline=1")
            }
        }
        setContentView(container)
        page.loadUrl(home)
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == 100) {
            val uri = data?.data?.takeIf { resultCode == RESULT_OK && it.scheme == "content" }
            selection?.onReceiveValue(uri?.let { arrayOf(it) })
            selection = null
        }
    }

    @Deprecated("Android back button")
    override fun onBackPressed() {
        page.evaluateJavascript("window.mealBack && window.mealBack()") {
            if (it != "true") finish()
        }
    }

    override fun onPause() { page.onPause(); super.onPause() }
    override fun onResume() { super.onResume(); page.onResume() }
    override fun onDestroy() { selection?.onReceiveValue(null); page.destroy(); super.onDestroy() }
}
