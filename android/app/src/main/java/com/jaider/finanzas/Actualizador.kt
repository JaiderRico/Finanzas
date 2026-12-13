package com.jaider.finanzas

import android.content.Context
import android.content.pm.PackageManager
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/** Busca la última versión en los Releases del repo público y descarga el APK. No lleva claves ni datos. */
object Actualizador {
    private const val ULTIMA = "https://api.github.com/repos/JaiderRico/Finanzas/releases/latest"
    private const val NOMBRE_APK = "Finanzas.apk"

    class Disponible(val version: String, val notas: String, val url: String, val tamano: Long)

    /** "v1.10.0" > "1.9.3": compara número por número, no como texto. */
    fun esMasNueva(remota: String, actual: String): Boolean {
        fun partes(v: String) = v.trim().removePrefix("v").removePrefix("V").split('.').map { it.takeWhile(Char::isDigit).toIntOrNull() ?: 0 }
        val a = partes(remota)
        val b = partes(actual)
        for (i in 0 until maxOf(a.size, b.size)) {
            val x = a.getOrElse(i) { 0 }
            val y = b.getOrElse(i) { 0 }
            if (x != y) return x > y
        }
        return false
    }

    /** Devuelve la versión nueva, o null si ya tienes la última. Lanza error si no hay internet. */
    fun buscar(actual: String): Disponible? {
        val c = abrir(ULTIMA)
        try {
            if (c.responseCode != 200) throw IllegalStateException("GitHub respondió ${c.responseCode}")
            val j = JSONObject(c.inputStream.bufferedReader().use { it.readText() })
            val version = j.getString("tag_name")
            if (!esMasNueva(version, actual)) return null
            val activos = j.getJSONArray("assets")
            for (i in 0 until activos.length()) {
                val a = activos.getJSONObject(i)
                if (a.getString("name") == NOMBRE_APK) {
                    return Disponible(version.removePrefix("v"), j.optString("body"), a.getString("browser_download_url"), a.optLong("size"))
                }
            }
            throw IllegalStateException("La versión $version no trae $NOMBRE_APK")
        } finally {
            c.disconnect()
        }
    }

    fun descargar(context: Context, url: String, progreso: (Int) -> Unit): File {
        require(url.startsWith("https://github.com/JaiderRico/Finanzas/")) { "Dirección de descarga no permitida" }
        val carpeta = File(context.cacheDir, "actualizaciones").apply { deleteRecursively(); mkdirs() }
        val destino = File(carpeta, NOMBRE_APK)
        val c = abrir(url)
        try {
            if (c.responseCode != 200) throw IllegalStateException("La descarga respondió ${c.responseCode}")
            val total = c.contentLengthLong
            var leido = 0L
            var ultimo = -1
            c.inputStream.use { entrada ->
                destino.outputStream().use { salida ->
                    val buf = ByteArray(64 * 1024)
                    while (true) {
                        val n = entrada.read(buf)
                        if (n < 0) break
                        salida.write(buf, 0, n)
                        leido += n
                        if (total > 0) {
                            val p = (leido * 100 / total).toInt()
                            if (p != ultimo) { ultimo = p; progreso(p) }
                        }
                    }
                }
            }
            if (total > 0 && leido != total) throw IllegalStateException("La descarga quedó incompleta")
        } finally {
            c.disconnect()
        }
        if (!firmaIgual(context, destino)) {
            destino.delete()
            throw IllegalStateException("El archivo no está firmado con la misma llave. No lo instalo.")
        }
        return destino
    }

    /** Solo se instala un APK firmado con la misma llave que la app instalada. */
    @Suppress("DEPRECATION")
    private fun firmaIgual(context: Context, apk: File): Boolean {
        val pm = context.packageManager
        val flags = PackageManager.GET_SIGNING_CERTIFICATES
        val nuevo = pm.getPackageArchiveInfo(apk.path, flags)?.signingInfo?.apkContentsSigners ?: return false
        val actual = pm.getPackageInfo(context.packageName, flags).signingInfo?.apkContentsSigners ?: return false
        return nuevo.isNotEmpty() && nuevo.map { it.toCharsString() }.toSet() == actual.map { it.toCharsString() }.toSet()
    }

    private fun abrir(url: String): HttpURLConnection = (URL(url).openConnection() as HttpURLConnection).apply {
        connectTimeout = 15000
        readTimeout = 30000
        instanceFollowRedirects = true
        setRequestProperty("Accept", "application/vnd.github+json")
        setRequestProperty("User-Agent", "Finanzas-Android")
    }
}
