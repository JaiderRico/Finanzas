package com.jaider.finanzas

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Locale

/** Registra una factura leída por fuera (bloque de texto con JSON) sin duplicar el pago ya avisado. */
object Factura {
    private const val MARGEN = 36 * 60 * 60_000L
    const val PAQUETE = "factura"
    const val MARCA = "Factura: "
    // El tiquete y la tarjeta a veces difieren en unos pesos (redondeo).
    const val REDONDEO = 100L
    const val CERCA = 45 * 60_000L

    class Pago(val id: Long, val comercio: String?, val nota: String)

    /** El pago que ya está para esta factura: mismo valor, o casi el mismo y a la misma hora. */
    fun buscarPago(db: SQLiteDatabase, total: Long, cuando: Long, soloAvisos: Boolean = false): Pago? {
        val filtro = if (soloAvisos) "AND paquete<>'$PAQUETE'" else ""
        return db.rawQuery(
            """SELECT id, comercio, nota FROM movimientos WHERE ((monto=? AND ABS(fecha-?)<CAST(? AS INTEGER)) OR (ABS(monto-?)<=CAST(? AS INTEGER) AND ABS(fecha-?)<CAST(? AS INTEGER)))
               AND duplicado_de IS NULL AND prueba=0 AND tipo IN ('compra','otro') $filtro
               ORDER BY (IFNULL(nota,'') LIKE 'Factura: %'), (monto<>?), ABS(fecha-?) LIMIT 1""",
            arrayOf(
                total.toString(), cuando.toString(), MARGEN.toString(), total.toString(), REDONDEO.toString(),
                cuando.toString(), CERCA.toString(), total.toString(), cuando.toString()
            )
        ).use {
            if (!it.moveToFirst()) null
            else Pago(it.getLong(0), if (it.isNull(1)) null else it.getString(1), if (it.isNull(2)) "" else it.getString(2))
        }
    }

    fun anotarEn(db: SQLiteDatabase, pago: Pago, nota: String, comercio: String) {
        val v = ContentValues().apply {
            put("tipo", Clasificador.COMPRA); put("revisar", 0); put("corregido", 1)
            put("nota", if (pago.nota.isEmpty()) nota else "${pago.nota} · $nota")
            if (pago.comercio == null && comercio.isNotEmpty()) put("comercio", comercio)
        }
        db.update("movimientos", v, "id=?", arrayOf(pago.id.toString()))
    }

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
        buscarPago(db, total, cuando)?.let {
            if (it.nota.contains(MARCA)) return "Esa factura ya estaba registrada"
            anotarEn(db, it, nota, comercio)
            return "Agregué el detalle al pago que ya estaba"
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
