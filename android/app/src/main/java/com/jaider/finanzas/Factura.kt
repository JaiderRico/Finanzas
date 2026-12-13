package com.jaider.finanzas

import android.content.ContentValues
import android.content.Context
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Locale

/** Registra una factura leída por fuera (bloque de texto con JSON) sin duplicar el pago ya avisado. */
object Factura {
    private const val MARGEN = 36 * 60 * 60_000L
    const val PAQUETE = "factura"
    const val MARCA = "Factura: "

    private fun fecha(s: String): Long {
        for ((formato, valor) in listOf("yyyy-MM-dd HH:mm" to s, "yyyy-MM-dd HH:mm" to "$s 12:00")) {
            val f = SimpleDateFormat(formato, Locale.US).apply { isLenient = false }
            runCatching { f.parse(valor) }.getOrNull()?.let { return it.time }
        }
        throw IllegalArgumentException("La fecha debe ser AAAA-MM-DD")
    }

    /** Devuelve el mensaje para mostrar. */
    fun importar(context: Context, pegado: String): String {
        val ini = pegado.indexOf('{')
        val fin = pegado.lastIndexOf('}')
        require(ini >= 0 && fin > ini) { "No encontré los datos de la factura" }
        val o = runCatching { JSONObject(pegado.substring(ini, fin + 1)) }
            .getOrElse { throw IllegalArgumentException("El texto está incompleto o dañado") }
        val total = o.optLong("total", 0)
        require(total > 0) { "La factura no trae el total" }
        val cuando = fecha(o.optString("fecha").trim())
        val comercio = o.optString("comercio").trim().take(60)
        val items = o.optJSONArray("items")
        val partes = mutableListOf<String>()
        o.optString("categoria").trim().takeIf { it.isNotEmpty() }?.let { partes += it }
        for (i in 0 until (items?.length() ?: 0)) {
            val it = items!!.getJSONObject(i)
            val cantidad = it.optDouble("cantidad", 1.0)
            val veces = if (cantidad == 1.0) "" else "${cantidad.toString().removeSuffix(".0")} x "
            val valor = it.optLong("valor", 0)
            partes += veces + it.optString("nombre").trim() + if (valor > 0) " ($valor)" else ""
        }
        val nota = MARCA + partes.joinToString(" · ")

        val db = BaseDatos.de(context).writableDatabase
        // ¿Ya está el pago (aviso del banco o la misma factura)?
        db.rawQuery(
            """SELECT id, comercio, nota FROM movimientos WHERE monto=? AND ABS(fecha-?)<? AND duplicado_de IS NULL
               AND prueba=0 AND tipo IN ('compra','otro') ORDER BY (IFNULL(nota,'') LIKE 'Factura: %'), ABS(fecha-?)""",
            arrayOf(total.toString(), cuando.toString(), MARGEN.toString(), cuando.toString())
        ).use {
            if (it.moveToFirst()) {
                val anterior = if (it.isNull(2)) "" else it.getString(2)
                if (anterior.contains(MARCA)) return "Esa factura ya estaba registrada"
                val v = ContentValues().apply {
                    put("tipo", Clasificador.COMPRA); put("revisar", 0); put("corregido", 1)
                    put("nota", if (anterior.isEmpty()) nota else "$anterior · $nota")
                    if (it.isNull(1) && comercio.isNotEmpty()) put("comercio", comercio)
                }
                db.update("movimientos", v, "id=?", arrayOf(it.getLong(0).toString()))
                return "Agregué el detalle al pago que ya estaba"
            }
        }
        val v = ContentValues().apply {
            put("paquete", PAQUETE); put("titulo", comercio.ifEmpty { "Factura" }); put("texto", "Factura registrada a mano")
            put("fecha", cuando); put("monto", total); put("tipo", Clasificador.COMPRA)
            put("comercio", comercio.ifEmpty { null }); put("nota", nota); put("corregido", 1)
            put("huella", "$PAQUETE|$cuando|$total|$comercio")
        }
        return if (db.insert("movimientos", null, v) == -1L) "Esa factura ya estaba registrada" else "Factura registrada"
    }
}
