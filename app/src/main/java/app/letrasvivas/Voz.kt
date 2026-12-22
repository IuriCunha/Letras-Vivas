package app.letrasvivas

import android.content.Context
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import java.util.Locale

/**
 * Fala em pt-BR pela voz do Google (ou, na falta dela, pela voz padrão do aparelho).
 * Todos os métodos devem ser chamados na thread principal.
 */
class Voz(
    private val contexto: Context,
    private val aoTerminar: (id: Int) -> Unit,
    private val aoMudarEstado: (estado: String) -> Unit,
) {
    private class Fala(val id: Int, val texto: String, val online: Boolean) {
        val chave = "$id/${if (online) "online" else "local"}"
    }

    private val principal = Handler(Looper.getMainLooper())
    private var tts: TextToSpeech? = null
    private var vozLocal: Voice? = null
    private var vozOnline: Voice? = null
    private var atual: Fala? = null
    private var evitarOnlineAte = 0L

    /** "carregando", "pronta" ou "ausente" (sem voz em português no aparelho). */
    var estado = "carregando"
        private set

    fun iniciar() {
        encerrar()
        mudarEstado("carregando")
        criar(GOOGLE)
    }

    private fun criar(motor: String?) {
        var criado: TextToSpeech? = null
        criado = TextToSpeech(contexto, { resultado ->
            // Posta para garantir que "criado" já foi atribuído.
            principal.post {
                val t = criado
                if (t == null || t !== tts) return@post
                val pronto = resultado == TextToSpeech.SUCCESS && preparar(t)
                when {
                    pronto -> mudarEstado("pronta")
                    motor != null -> {
                        t.shutdown()
                        criar(null)
                    }
                    else -> mudarEstado("ausente")
                }
            }
        }, motor)
        tts = criado
    }

    private fun preparar(t: TextToSpeech): Boolean {
        if (t.setLanguage(BRASIL) < TextToSpeech.LANG_AVAILABLE) return false
        t.setSpeechRate(0.85f)

        val vozes = try {
            t.voices.orEmpty().filter {
                it.locale.language in listOf("pt", "por") && it.locale.country in listOf("BR", "BRA") &&
                    TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED !in it.features.orEmpty()
            }
        } catch (e: Exception) {
            emptyList() // Alguns motores falham ao listar; fica a voz padrão do idioma.
        }
        val locais = vozes.filter { !it.isNetworkConnectionRequired }
        val padrao = t.defaultVoice?.name
        vozLocal = locais.firstOrNull { it.name == padrao } ?: locais.maxByOrNull { it.quality }
        // Só usa a versão online da mesma pessoa, para a voz não mudar no meio do jogo.
        val base = vozLocal?.name?.removeSuffix("-local")
        vozOnline = vozes.firstOrNull {
            it.isNetworkConnectionRequired && (base == null || it.name.removeSuffix("-network") == base)
        }

        t.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(chave: String) = naPrincipal(chave) { principal.removeCallbacks(limiteOnline) }
            override fun onDone(chave: String) = naPrincipal(chave) { concluir() }
            @Deprecated("Deprecated in Java")
            override fun onError(chave: String) = naPrincipal(chave) { falhou() }
            override fun onError(chave: String, erro: Int) = naPrincipal(chave) { falhou() }
        })
        return true
    }

    /** Ignora avisos de falas que já foram substituídas por outra. */
    private fun naPrincipal(chave: String, acao: () -> Unit) {
        principal.post { if (atual?.chave == chave) acao() }
    }

    private val limiteOnline = Runnable { falhou() }

    /** [rapida]: usa sempre a voz instalada, sem esperar a rede (letras tocadas). */
    fun falar(id: Int, texto: String, rapida: Boolean) {
        if (estado != "pronta") {
            aoTerminar(id)
            return
        }
        val podeOnline = vozOnline != null && System.currentTimeMillis() >= evitarOnlineAte
        enviar(Fala(id, texto, podeOnline && (!rapida || vozLocal == null)))
    }

    private fun enviar(fala: Fala) {
        val t = tts ?: return
        principal.removeCallbacks(limiteOnline)
        atual = fala
        val voz = if (fala.online) vozOnline else vozLocal
        if (voz != null) t.voice = voz
        if (fala.online) principal.postDelayed(limiteOnline, 2000)
        if (t.speak(fala.texto, TextToSpeech.QUEUE_FLUSH, Bundle(), fala.chave) != TextToSpeech.SUCCESS) falhou()
    }

    private fun falhou() {
        principal.removeCallbacks(limiteOnline)
        val fala = atual ?: return
        if (fala.online) {
            // Sem rede: passa um minuto só com a voz instalada.
            evitarOnlineAte = System.currentTimeMillis() + 60_000
            enviar(Fala(fala.id, fala.texto, false))
        } else {
            concluir()
        }
    }

    private fun concluir() {
        principal.removeCallbacks(limiteOnline)
        val fala = atual ?: return
        atual = null
        aoTerminar(fala.id)
    }

    fun parar() {
        tts?.stop()
        concluir()
    }

    fun encerrar() {
        principal.removeCallbacks(limiteOnline)
        atual = null
        tts?.shutdown()
        tts = null
        vozLocal = null
        vozOnline = null
    }

    private fun mudarEstado(novo: String) {
        estado = novo
        aoMudarEstado(novo)
    }

    private companion object {
        const val GOOGLE = "com.google.android.tts"
        val BRASIL = Locale("pt", "BR")
    }
}
