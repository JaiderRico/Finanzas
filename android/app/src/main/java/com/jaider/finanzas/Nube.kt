package com.jaider.finanzas

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

/**
 * Puente con Drive a través del Apps Script de Jaider (el mismo de Mi Progreso): sube el respaldo y el
 * resumen que lee Claude, y aplica las órdenes que Claude deja en «Finanzas_Bandeja». Sin el código
 * guardado no hace nada.
 */
object Nube {
    private const val URL_GAS =
        "https://script.google.com/macros/s/AKfycbwrlaJgyxtAS2uAUG4snTyA6EvFBYG17XtA5brvHYJWEvRL7clCg5lrhV2oILhdMcn7/exec"
    private const val CODIGO = "nube_codigo"

    private val hilo = Executors.newSingleThreadScheduledExecutor()
    private var pendiente: ScheduledFuture<*>? = null

    fun conectado(context: Context) = !BaseDatos.de(context).ajuste(CODIGO).isNullOrEmpty()

    /** Sincroniza en unos segundos (junta varios cambios seguidos en un solo envío). */
    // Candado aparte: el de sincronizar() dura lo que dure la red y no puede frenar la pantalla.
    fun pronto(context: Context, segundos: Long = 5) = synchronized(hilo) {
        val app = context.applicationContext
        pendiente?.cancel(false)
        pendiente = hilo.schedule({ intentar(app) }, segundos, TimeUnit.SECONDS)
    }

    private fun intentar(context: Context) {
        if (!conectado(context)) return
        val base = BaseDatos.de(context)
        try {
            sincronizar(context, base.ajuste(CODIGO)!!)
        } catch (e: Exception) {
            Log.w("Finanzas", "No se pudo sincronizar", e)
            base.guardarAjuste("nube_mensaje", "No se pudo sincronizar: ${e.message}")
        }
    }

    private fun pedir(cuerpo: JSONObject): JSONObject {
        val c = URL(URL_GAS).openConnection() as HttpURLConnection
        try {
            c.connectTimeout = 20_000
            c.readTimeout = 60_000
            c.requestMethod = "POST"
            c.doOutput = true
            c.setRequestProperty("Content-Type", "text/plain;charset=utf-8")
            c.outputStream.use { it.write(cuerpo.toString().toByteArray()) }
            // Apps Script responde con una redirección que se lee con GET (HttpURLConnection la sigue).
            val r = JSONObject(c.inputStream.bufferedReader().use { it.readText() })
            if (!r.optBoolean("ok")) throw IllegalStateException(r.optString("error", "El servidor no aceptó el pedido"))
            return r
        } finally {
            c.disconnect()
        }
    }

    private fun peticion(accion: String, codigo: String) = JSONObject().put("action", accion).put("code", codigo)

    /** Comprueba el código y lo guarda. Lanza si no sirve. */
    fun conectar(context: Context, codigo: String) {
        sincronizar(context, codigo.trim())
        BaseDatos.de(context).guardarAjuste(CODIGO, codigo.trim())
        pronto(context)
    }

    fun desconectar(context: Context) = BaseDatos.de(context).guardarAjuste(CODIGO, "")

    @Synchronized
    private fun sincronizar(context: Context, codigo: String) {
        val base = BaseDatos.de(context)
        val ordenes = pedir(peticion("finanzas_sync", codigo)).getJSONArray("items")

        val hechas = (base.ajuste("nube_hechas") ?: "").split(',').filter { it.isNotEmpty() }.toMutableList()
        val registro = JSONArray(base.ajuste("nube_registro") ?: "[]")
        val terminadas = JSONArray()
        for (i in 0 until ordenes.length()) {
            val o = ordenes.getJSONObject(i)
            val cmd = o.optJSONObject("cmd")
            val id = cmd?.optString("id").orEmpty().ifEmpty { o.getString("fid") }.replace(",", "")
            if (id !in hechas) {
                val resultado = try {
                    "✓ " + aplicar(context, cmd ?: throw IllegalArgumentException("La orden está dañada"))
                } catch (e: Exception) {
                    "✗ ${e.message}"
                }
                registro.put("$id: $resultado")
                hechas += id
                avisar(context, resultado, id)
            }
            terminadas.put(o.getString("fid"))
        }
        while (registro.length() > 30) registro.remove(0)
        base.guardarAjuste("nube_hechas", hechas.takeLast(300).joinToString(","))
        base.guardarAjuste("nube_registro", registro.toString())
        if (terminadas.length() > 0) Registro.alCambiar?.invoke()

        val envio = peticion("finanzas_sync", codigo).put("done", terminadas).put("estado", estado(context, registro))
        // Un celular sin nada todavía no sube respaldo: no hay nada que guardar.
        base.respaldo()?.let { envio.put("respaldo", it) }
        val r = pedir(envio)
        val hora = SimpleDateFormat("d/M h:mm a", Locale("es", "CO")).format(Date())
        base.guardarAjuste(
            "nube_mensaje",
            if (r.optBoolean("respaldoRetenido")) "En Drive hay un respaldo mucho más grande que este celular: restáuralo."
            else "Sincronizado el $hora"
        )
    }

    internal fun aplicar(context: Context, cmd: JSONObject): String {
        val base = BaseDatos.de(context)
        return when (cmd.optString("tipo")) {
            "factura" -> "${Factura.importar(context, cmd.toString())} (${cmd.optString("comercio")})"
            "movimiento" -> {
                val monto = cmd.optLong("monto", 0)
                require(monto > 0) { "Falta el valor" }
                val tipo = if (cmd.optString("clase") == "ingreso") Clasificador.INGRESO else Clasificador.COMPRA
                base.anotar(tipo, monto, cmd.optString("comercio"), Cambios.fechaDe(cmd), Fijos.marca(cmd.optString("quincena")))
                "${if (tipo == Clasificador.INGRESO) "Ingreso" else "Gasto"} anotado: $monto"
            }
            "pendiente" -> {
                val monto = cmd.optLong("monto", 0)
                val nombre = cmd.optString("nombre").trim()
                require(monto > 0 && nombre.isNotEmpty()) { "Falta el nombre o el valor" }
                base.agregarPendiente(nombre, monto, cmd.optString("cuando").trim())
                "Gasto pendiente anotado: $nombre, $monto"
            }
            "fijo" -> {
                val monto = cmd.optLong("monto", 0)
                val nombre = cmd.optString("nombre").trim()
                val q = cmd.optJSONArray("quincenas")
                    ?.let { a -> (0 until a.length()).map { a.getInt(it) }.filter { it == 15 || it == 30 } }.orEmpty().distinct()
                require(monto > 0 && nombre.isNotEmpty() && q.isNotEmpty()) { "Falta el nombre, el valor o la quincena (15 y/o 30)" }
                base.guardarFijo(nombre, monto, q)
                "Gasto fijo guardado: $nombre, $monto, con la quincena del ${q.joinToString(" y ")}"
            }
            "corregir" -> Cambios.corregir(base, cmd)
            "borrar" -> Cambios.borrar(base, cmd)
            "dividir" -> Cambios.dividir(base, cmd)
            "deshacer" -> Cambios.deshacer(base, cmd)
            "borrar_fijo" -> {
                require(base.quitarFijo(cmd.optString("nombre"))) { "No encontré ese gasto fijo" }
                "Gasto fijo quitado: ${cmd.optString("nombre")}"
            }
            "transporte" -> {
                val actual = base.transporte()
                val usa = cmd.optString("usa", actual.optString("usa", "estudiantil"))
                val o = JSONObject()
                    .put("estudiantil", cmd.optLong("estudiantil", actual.optLong("estudiantil", 0)))
                    .put("personal", cmd.optLong("personal", actual.optLong("personal", 0)))
                    .put("usa", if (usa == "personal") "personal" else "estudiantil")
                    .put("dias", cmd.optInt("dias", actual.optInt("dias", 0)).coerceIn(0, 7))
                base.guardarAjuste("transporte", o.toString())
                "Pasajes guardados: estudiantil ${o.getLong("estudiantil")}, personal ${o.getLong("personal")}, ${o.getInt("dias")} días, usa la ${o.getString("usa")}"
            }
            "rubro" -> {
                val comercio = cmd.optString("comercio").trim()
                val rubro = cmd.optString("rubro").trim()
                require(Rubros.clave(comercio).isNotEmpty() && cmd.has("rubro")) { "Falta el comercio o el rubro" }
                val quedo = base.guardarRubro(comercio, rubro)
                if (rubro.isEmpty()) "Rubro olvidado: $comercio" else "Rubro aprendido: $comercio → $quedo"
            }
            "lista" -> {
                val lista = cmd.optString("lista").trim().ifEmpty { "Mercado" }.take(30)
                val items = cmd.optJSONArray("items") ?: JSONArray()
                val productos = (0 until items.length()).mapNotNull { items.optJSONObject(it) }.mapNotNull { o ->
                    val nombre = o.optString("nombre").trim().take(60)
                    if (nombre.isEmpty()) null
                    else Triple(nombre, o.optDouble("cantidad", 1.0).takeIf { it > 0 } ?: 1.0, o.optLong("precio", 0))
                }
                require(productos.isNotEmpty()) { "La lista no trae productos" }
                base.agregarALista(lista, productos)
                "Agregado a la lista $lista: ${productos.joinToString { it.first }}"
            }
            "pendiente_pagado" -> {
                val quitado = base.quitarPendientePorNombre(cmd.optString("nombre"))
                    ?: throw IllegalArgumentException("No encontré ese pendiente")
                "Pendiente cerrado: ${quitado.getString("nombre")}"
            }
            "saldo" -> {
                val ahora = System.currentTimeMillis().toString()
                val puestos = mutableListOf<String>()
                for ((campo, clave) in Saldo.CUENTAS.map { it to "saldo_$it" } + ("debo" to "deuda")) {
                    val valor = cmd.optLong(campo, -1)
                    if (valor < 0) continue
                    base.guardarAjuste("${clave}_base", valor.toString())
                    base.guardarAjuste("${clave}_fecha", ahora)
                    puestos += campo
                }
                require(puestos.isNotEmpty()) { "No venía ningún saldo" }
                "Saldo actualizado: ${puestos.joinToString()}"
            }
            else -> throw IllegalArgumentException("Orden desconocida")
        }
    }

    /** El resumen que lee Claude. */
    internal fun estado(context: Context, registro: JSONArray): JSONObject {
        val base = BaseDatos.de(context)
        val formato = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US)
        val cuentas = base.cuentas()
        val movimientos = JSONArray()
        val lista = base.marcarCredito(base.listar(System.currentTimeMillis() - 90L * 24 * 60 * 60_000, Long.MAX_VALUE))
        for (i in 0 until lista.length()) {
            val m = lista.getJSONObject(i)
            if (!m.isNull("duplicado_de") || m.optInt("prueba") == 1) continue
            movimientos.put(
                // «id», «aviso» y «cuenta» son para que Claude entienda qué pasó y corrija el movimiento correcto.
                JSONObject().put("id", m.getLong("id")).put("fecha", formato.format(Date(m.getLong("fecha"))))
                    .put("monto", m.opt("monto")).put("tipo", m.getString("tipo"))
                    .put("comercio", m.opt("comercio")).put("nota", m.opt("nota")).put("quincena", m.opt("quincena"))
                    .put("rubro", m.opt("rubro_propio")).put("fijo", m.opt("fijo"))
                    .put("cobrar", m.opt("cobrar")).put("prestamo", m.opt("prestamo")).put("cuenta", base.cuentaDe(m))
                    .put("aviso", "${m.optString("titulo")}. ${m.optString("texto")}".take(200))
                    .put("credito", m.optBoolean("esCredito")).put("revisar", m.optInt("revisar") == 1)
            )
        }
        return JSONObject()
            .put("actualizado", formato.format(Date()))
            .put("version", context.packageManager.getPackageInfo(context.packageName, 0).versionName)
            .put("saldos", JSONObject(cuentas.saldos as Map<*, *>))
            .put("cuatroPorMil", base.cobraCuatroPorMil())
            .put("debo", cuentas.debo ?: JSONObject.NULL)
            .put("movimientos", movimientos)
            .put("pendientes", base.pendientes())
            .put("prestamos", base.prestamos())
            .put("fijos", base.fijos())
            .put("transporte", base.transporte())
            .put("rubros", base.rubros())
            .put("listas", base.listas())
            .put("plan", base.plan())
            .put("saldosDesde", base.saldosDesde())
            .put("claudeLog", registro)
    }

    /** Cambia lo de este celular por el respaldo de Drive. */
    fun restaurar(context: Context): String {
        val base = BaseDatos.de(context)
        val codigo = base.ajuste(CODIGO).orEmpty()
        require(codigo.isNotEmpty()) { "Primero conéctate" }
        val r = pedir(peticion("finanzas_restaurar", codigo))
        val n = base.restaurar(r.getJSONObject("respaldo"))
        Registro.alCambiar?.invoke()
        pronto(context)
        return "Restaurado: $n movimientos"
    }

    private fun avisar(context: Context, texto: String, id: String) {
        val gestor = context.getSystemService(NotificationManager::class.java)
        gestor.createNotificationChannel(NotificationChannel("claude", "Registros de Claude", NotificationManager.IMPORTANCE_DEFAULT))
        val abrir = PendingIntent.getActivity(
            context, 3, Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE
        )
        gestor.notify(
            id.hashCode(), Notification.Builder(context, "claude")
                .setSmallIcon(R.drawable.ic_aviso)
                .setContentTitle("🤖 Claude")
                .setContentText(texto)
                .setStyle(Notification.BigTextStyle().bigText(texto))
                .setContentIntent(abrir)
                .setAutoCancel(true)
                .build()
        )
    }
}
