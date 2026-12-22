package app.letrasvivas

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.view.View
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.io.IOException

class MainActivity : Activity() {

    private lateinit var tela: WebView
    private lateinit var voz: Voz
    private lateinit var atualizador: Atualizador
    private var foiInstalarVoz = false

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(estado: Bundle?) {
        super.onCreate(estado)
        volumeControlStream = AudioManager.STREAM_MUSIC
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        if (Build.VERSION.SDK_INT >= 28) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }

        voz = Voz(
            this,
            aoTerminar = { id -> js("aoTerminarFala($id)") },
            aoMudarEstado = { novo -> js("aoMudarVoz('$novo')") },
        )
        atualizador = Atualizador(this) { situacao, detalhe ->
            js("aoAtualizar(${JSONObject.quote(situacao)}, ${JSONObject.quote(detalhe)})")
        }
        tela = WebView(this).apply {
            setBackgroundColor(getColor(R.color.ceu))
            overScrollMode = View.OVER_SCROLL_NEVER
            isLongClickable = false
            setOnLongClickListener { true }
            isHapticFeedbackEnabled = false
            settings.javaScriptEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.blockNetworkLoads = true // o jogo só usa arquivos do próprio app
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.textZoom = 100
            settings.setSupportZoom(false)
            webViewClient = SomenteArquivosDoApp()
            addJavascriptInterface(Ponte(), "Android")
        }
        setContentView(tela)
        voz.iniciar()
        tela.loadUrl("$ORIGEM/index.html")
    }

    private fun js(chamada: String) {
        if (::tela.isInitialized) tela.evaluateJavascript("window.jogo && jogo.$chamada", null)
    }

    /** Métodos que o jogo chama (jogo.js). Chegam em outra thread. */
    private inner class Ponte {
        @JavascriptInterface
        fun falar(id: Int, texto: String, rapida: Boolean) = runOnUiThread { voz.falar(id, texto, rapida) }

        @JavascriptInterface
        fun calar() = runOnUiThread { voz.parar() }

        @JavascriptInterface
        fun pedirEstadoDaVoz() = runOnUiThread {
            js("aoMudarVoz('${voz.estado}')")
            atualizador.procurarSeFazTempo()
        }

        @JavascriptInterface
        fun versao(): String = atualizador.versaoInstalada

        @JavascriptInterface
        fun procurarAtualizacao() = runOnUiThread { atualizador.procurar() }

        @JavascriptInterface
        fun instalarAtualizacao() = runOnUiThread { atualizador.instalar() }

        /** Só abre páginas conhecidas do projeto, no navegador do aparelho. */
        @JavascriptInterface
        fun abrirPagina(qual: String) = runOnUiThread {
            val final = if (qual == "sugerir") "/issues/new?template=nova-palavra.yml" else ""
            try {
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://github.com/${Atualizador.PROJETO}$final")))
            } catch (e: ActivityNotFoundException) {
                js("aoAtualizar('erro', 'Nenhum navegador encontrado neste aparelho.')")
            }
        }

        @JavascriptInterface
        fun instalarVoz() = runOnUiThread {
            val google = Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA).setPackage("com.google.android.tts")
            val opcoes = listOf(
                google,
                Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA),
                Intent("com.android.settings.TTS_SETTINGS"),
            )
            for (opcao in opcoes) {
                try {
                    startActivity(opcao)
                    foiInstalarVoz = true
                    break
                } catch (e: ActivityNotFoundException) {
                    continue
                } catch (e: SecurityException) {
                    continue
                }
            }
        }
    }

    /** Entrega os arquivos de assets/www e recusa qualquer outro endereço. */
    private inner class SomenteArquivosDoApp : WebViewClient() {
        override fun shouldInterceptRequest(view: WebView, pedido: WebResourceRequest): WebResourceResponse {
            val url = pedido.url
            val caminho = url.path.orEmpty().trimStart('/')
            if ("${url.scheme}://${url.host}" == ORIGEM && ".." !in caminho) {
                try {
                    val tipo = TIPOS[caminho.substringAfterLast('.')] ?: "application/octet-stream"
                    return WebResourceResponse(tipo, "utf-8", assets.open("www/$caminho"))
                } catch (e: IOException) {
                    // Arquivo inexistente: responde 404 abaixo.
                }
            }
            return WebResourceResponse(
                "text/plain", "utf-8", 404, "Not Found", emptyMap(), ByteArrayInputStream(ByteArray(0))
            )
        }

        override fun shouldOverrideUrlLoading(view: WebView, pedido: WebResourceRequest) = true
    }

    override fun onResume() {
        super.onResume()
        tela.onResume()
        if (foiInstalarVoz) {
            foiInstalarVoz = false
            voz.iniciar()
        }
    }

    override fun onPause() {
        voz.parar()
        tela.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        voz.encerrar()
        atualizador.encerrar()
        tela.destroy()
        super.onDestroy()
    }

    /** Volta uma tela; no início, sai do app. */
    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        tela.evaluateJavascript("window.jogo ? jogo.aoVoltar() : false") { tratado ->
            if (tratado != "true") finish()
        }
    }

    @Suppress("DEPRECATION")
    override fun onWindowFocusChanged(comFoco: Boolean) {
        super.onWindowFocusChanged(comFoco)
        if (comFoco) {
            window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or
                View.SYSTEM_UI_FLAG_FULLSCREEN or
                View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE or
                View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or
                View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
        }
    }

    private companion object {
        // Domínio reservado pelo Android para conteúdo interno; nunca acessa a rede.
        const val ORIGEM = "https://appassets.androidplatform.net"
        val TIPOS = mapOf(
            "html" to "text/html", "css" to "text/css", "js" to "text/javascript",
            "json" to "application/json", "svg" to "image/svg+xml", "woff2" to "font/woff2",
            "mp3" to "audio/mpeg",
        )
    }
}
