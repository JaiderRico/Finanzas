package com.jaider.finanzas

import android.content.ContentValues
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Locale

/**
 * Lo que Claude puede cambiar de un movimiento ya guardado: corregir, borrar, dividir y deshacer.
 * Cada cambio guarda cómo estaba antes («nube_deshacer», los últimos 40) para poder volver atrás.
 */
object Cambios {
    private const val HISTORIAL = "nube_deshacer"
    private const val MAXIMO = 40

    /** Las partes de una compra dividida deben sumar lo mismo que la compra. */
    fun revisarPartes(total: Long, partes: List<Long>) {
        require(partes.size >= 2) { "Para dividir hacen falta al menos dos partes" }
        require(partes.all { it > 0 }) { "Cada parte necesita su valor" }
        require(partes.sum() == total) { "Las partes suman ${partes.sum()} y la compra es de $total" }
    }

    /**
     * Al pasar un aviso a «entre mis cuentas»: si la plata sí entró o salió de esa cuenta, se marca como
     * emparejado para que el saldo siga igual y solo deje de contar como ingreso o gasto.
     */
    fun conservaSaldo(tipoAntes: String, monto: Long, texto: String, credito: Boolean): Boolean =
        Saldo.efecto(tipoAntes, monto, texto, credito) == Saldo.efectoEntrePropias(monto, texto)

    private fun buscar(base: BaseDatos, cmd: JSONObject): JSONObject {
        val id = cmd.optLong("mov", -1)
        val m = base.movimiento(id) ?: throw IllegalArgumentException("No encontré ese movimiento ($id)")
        // Seguro contra equivocarse de movimiento: Claude manda el valor que vio.
        if (cmd.has("montoVisto")) {
            val visto = if (cmd.isNull("montoVisto")) null else cmd.getLong("montoVisto")
            val real = if (m.isNull("monto")) null else m.getLong("monto")
            require(visto == real) { "El movimiento $id ya no es el que vi (tiene $real)" }
        }
        return m
    }

    private fun nombre(m: JSONObject): String {
        val quien = if (m.isNull("comercio")) m.getString("tipo").replace('_', ' ') else m.getString("comercio")
        return "$quien, ${if (m.isNull("monto")) "sin valor" else m.getLong("monto").toString()}"
    }

    private fun recordar(base: BaseDatos, orden: String, antes: JSONArray, creados: List<Long>) {
        val h = JSONArray(base.ajuste(HISTORIAL) ?: "[]")
        h.put(JSONObject().put("orden", orden).put("antes", antes).put("creados", JSONArray(creados)))
        while (h.length() > MAXIMO) h.remove(0)
        base.guardarAjuste(HISTORIAL, h.toString())
    }

    /** Cuánto se movieron los saldos y la deuda, para que se note si un cambio los tocó. */
    private fun conSaldos(base: BaseDatos, hacer: () -> String): String {
        val antes = base.cuentas()
        val texto = hacer()
        val despues = base.cuentas()
        val cambios = despues.saldos.filter { (c, v) -> antes.saldos[c] != v }.map { (c, v) -> "$c ${antes.saldos[c]} → $v" } +
            listOfNotNull(if (antes.debo != despues.debo) "debes ${antes.debo} → ${despues.debo}" else null)
        return texto + if (cambios.isEmpty()) "" else ". Saldo: ${cambios.joinToString()}"
    }

    private fun fecha(s: String): Long {
        for ((formato, valor) in listOf("yyyy-MM-dd HH:mm" to s, "yyyy-MM-dd HH:mm" to "$s 12:00")) {
            val f = SimpleDateFormat(formato, Locale.US).apply { isLenient = false }
            runCatching { f.parse(valor) }.getOrNull()?.let { return it.time }
        }
        throw IllegalArgumentException("La fecha debe ser AAAA-MM-DD HH:mm")
    }

    fun fechaDe(cmd: JSONObject): Long =
        cmd.optString("fecha").trim().let { if (it.isEmpty()) System.currentTimeMillis() else fecha(it) }

    /** Solo cambia los campos que vienen en la orden; null o "" borra el texto. */
    fun corregir(base: BaseDatos, cmd: JSONObject): String = conSaldos(base) {
        val m = buscar(base, cmd)
        val id = m.getLong("id")
        val v = ContentValues()
        fun texto(campo: String, columna: String) {
            if (cmd.has(campo)) v.put(columna, if (cmd.isNull(campo)) null else cmd.getString(campo).trim().ifEmpty { null })
        }
        texto("comercio", "comercio")
        texto("nota", "nota")
        if (cmd.has("rubro")) v.put("rubro_propio", if (cmd.isNull("rubro")) null else Rubros.nombre(cmd.getString("rubro")).ifEmpty { null })
        if (cmd.has("monto")) {
            val monto = cmd.getLong("monto")
            require(monto > 0) { "El valor debe ser mayor que cero" }
            v.put("monto", monto)
        }
        texto("fijo", "fijo")
        texto("cobrar", "cobrar")
        if (cmd.has("prestamo")) if (cmd.isNull("prestamo")) v.putNull("prestamo") else v.put("prestamo", cmd.getLong("prestamo"))
        if (cmd.has("credito")) v.put("credito", if (cmd.getBoolean("credito")) 1 else 0)
        if (cmd.has("fecha")) v.put("fecha", fecha(cmd.getString("fecha").trim()))
        if (cmd.has("quincena")) v.put("quincena", Fijos.marca(cmd.optString("quincena")))
        if (cmd.has("clase")) {
            val tipo = cmd.getString("clase")
            require(tipo in Clasificador.TIPOS) { "No conozco el tipo $tipo" }
            v.put("tipo", tipo)
            if (tipo != Clasificador.INGRESO) v.putNull("quincena")
            val antes = m.getString("tipo")
            if (tipo == Clasificador.TRANSFERENCIA_PROPIA && antes != tipo && !m.isNull("monto") &&
                conservaSaldo(antes, m.getLong("monto"), base.textoCompleto(id), base.esCredito(m))
            ) v.put("motivo", Clasificador.MOTIVO_ENTRE_BANCOS)
            else if (antes != tipo) v.put("motivo", "Lo corrigió Claude")
        }
        require(v.size() > 0) { "La orden no dice qué cambiar" }
        v.put("revisar", 0)
        v.put("corregido", 1)
        recordar(base, cmd.optString("id"), JSONArray().put(m), emptyList())
        base.writableDatabase.update("movimientos", v, "id=?", arrayOf(id.toString()))
        "Corregido: ${nombre(m)} → ${nombre(base.movimiento(id)!!)}" +
            (if (cmd.has("clase")) " (${cmd.getString("clase").replace('_', ' ')})" else "") +
            (if (cmd.has("rubro")) " en ${v.getAsString("rubro_propio") ?: "su rubro de siempre"}" else "")
    }

    /** Borra el movimiento y los avisos repetidos de ese mismo pago. */
    fun borrar(base: BaseDatos, cmd: JSONObject): String = conSaldos(base) {
        val m = buscar(base, cmd)
        val id = m.getLong("id").toString()
        val filas = JSONArray().put(m)
        val repetidos = base.repetidosDe(m.getLong("id"))
        for (i in 0 until repetidos.length()) filas.put(repetidos.getJSONObject(i))
        recordar(base, cmd.optString("id"), filas, emptyList())
        base.writableDatabase.delete("movimientos", "id=? OR duplicado_de=?", arrayOf(id, id))
        "Borrado: ${nombre(m)}"
    }

    /** Reparte una compra en varias, cada una con su rubro. La primera parte se queda con el movimiento original. */
    fun dividir(base: BaseDatos, cmd: JSONObject): String = conSaldos(base) {
        val m = buscar(base, cmd)
        val id = m.getLong("id")
        require(m.getString("tipo") == Clasificador.COMPRA && !m.isNull("monto")) { "Solo se dividen compras con valor" }
        require(m.isNull("duplicado_de")) { "Ese es el aviso repetido de otro pago" }
        val lista = cmd.optJSONArray("partes") ?: JSONArray()
        val partes = (0 until lista.length()).map { lista.getJSONObject(it) }
        revisarPartes(m.getLong("monto"), partes.map { it.optLong("monto", 0) })
        val credito = if (base.esCredito(m)) 1 else 0
        // Las partes nuevas llevan los mismos avisos, para que salgan de la misma cuenta.
        val origen = base.avisoConTarjeta(id, m)
        val db = base.writableDatabase
        val creados = mutableListOf<Long>()
        db.beginTransaction()
        try {
            partes.forEachIndexed { i, p ->
                val v = ContentValues().apply {
                    put("monto", p.getLong("monto"))
                    put("rubro_propio", Rubros.nombre(p.optString("rubro")).ifEmpty { null })
                    put("nota", p.optString("nota").trim().ifEmpty { null })
                    put("credito", credito); put("revisar", 0); put("corregido", 1)
                }
                if (i == 0) db.update("movimientos", v, "id=?", arrayOf(id.toString()))
                else {
                    v.put("paquete", origen.first); v.put("titulo", m.getString("titulo")); v.put("texto", origen.second)
                    v.put("fecha", m.getLong("fecha")); v.put("tipo", Clasificador.COMPRA)
                    v.put("comercio", if (m.isNull("comercio")) null else m.getString("comercio"))
                    v.put("motivo", "Parte de una compra dividida")
                    v.put("huella", "parte|${cmd.optString("id")}|$id|$i")
                    creados += db.insertOrThrow("movimientos", null, v)
                }
            }
            recordar(base, cmd.optString("id"), JSONArray().put(m), creados)
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
        "Dividido: ${nombre(m)} en ${partes.joinToString(" + ") { "${it.getLong("monto")} ${it.optString("rubro")}".trim() }}"
    }

    /** Deja los movimientos como estaban antes de una orden de Claude. */
    fun deshacer(base: BaseDatos, cmd: JSONObject): String = conSaldos(base) {
        val orden = cmd.optString("orden")
        val h = JSONArray(base.ajuste(HISTORIAL) ?: "[]")
        val i = (h.length() - 1 downTo 0).firstOrNull { h.getJSONObject(it).getString("orden") == orden }
            ?: throw IllegalArgumentException("No tengo guardado ese cambio")
        val o = h.getJSONObject(i)
        val antes = o.getJSONArray("antes")
        val creados = o.getJSONArray("creados")
        val db = base.writableDatabase
        db.beginTransaction()
        try {
            for (k in 0 until creados.length()) db.delete("movimientos", "id=?", arrayOf(creados.getLong(k).toString()))
            for (k in 0 until antes.length()) base.ponerFila(antes.getJSONObject(k))
            h.remove(i)
            base.guardarAjuste(HISTORIAL, h.toString())
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
        "Deshecho: ${nombre(antes.getJSONObject(0))} quedó como estaba"
    }
}
