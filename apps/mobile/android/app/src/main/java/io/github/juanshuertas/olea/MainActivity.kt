package io.github.juanshuertas.olea

import android.Manifest
import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.nfc.FormatException
import android.nfc.NdefMessage
import android.nfc.NdefRecord
import android.nfc.NfcAdapter
import android.nfc.Tag
import android.nfc.TagLostException
import android.nfc.tech.Ndef
import android.nfc.tech.NdefFormatable
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.widget.FrameLayout
import android.widget.ImageButton
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.isVisible
import androidx.core.view.updateLayoutParams
import androidx.core.view.updatePadding
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewClientCompat
import java.io.IOException
import org.json.JSONObject

/**
 * O.L.E.A. para Android (Samsung y demás).
 *
 * Muestra la pantalla de inicio incluida en la app (assets/www, la misma de iPhone) y abre
 * las secciones del sitio público de O.L.E.A. dentro de la misma vista. Los enlaces a otras
 * webs se abren en el navegador del teléfono.
 */
class MainActivity : ComponentActivity() {

    private lateinit var webView: WebView
    private lateinit var homeButton: ImageButton

    private val assetLoader by lazy {
        WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()
    }

    private var pendingFileCallback: ValueCallback<Array<Uri>>? = null
    private var pendingGeoOrigin: String? = null
    private var pendingGeoCallback: GeolocationPermissions.Callback? = null
    private var pendingWebPermission: PermissionRequest? = null
    private val nfc: NfcAdapter? by lazy { NfcAdapter.getDefaultAdapter(this) }

    private val fileChooser =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            pendingFileCallback?.onReceiveValue(
                WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data),
            )
            pendingFileCallback = null
        }

    private val locationPermission =
        registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { grants ->
            val granted = grants.values.any { it }
            pendingGeoCallback?.invoke(pendingGeoOrigin, granted, false)
            pendingGeoCallback = null
            pendingGeoOrigin = null
        }

    private val cameraPermission =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            val request = pendingWebPermission
            if (request != null) {
                if (granted) {
                    request.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE))
                } else {
                    request.deny()
                }
            }
            pendingWebPermission = null
        }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)

        val root = FrameLayout(this).apply {
            setBackgroundColor(ContextCompat.getColor(context, R.color.olea_obsidian_deep))
        }

        webView = WebView(this).apply {
            setBackgroundColor(ContextCompat.getColor(context, R.color.olea_obsidian_deep))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = true
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.setGeolocationEnabled(true)
            settings.setSupportMultipleWindows(false)
            webViewClient = OleaClient()
            webChromeClient = OleaChromeClient()
            addJavascriptInterface(OleaCard(), "OleaNative")
        }
        root.addView(webView, FrameLayout.LayoutParams(MATCH, MATCH))

        val size = (48 * resources.displayMetrics.density).toInt()
        homeButton = ImageButton(this).apply {
            setImageResource(R.drawable.ic_home)
            setBackgroundResource(R.drawable.home_button_bg)
            contentDescription = getString(R.string.home)
            elevation = 6 * resources.displayMetrics.density
            isVisible = false
            setOnClickListener { goHome() }
        }
        root.addView(
            homeButton,
            FrameLayout.LayoutParams(size, size, Gravity.BOTTOM or Gravity.START),
        )
        setContentView(root)

        // Android 15 dibuja la app bajo las barras del sistema: dejamos el espacio justo.
        val margin = (16 * resources.displayMetrics.density).toInt()
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout(),
            )
            view.updatePadding(left = bars.left, top = bars.top, right = bars.right, bottom = bars.bottom)
            homeButton.updateLayoutParams<FrameLayout.LayoutParams> {
                leftMargin = margin
                bottomMargin = margin + (24 * resources.displayMetrics.density).toInt()
            }
            WindowInsetsCompat.CONSUMED
        }

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (webView.canGoBack()) {
                        webView.goBack()
                    } else {
                        finish()
                    }
                }
            },
        )

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
        } else {
            goHome()
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onPause() {
        super.onPause()
        nfc?.disableReaderMode(this)
    }

    override fun onDestroy() {
        webView.destroy()
        super.onDestroy()
    }

    private fun goHome(failedUrl: String? = null) {
        val url = if (failedUrl != null) {
            HOME_URL + "?offline=1&retry=" + Uri.encode(failedUrl)
        } else {
            HOME_URL
        }
        webView.loadUrl(url)
    }

    private fun updateHomeButton(url: String?) {
        homeButton.isVisible = url != null && !url.startsWith(LOCAL_ORIGIN)
    }

    private fun openOutside(uri: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
        } catch (_: ActivityNotFoundException) {
            // Nada que abra ese enlace en el teléfono: se ignora.
        }
    }

    private inner class OleaClient : WebViewClientCompat() {

        override fun shouldInterceptRequest(
            view: WebView,
            request: WebResourceRequest,
        ): WebResourceResponse? = assetLoader.shouldInterceptRequest(request.url)

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val url = request.url.toString()
            if (url.startsWith(LOCAL_ORIGIN) || url.startsWith(SITE)) return false
            // Otras webs, correo y teléfono se abren fuera de la app.
            openOutside(request.url)
            return true
        }

        override fun doUpdateVisitedHistory(view: WebView, url: String?, isReload: Boolean) {
            updateHomeButton(url)
        }

        override fun onPageFinished(view: WebView, url: String?) {
            updateHomeButton(url)
        }

        override fun onReceivedError(
            view: WebView,
            request: WebResourceRequest,
            error: androidx.webkit.WebResourceErrorCompat,
        ) {
            // Solo si falla la página entera (sin red o sin servidor), volvemos al inicio de la app.
            // Un 404 del sitio no entra aquí: GitHub Pages responde 404 en rutas válidas de la app web.
            if (request.isForMainFrame && !request.url.toString().startsWith(LOCAL_ORIGIN)) {
                goHome(request.url.toString())
            }
        }
    }

    private inner class OleaChromeClient : WebChromeClient() {

        override fun onShowFileChooser(
            webView: WebView,
            filePathCallback: ValueCallback<Array<Uri>>,
            fileChooserParams: FileChooserParams,
        ): Boolean {
            pendingFileCallback?.onReceiveValue(null)
            pendingFileCallback = filePathCallback
            return try {
                fileChooser.launch(
                    Intent.createChooser(fileChooserParams.createIntent(), getString(R.string.choose_file)),
                )
                true
            } catch (_: ActivityNotFoundException) {
                pendingFileCallback = null
                false
            }
        }

        override fun onGeolocationPermissionsShowPrompt(
            origin: String,
            callback: GeolocationPermissions.Callback,
        ) {
            if (!origin.startsWith(SITE_ORIGIN)) {
                callback.invoke(origin, false, false)
                return
            }
            if (hasPermission(Manifest.permission.ACCESS_FINE_LOCATION) ||
                hasPermission(Manifest.permission.ACCESS_COARSE_LOCATION)
            ) {
                callback.invoke(origin, true, false)
                return
            }
            pendingGeoOrigin = origin
            pendingGeoCallback = callback
            locationPermission.launch(
                arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION),
            )
        }

        override fun onPermissionRequest(request: PermissionRequest) {
            val wantsCamera = PermissionRequest.RESOURCE_VIDEO_CAPTURE in request.resources
            if (!wantsCamera || !request.origin.toString().startsWith(SITE_ORIGIN)) {
                request.deny()
                return
            }
            if (hasPermission(Manifest.permission.CAMERA)) {
                request.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE))
            } else {
                pendingWebPermission = request
                cameraPermission.launch(Manifest.permission.CAMERA)
            }
        }
    }

    /**
     * Puente con el chip NFC. La página pide «write» o «read» y la respuesta vuelve por
     * `window.oleaNfcResult(ok, texto)`. En la tarjeta solo se graba un enlace de verificación.
     */
    private inner class OleaCard {

        @JavascriptInterface
        fun nfc(action: String, url: String) {
            runOnUiThread { start(action, url) }
        }

        private fun start(action: String, url: String) {
            // Solo la página de O.L.E.A. puede usarlo, y solo para sus propias credenciales.
            if (webView.url?.startsWith(SITE) != true) return
            val adapter = nfc
            when {
                adapter == null -> return answer(false, "Este teléfono no tiene NFC.")
                !adapter.isEnabled -> return answer(false, "Activa NFC en los ajustes del teléfono.")
                action == "write" && (!url.startsWith("${SITE}verificar#") || url.length > 480) ->
                    return answer(false, "Ese enlace no es una credencial de O.L.E.A.")
            }
            val flags = NfcAdapter.FLAG_READER_NFC_A or NfcAdapter.FLAG_READER_NFC_B or
                NfcAdapter.FLAG_READER_NFC_F or NfcAdapter.FLAG_READER_NFC_V
            adapter?.enableReaderMode(
                this@MainActivity,
                { tag ->
                    val (ok, text) = try {
                        if (action == "write") write(tag, url) else read(tag)
                    } catch (_: TagLostException) {
                        false to "La tarjeta se alejó antes de terminar."
                    } catch (_: IOException) {
                        false to "No se pudo leer la tarjeta."
                    } catch (_: FormatException) {
                        false to "La tarjeta tiene un formato que no se reconoce."
                    }
                    runOnUiThread {
                        adapter.disableReaderMode(this@MainActivity)
                        answer(ok, text)
                    }
                },
                flags,
                null,
            )
        }

        private fun write(tag: Tag, url: String): Pair<Boolean, String> {
            val message = NdefMessage(NdefRecord.createUri(url))
            val ndef = Ndef.get(tag)
            if (ndef == null) {
                val blank = NdefFormatable.get(tag) ?: return false to "La tarjeta no admite este formato."
                blank.use { it.connect(); it.format(message) }
                return true to ""
            }
            return ndef.use {
                it.connect()
                when {
                    !it.isWritable -> false to "La tarjeta está bloqueada."
                    it.maxSize < message.toByteArray().size ->
                        false to "La tarjeta es muy pequeña. Usa una NTAG215 o NTAG216."
                    else -> {
                        it.writeNdefMessage(message)
                        true to ""
                    }
                }
            }
        }

        private fun read(tag: Tag): Pair<Boolean, String> {
            val message = Ndef.get(tag)?.use { it.connect(); it.ndefMessage }
            val uri = message?.records?.firstNotNullOfOrNull { it.toUri() }
                ?: return false to "La tarjeta no tiene una credencial de O.L.E.A."
            return true to uri.toString()
        }

        private fun answer(ok: Boolean, text: String) {
            webView.evaluateJavascript(
                "window.oleaNfcResult && window.oleaNfcResult($ok, ${JSONObject.quote(text)})",
                null,
            )
        }
    }

    private fun hasPermission(permission: String): Boolean =
        ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED

    private companion object {
        const val MATCH = ViewGroup.LayoutParams.MATCH_PARENT
        const val SITE_ORIGIN = "https://juanshuertas.github.io"
        const val SITE = "$SITE_ORIGIN/antarctic-maritime-observation-hub/olea/"
        const val LOCAL_ORIGIN = "https://appassets.androidplatform.net/"
        const val HOME_URL = "${LOCAL_ORIGIN}assets/www/index.html"
    }
}
