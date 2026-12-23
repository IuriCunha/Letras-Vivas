package app.letrasvivas

import android.app.Activity
import android.app.PendingIntent
import android.content.ActivityNotFoundException
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.provider.Settings
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/**
 * Procura, baixa e instala versões novas publicadas no GitHub Releases do projeto.
 * O Android só aceita a atualização se ela tiver a mesma chave de assinatura do app instalado
 * e sempre pede a confirmação de quem usa o aparelho.
 *
 * [avisar] recebe (situação, detalhe) na thread principal; os textos ficam em jogo.js.
 */
class Atualizador(private val tela: Activity, private val avisar: (String, String) -> Unit) {

    private class Versao(val nome: String, val endereco: String)

    private val fila = Executors.newSingleThreadExecutor()
    private val memoria = tela.getSharedPreferences("atualizador", Context.MODE_PRIVATE)
    private var nova: Versao? = null
    private var ocupado = false

    val versaoInstalada: String =
        tela.packageManager.getPackageInfo(tela.packageName, 0).versionName.orEmpty()

    private val resposta = object : BroadcastReceiver() {
        @Suppress("DEPRECATION")
        override fun onReceive(contexto: Context, aviso: Intent) {
            when (aviso.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
                PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                    avisar("instalando", "")
                    aviso.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)?.let { tela.startActivity(it) }
                }
                PackageInstaller.STATUS_SUCCESS -> Unit
                PackageInstaller.STATUS_FAILURE_ABORTED -> avisar("erro", "Atualização cancelada.")
                PackageInstaller.STATUS_FAILURE_STORAGE -> avisar("erro", "Falta espaço no aparelho.")
                else -> avisar("erro", "O Android não aceitou a atualização. Baixe a versão nova pela página do projeto.")
            }
        }
    }

    init {
        val filtro = IntentFilter(ACAO)
        if (Build.VERSION.SDK_INT >= 33) {
            tela.registerReceiver(resposta, filtro, Context.RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("UnspecifiedRegisterReceiverFlag")
            tela.registerReceiver(resposta, filtro)
        }
    }

    /** Consulta automática, no máximo uma vez por dia. Falhas (sem internet) ficam em silêncio. */
    fun procurarSeFazTempo() {
        val agora = System.currentTimeMillis()
        if (agora - memoria.getLong("ultima", 0) in 0 until UM_DIA) return
        procurar(silencioso = true)
    }

    fun procurar(silencioso: Boolean = false) {
        if (!silencioso) avisar("procurando", "")
        emSegundoPlano(silencioso, "Não foi possível consultar o GitHub. Verifique a internet.") {
            val achada = consultar()
            memoria.edit().putLong("ultima", System.currentTimeMillis()).apply()
            naTela {
                nova = achada
                if (achada != null) avisar("nova", achada.nome) else if (!silencioso) avisar("atual", "")
            }
        }
    }

    private fun consultar(): Versao? {
        val conexao = abrir("https://api.github.com/repos/$PROJETO/releases/latest")
        try {
            if (conexao.responseCode == HttpURLConnection.HTTP_NOT_FOUND) return null // nada publicado
            if (conexao.responseCode != HttpURLConnection.HTTP_OK) throw IOException("HTTP ${conexao.responseCode}")
            val dados = JSONObject(conexao.inputStream.bufferedReader().use { it.readText() })
            val nome = dados.getString("tag_name").removePrefix("v")
            if (!maisNova(nome, versaoInstalada)) return null
            val arquivos = dados.getJSONArray("assets")
            for (i in 0 until arquivos.length()) {
                val endereco = arquivos.getJSONObject(i).getString("browser_download_url")
                // O nome do repositório pode mudar; o dono, não. A assinatura do APK é conferida pelo Android.
                if (endereco.startsWith("https://github.com/$DONO/", ignoreCase = true) && endereco.endsWith(".apk")) return Versao(nome, endereco)
            }
            throw IOException("Versão $nome publicada sem APK")
        } finally {
            conexao.disconnect()
        }
    }

    fun instalar() {
        val versao = nova ?: return procurar()
        if (Build.VERSION.SDK_INT >= 26 && !tela.packageManager.canRequestPackageInstalls()) {
            avisar("permitir", "")
            try {
                tela.startActivity(
                    Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${tela.packageName}"))
                )
            } catch (e: ActivityNotFoundException) {
                avisar("erro", "Autorize a instalação de apps nas configurações do Android.")
            }
            return
        }
        avisar("baixando", "0")
        emSegundoPlano(false, "O download falhou. Verifique a internet e tente de novo.") {
            val arquivo = File(tela.cacheDir, "atualizacao.apk")
            try {
                baixar(versao.endereco, arquivo)
                @Suppress("DEPRECATION")
                val pacote = tela.packageManager.getPackageArchiveInfo(arquivo.path, 0)
                if (pacote?.packageName != tela.packageName) throw IOException("APK inesperado")
                entregarAoAndroid(arquivo)
            } finally {
                arquivo.delete()
            }
        }
    }

    private fun baixar(endereco: String, destino: File) {
        val conexao = abrir(endereco)
        try {
            if (conexao.responseCode != HttpURLConnection.HTTP_OK) throw IOException("HTTP ${conexao.responseCode}")
            val total = conexao.contentLength
            var lidos = 0L
            var ultimo = 0
            conexao.inputStream.use { entrada ->
                destino.outputStream().use { saida ->
                    val bloco = ByteArray(32 * 1024)
                    while (true) {
                        val n = entrada.read(bloco)
                        if (n < 0) break
                        saida.write(bloco, 0, n)
                        lidos += n
                        val porcento = if (total > 0) (lidos * 100 / total).toInt() else 0
                        if (porcento >= ultimo + 5) {
                            ultimo = porcento
                            naTela { avisar("baixando", "$porcento") }
                        }
                    }
                }
            }
            if (total > 0 && lidos != total.toLong()) throw IOException("Download incompleto")
        } finally {
            conexao.disconnect()
        }
    }

    private fun entregarAoAndroid(arquivo: File) {
        val instalador = tela.packageManager.packageInstaller
        val parametros = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
        parametros.setAppPackageName(tela.packageName)
        val id = instalador.createSession(parametros)
        instalador.openSession(id).use { sessao ->
            sessao.openWrite("app", 0, arquivo.length()).use { saida ->
                arquivo.inputStream().use { it.copyTo(saida) }
                sessao.fsync(saida)
            }
            // O instalador preenche o aviso com o resultado; por isso ele precisa ser mutável.
            val mutavel = if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
            val aviso = PendingIntent.getBroadcast(
                tela, id, Intent(ACAO).setPackage(tela.packageName), PendingIntent.FLAG_UPDATE_CURRENT or mutavel
            )
            sessao.commit(aviso.intentSender)
        }
    }

    private fun abrir(endereco: String) = (URL(endereco).openConnection() as HttpURLConnection).apply {
        connectTimeout = 10_000
        readTimeout = 20_000
        setRequestProperty("User-Agent", "LetrasVivas")
    }

    private fun emSegundoPlano(silencioso: Boolean, falha: String, tarefa: () -> Unit) {
        if (ocupado) {
            if (!silencioso) avisar("erro", "Aguarde um instante e tente de novo.")
            return
        }
        ocupado = true
        fila.execute {
            val erro = try {
                tarefa()
                null
            } catch (e: Exception) {
                e
            }
            naTela {
                ocupado = false
                if (erro != null && !silencioso) avisar("erro", falha)
            }
        }
    }

    private fun naTela(acao: () -> Unit) = tela.runOnUiThread { if (!tela.isDestroyed) acao() }

    fun encerrar() {
        tela.unregisterReceiver(resposta)
        fila.shutdown()
    }

    companion object {
        private const val DONO = "IuriCunha"
        const val PROJETO = "$DONO/Letras-Vivas"
        private const val ACAO = "app.letrasvivas.INSTALACAO"
        private const val UM_DIA = 24 * 60 * 60 * 1000L

        /** Compara versões como "0.10" e "0.9", parte por parte. */
        fun maisNova(a: String, b: String): Boolean {
            val x = a.split(".").map { it.toIntOrNull() ?: 0 }
            val y = b.split(".").map { it.toIntOrNull() ?: 0 }
            for (i in 0 until maxOf(x.size, y.size)) {
                val d = x.getOrElse(i) { 0 } - y.getOrElse(i) { 0 }
                if (d != 0) return d > 0
            }
            return false
        }
    }
}
