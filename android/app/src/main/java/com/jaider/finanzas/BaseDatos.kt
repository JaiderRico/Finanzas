package com.jaider.finanzas

import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import org.json.JSONArray
import org.json.JSONObject

class BaseDatos private constructor(context: Context) : SQLiteOpenHelper(context, "finanzas.db", null, 5) {

    companion object {
        @Volatile
        private var instancia: BaseDatos? = null
        fun de(context: Context): BaseDatos =
            instancia ?: synchronized(this) { instancia ?: BaseDatos(context.applicationContext).also { instancia = it } }
    }

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """CREATE TABLE movimientos(
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                paquete TEXT NOT NULL,
                titulo TEXT NOT NULL,
                texto TEXT NOT NULL,
                fecha INTEGER NOT NULL,
                monto INTEGER,
                tipo TEXT NOT NULL,
                comercio TEXT,
                nota TEXT,
                revisar INTEGER NOT NULL DEFAULT 0,
                motivo TEXT,
                corregido INTEGER NOT NULL DEFAULT 0,
                prueba INTEGER NOT NULL DEFAULT 0,
                duplicado_de INTEGER,
                credito INTEGER,
                quincena TEXT,
                rubro_propio TEXT,
                fijo TEXT,
                cobrar TEXT,
                prestamo INTEGER,
                huella TEXT NOT NULL UNIQUE)"""
        )
        db.execSQL("CREATE INDEX idx_mov_fecha ON movimientos(fecha)")
        db.execSQL("CREATE TABLE ajustes(clave TEXT PRIMARY KEY, valor TEXT NOT NULL)")
    }

    override fun onUpgrade(db: SQLiteDatabase, anterior: Int, nueva: Int) {
        // credito: null = se deduce del texto; 0/1 = lo marcaste tú.
        if (anterior < 2) db.execSQL("ALTER TABLE movimientos ADD COLUMN credito INTEGER")
        // quincena: "2025-01-15" o "2025-01-30" = es el pago de esa quincena; "no" = dijiste que no; null = sin marcar.
        if (anterior < 3) db.execSQL("ALTER TABLE movimientos ADD COLUMN quincena TEXT")
        // rubro_propio: el rubro de esa sola compra; null = el del comercio.
        if (anterior < 4) db.execSQL("ALTER TABLE movimientos ADD COLUMN rubro_propio TEXT")
        // fijo: gasto fijo que pagaste con ese movimiento. cobrar: cuándo te pagan un préstamo (AAAA-MM-DD).
        // prestamo: en un cobro, el id del préstamo que te pagaron.
        if (anterior < 5) {
            db.execSQL("ALTER TABLE movimientos ADD COLUMN fijo TEXT")
            db.execSQL("ALTER TABLE movimientos ADD COLUMN cobrar TEXT")
            db.execSQL("ALTER TABLE movimientos ADD COLUMN prestamo INTEGER")
        }
    }

    fun ajuste(clave: String): String? =
        readableDatabase.rawQuery("SELECT valor FROM ajustes WHERE clave=?", arrayOf(clave)).use {
            if (it.moveToFirst()) it.getString(0) else null
        }

    fun guardarAjuste(clave: String, valor: String) {
        val v = ContentValues().apply { put("clave", clave); put("valor", valor) }
        writableDatabase.insertWithOnConflict("ajustes", null, v, SQLiteDatabase.CONFLICT_REPLACE)
    }

    fun cuentasPropias(): List<String> =
        (ajuste("cuentas_propias") ?: "").split('\n', ',').map { it.trim() }.filter { it.isNotEmpty() }

    fun tarjetas(): List<Saldo.Tarjeta> {
        val aprendidas = Saldo.leerTarjetas(ajuste("tarjetas"))
        // Lo que se escribió a mano en la 1.6 cuenta como crédito.
        val viejas = Regex("\\d{4}").findAll(ajuste("tarjetas_credito") ?: "").map { Saldo.Tarjeta(it.value, "nu", true) }
        return (aprendidas + viejas).distinctBy { it.numero }
    }

    fun tarjetasCredito(): List<String> = tarjetas().filter { it.credito }.map { it.numero }

    fun guardarTarjeta(t: Saldo.Tarjeta?, numero: String) {
        val resto = tarjetas().filter { it.numero != numero }
        guardarAjuste("tarjetas", Saldo.escribirTarjetas(resto + listOfNotNull(t)))
        guardarAjuste("tarjetas_credito", "")
    }

    /** Números que han salido en tus avisos y la app todavía no sabe qué son: número y un aviso de ejemplo. */
    fun tarjetasNuevas(): List<Pair<String, String>> {
        val conocidas = tarjetas().map { it.numero }.toSet()
        val nuevas = linkedMapOf<String, String>()
        readableDatabase.rawQuery("SELECT titulo, texto FROM movimientos WHERE prueba=0 ORDER BY fecha DESC", null).use {
            while (it.moveToNext()) {
                val aviso = "${it.getString(0)}. ${it.getString(1)}"
                for (n in Saldo.digitos(aviso)) if (n !in conocidas) nuevas.getOrPut(n) { aviso }
            }
        }
        return nuevas.toList()
    }

    /** De qué cuenta es: manda el banco que avisó; si solo avisó la Billetera, lo que dijiste de la tarjeta. */
    private fun cuentaDe(avisos: List<Pair<String, String>>, tipo: String): String {
        if (avisos.all { it.first == Clasificador.PAQUETE_WALLET }) {
            val numeros = avisos.flatMap { Saldo.digitos(it.second) }
            tarjetas().firstOrNull { it.numero in numeros }?.let { return it.cuenta }
        }
        return Saldo.cuenta(avisos, tipo)
    }

    /** El aviso y sus repetidos: paquete y texto de cada uno (la Billetera trae los dígitos de la tarjeta). */
    private fun avisos(id: Long): List<Pair<String, String>> =
        readableDatabase.rawQuery(
            "SELECT paquete, titulo, texto FROM movimientos WHERE id=? OR duplicado_de=? ORDER BY id",
            arrayOf(id.toString(), id.toString())
        ).use {
            val lista = mutableListOf<Pair<String, String>>()
            while (it.moveToNext()) lista += it.getString(0) to "${it.getString(1)}. ${it.getString(2)}"
            lista
        }

    fun textoCompleto(id: Long): String = avisos(id).joinToString(". ") { it.second }

    fun movimiento(id: Long): JSONObject? =
        readableDatabase.rawQuery("SELECT * FROM movimientos WHERE id=?", arrayOf(id.toString())).use { aJson(it) }.optJSONObject(0)

    /** Los otros avisos del mismo pago. */
    fun repetidosDe(id: Long): JSONArray =
        readableDatabase.rawQuery("SELECT * FROM movimientos WHERE duplicado_de=?", arrayOf(id.toString())).use { aJson(it) }

    fun esCredito(m: JSONObject): Boolean =
        if (m.isNull("credito")) Saldo.esCredito(textoCompleto(m.getLong("id")), tarjetasCredito()) else m.getLong("credito") == 1L

    fun cuentaDe(m: JSONObject): String = cuentaDe(avisos(m.getLong("id")), m.getString("tipo"))

    /** Paquete y texto con los que otra fila saldría de la misma cuenta que [m]: los del banco, si avisó. */
    fun avisoConTarjeta(id: Long, m: JSONObject): Pair<String, String> {
        val suyos = avisos(id)
        val banco = suyos.firstOrNull { it.first != Clasificador.PAQUETE_WALLET && it.first != Factura.PAQUETE && it.first != "manual" }
        return if (banco == null || m.getString("paquete") == banco.first) m.getString("paquete") to m.getString("texto")
        else banco.first to banco.second
    }

    /** Pone una fila completa (como salió de [movimiento]), reemplazando la que tenga ese id. */
    fun ponerFila(o: JSONObject) {
        val v = ContentValues()
        for (k in o.keys()) when {
            o.isNull(k) -> v.putNull(k)
            o.get(k) is Number -> v.put(k, o.getLong(k))
            else -> v.put(k, o.getString(k))
        }
        writableDatabase.insertWithOnConflict("movimientos", null, v, SQLiteDatabase.CONFLICT_REPLACE)
    }

    /** Quita un gasto fijo por su nombre exacto (sin importar mayúsculas). */
    fun quitarFijo(nombre: String): Boolean {
        val lista = fijos()
        val i = (0 until lista.length()).firstOrNull { lista.getJSONObject(it).getString("nombre").equals(nombre.trim(), ignoreCase = true) } ?: return false
        lista.remove(i)
        guardarAjuste("fijos", lista.toString())
        return true
    }

    /** Pone en cada movimiento si se pagó con crédito. */
    fun marcarCredito(lista: JSONArray): JSONArray {
        val tarjetas = tarjetasCredito()
        for (i in 0 until lista.length()) {
            val o = lista.getJSONObject(i)
            val marcado = if (o.isNull("credito")) Saldo.esCredito(textoCompleto(o.getLong("id")), tarjetas)
            else o.getLong("credito") == 1L
            o.put("esCredito", marcado)
        }
        return lista
    }

    /** Nu descuenta el 4x1000 de cada salida de la cuenta, sin avisar. Viene activo; se apaga en Ajustes. */
    fun cobraCuatroPorMil(): Boolean = ajuste("gmf_nu") != "0"

    /** Cuándo escribiste cada saldo y la deuda: los movimientos anteriores ya no los cambian. */
    fun saldosDesde(): JSONObject {
        val f = java.text.SimpleDateFormat("yyyy-MM-dd HH:mm", java.util.Locale.US)
        val o = JSONObject()
        for ((nombre, clave) in Saldo.CUENTAS.map { it to "saldo_${it}_fecha" } + ("debo" to "deuda_fecha"))
            ajuste(clave)?.toLongOrNull()?.let { o.put(nombre, f.format(java.util.Date(it))) }
        return o
    }

    class Cuentas(val saldos: Map<String, Long>, val debo: Long?) {
        val tengo: Long? get() = if (saldos.isEmpty()) null else saldos.values.sum()
    }

    /**
     * Lo que escribiste que tenías en cada cuenta y que debías en la tarjeta, al día con lo que ha
     * pasado desde entonces. Solo aparecen las cuentas que has escrito.
     */
    fun cuentas(): Cuentas {
        val saldos = mutableMapOf<String, Long>()
        val desde = mutableMapOf<String, Long>()
        for (c in Saldo.CUENTAS) {
            var base = ajuste("saldo_${c}_base")?.toLongOrNull()
            var fecha = ajuste("saldo_${c}_fecha")?.toLongOrNull()
            if (base == null && c == "nu") {
                // Versión 1.6: había un solo total.
                base = ajuste("saldo_base")?.toLongOrNull()
                fecha = ajuste("saldo_fecha")?.toLongOrNull()
            }
            if (base != null && fecha != null) { saldos[c] = base; desde[c] = fecha }
        }
        var debo = ajuste("deuda_base")?.toLongOrNull()
        val desdeDebo = ajuste("deuda_fecha")?.toLongOrNull() ?: Long.MAX_VALUE
        val inicio = minOf(desde.values.minOrNull() ?: Long.MAX_VALUE, desdeDebo)
        val tarjetas = tarjetasCredito()
        val cuatroPorMil = cobraCuatroPorMil()
        readableDatabase.rawQuery(
            "SELECT id, tipo, monto, credito, fecha, motivo FROM movimientos WHERE fecha>? AND monto IS NOT NULL AND duplicado_de IS NULL AND prueba=0",
            arrayOf(inicio.toString())
        ).use {
            while (it.moveToNext()) {
                val avisos = avisos(it.getLong(0))
                val texto = avisos.joinToString(". ") { a -> a.second }
                val credito = if (it.isNull(3)) Saldo.esCredito(texto, tarjetas) else it.getLong(3) == 1L
                val tipo = it.getString(1)
                val monto = it.getLong(2)
                val fecha = it.getLong(4)
                if (fecha > desdeDebo) debo = debo?.plus(Saldo.efectoDeuda(tipo, monto, credito))
                val c = cuentaDe(avisos, tipo)
                if (fecha <= (desde[c] ?: Long.MAX_VALUE)) continue
                val emparejado = tipo == Clasificador.TRANSFERENCIA_PROPIA &&
                    !it.isNull(5) && it.getString(5) == Clasificador.MOTIVO_ENTRE_BANCOS
                val efecto = if (emparejado) Saldo.efectoEntrePropias(monto, texto)
                else Saldo.efecto(tipo, monto, texto, credito)
                saldos[c] = saldos.getValue(c) + Saldo.efectoConImpuesto(c, efecto, cuatroPorMil)
            }
        }
        return Cuentas(saldos, debo?.coerceAtLeast(0))
    }

    /** Gastos que sabes que vienen y todavía no has pagado. No suman ni restan hasta pagarlos. */
    fun pendientes(): JSONArray = JSONArray(ajuste("pendientes") ?: "[]")

    fun agregarPendiente(nombre: String, monto: Long, cuando: String) {
        val o = JSONObject().put("id", System.currentTimeMillis()).put("nombre", nombre)
            .put("monto", monto).put("cuando", cuando)
        guardarAjuste("pendientes", pendientes().put(o).toString())
    }

    /** Lo quita de la lista y lo devuelve; null si ya no estaba. */
    fun quitarPendiente(id: Long): JSONObject? {
        val lista = pendientes()
        for (i in 0 until lista.length()) {
            if (lista.getJSONObject(i).getLong("id") != id) continue
            val quitado = lista.remove(i) as JSONObject
            guardarAjuste("pendientes", lista.toString())
            return quitado
        }
        return null
    }

    /** Gastos que se repiten (internet, funeraria…): nombre, valor y los días del mes en que se pagan. */
    fun fijos(): JSONArray = JSONArray(ajuste("fijos") ?: "[]")

    /** Agrega o cambia (por nombre) un gasto fijo. [quincenas]: 15 y/o 30, con cuál quincena se paga. */
    fun guardarFijo(nombre: String, monto: Long, quincenas: List<Int>) {
        val lista = fijos()
        val nuevo = JSONObject().put("nombre", nombre).put("monto", monto).put("q", JSONArray(quincenas))
        var puesto = false
        for (i in 0 until lista.length()) {
            if (lista.getJSONObject(i).getString("nombre").equals(nombre, ignoreCase = true)) { lista.put(i, nuevo); puesto = true }
        }
        if (!puesto) lista.put(nuevo)
        guardarAjuste("fijos", lista.toString())
    }

    /** Pagos repetidos que todavía no son un gasto fijo ni dijiste que no lo son. */
    fun fijosSugeridos(): List<Fijos.Sugerido> {
        val ignorados = (ajuste("fijos_ignorados") ?: "").split('\n').filter { it.isNotEmpty() }.toSet()
        val lista = fijos()
        val conocidos = (0 until lista.length()).map { lista.getJSONObject(it).getString("nombre").lowercase() }
        val pagos = mutableListOf<Fijos.Pago>()
        readableDatabase.rawQuery(
            "SELECT comercio, monto, fecha FROM movimientos WHERE tipo='compra' AND fijo IS NULL AND comercio IS NOT NULL AND monto>0 " +
                "AND duplicado_de IS NULL AND prueba=0 AND fecha>? ORDER BY fecha",
            arrayOf((System.currentTimeMillis() - 150L * 24 * 60 * 60_000).toString())
        ).use { while (it.moveToNext()) pagos += Fijos.Pago(it.getString(0), it.getLong(1), it.getLong(2)) }
        return Fijos.detectar(pagos, conocidos, ignorados)
    }

    fun ignorarFijoSugerido(clave: String) {
        guardarAjuste("fijos_ignorados", ((ajuste("fijos_ignorados") ?: "") + "\n" + clave).trim())
    }

    /** Comercio → rubro que enseñaste («rubros» en ajustes): [{comercio, rubro}]. */
    fun rubros(): JSONArray = try { JSONArray(ajuste("rubros") ?: "[]") } catch (e: Exception) { JSONArray() }

    /** Pone, cambia o (con rubro vacío) quita la regla de un comercio. Devuelve el nombre del rubro guardado. */
    fun guardarRubro(comercio: String, rubro: String): String {
        val actual = rubros()
        val lista = (0 until actual.length()).mapNotNull { i ->
            actual.optJSONObject(i)?.let { Rubros.Regla(it.optString("comercio"), it.optString("rubro")) }
        }.filter { it.comercio.isNotBlank() && it.rubro.isNotBlank() }
        val nueva = Rubros.poner(lista, comercio, rubro)
        val json = JSONArray()
        nueva.forEach { json.put(JSONObject().put("comercio", it.comercio).put("rubro", it.rubro)) }
        guardarAjuste("rubros", json.toString())
        return Rubros.nombre(rubro)
    }

    /** Listas de compra: [{id, nombre, tipo: mercado|deseos, items: [{id, n: nombre, c: cantidad, p: precio, ok}]}]. */
    fun listas(): JSONArray = try { JSONArray(ajuste("listas") ?: "[]") } catch (e: Exception) { JSONArray() }

    /** Lo que escribiste para planear: ingreso, abono a la tarjeta, colchón, próximo pago y topes por rubro. */
    fun plan(): JSONObject = try { JSONObject(ajuste("plan") ?: "{}") } catch (e: Exception) { JSONObject() }

    /** Suma productos a una lista por su nombre (la crea si no existe). Si el producto ya estaba sin marcar, lo actualiza. */
    fun agregarALista(nombre: String, productos: List<Triple<String, Double, Long>>) {
        val todas = listas()
        val buscada = Rubros.clave(nombre)
        val ahora = System.currentTimeMillis()
        val lista = (0 until todas.length()).mapNotNull { todas.optJSONObject(it) }
            .firstOrNull { Rubros.clave(it.optString("nombre")) == buscada }
            ?: JSONObject().put("id", ahora).put("nombre", nombre)
                .put("tipo", if (buscada == "deseos") "deseos" else "mercado").put("items", JSONArray()).also { todas.put(it) }
        val items = lista.optJSONArray("items") ?: JSONArray().also { lista.put("items", it) }
        productos.forEachIndexed { i, (producto, cantidad, precio) ->
            val previo = (0 until items.length()).mapNotNull { items.optJSONObject(it) }
                .firstOrNull { !it.optBoolean("ok") && Rubros.clave(it.optString("n")) == Rubros.clave(producto) }
            val item = previo ?: JSONObject().put("id", ahora + 1 + i).put("n", producto).put("ok", false).also { items.put(it) }
            item.put("c", cantidad)
            if (precio > 0) item.put("p", precio)
        }
        guardarAjuste("listas", todas.toString())
    }

    /** Cuánto cuesta ir y volver en metro, y a cuál cívica le toca ahora. */
    fun transporte(): JSONObject = JSONObject(ajuste("transporte") ?: "{}")

    /** Saca el pendiente cuyo nombre contiene [texto] (sin importar mayúsculas). Null si no hay. */
    fun quitarPendientePorNombre(texto: String): JSONObject? {
        val buscado = texto.trim().lowercase()
        if (buscado.isEmpty()) return null
        val lista = pendientes()
        for (i in 0 until lista.length()) {
            val nombre = lista.getJSONObject(i).getString("nombre").lowercase()
            if (nombre.contains(buscado) || buscado.contains(nombre)) return quitarPendiente(lista.getJSONObject(i).getLong("id"))
        }
        return null
    }

    /** Ingreso o gasto que ningún banco avisa. */
    fun anotar(tipo: String, monto: Long, nombre: String, fecha: Long, quincena: String? = null) {
        val v = ContentValues().apply {
            put("paquete", "manual"); put("titulo", nombre.ifEmpty { "Anotado a mano" }); put("texto", "Anotado a mano")
            put("fecha", fecha); put("monto", monto); put("tipo", tipo); put("comercio", nombre.ifEmpty { null })
            put("corregido", 1); put("credito", 0); put("huella", "manual|$fecha|$monto|$nombre")
            if (tipo == Clasificador.INGRESO) put("quincena", quincena)
        }
        writableDatabase.insert("movimientos", null, v)
    }

    /** Los préstamos con lo que ya te han pagado de cada uno, sin importar de cuándo sean. */
    fun prestamos(): JSONArray =
        readableDatabase.rawQuery(
            "SELECT p.*, IFNULL((SELECT SUM(c.monto) FROM movimientos c WHERE c.tipo='cobro_prestamo' AND c.prestamo=p.id " +
                "AND c.duplicado_de IS NULL),0) AS cobrado FROM movimientos p " +
                "WHERE p.tipo='prestamo' AND p.monto>0 AND p.duplicado_de IS NULL AND p.prueba=0 ORDER BY p.fecha", null
        ).use { aJson(it) }

    /** Te pagaron en efectivo lo que faltaba de un préstamo. */
    fun cobrarEnEfectivo(id: Long): Boolean {
        val lista = prestamos()
        val p = (0 until lista.length()).map { lista.getJSONObject(it) }.firstOrNull { it.getLong("id") == id } ?: return false
        val falta = p.getLong("monto") - p.getLong("cobrado")
        if (falta <= 0) return false
        val ahora = System.currentTimeMillis()
        val nombre = if (p.isNull("comercio")) "Me pagaron un préstamo" else p.getString("comercio")
        val v = ContentValues().apply {
            put("paquete", "manual"); put("titulo", nombre); put("texto", "Anotado a mano")
            put("fecha", ahora); put("monto", falta); put("tipo", Clasificador.COBRO_PRESTAMO); put("comercio", nombre)
            put("corregido", 1); put("credito", 0); put("prestamo", id); put("huella", "cobro|$ahora|$id")
        }
        writableDatabase.insert("movimientos", null, v)
        return true
    }

    /** Dice de cuál quincena es un ingreso («no» = de ninguna, null = sin marcar). */
    fun marcarQuincena(id: Long, quincena: String?) {
        val v = ContentValues().apply { put("quincena", quincena) }
        writableDatabase.update("movimientos", v, "id=?", arrayOf(id.toString()))
    }

    /** Todo lo guardado, menos el código de Drive. Null si todavía no hay nada. */
    fun respaldo(): JSONObject? {
        val movimientos = readableDatabase.rawQuery("SELECT * FROM movimientos WHERE prueba=0", null).use { aJson(it) }
        val ajustes = JSONObject()
        readableDatabase.rawQuery("SELECT clave, valor FROM ajustes WHERE clave NOT LIKE 'nube_%' AND clave<>'pausa_hasta'", null).use {
            while (it.moveToNext()) ajustes.put(it.getString(0), it.getString(1))
        }
        if (movimientos.length() == 0 && !ajustes.has("pendientes") && !ajustes.has("fijos") && !ajustes.has("transporte") && !ajustes.has("rubros") && !ajustes.has("listas") && !ajustes.has("plan") && !ajustes.keys().asSequence().any { it.startsWith("saldo") || it.startsWith("deuda") }) return null
        return JSONObject().put("formato", 1).put("movimientos", movimientos).put("ajustes", ajustes)
    }

    fun restaurar(respaldo: JSONObject): Int {
        val movimientos = respaldo.getJSONArray("movimientos")
        val ajustes = respaldo.getJSONObject("ajustes")
        val db = writableDatabase
        val columnas = db.rawQuery("SELECT * FROM movimientos LIMIT 0", null).use { it.columnNames.toSet() }
        db.beginTransaction()
        try {
            db.delete("movimientos", null, null)
            for (i in 0 until movimientos.length()) {
                val o = movimientos.getJSONObject(i)
                val v = ContentValues()
                for (k in o.keys()) {
                    if (k !in columnas || o.isNull(k)) continue
                    when (val x = o.get(k)) {
                        is Number -> v.put(k, x.toLong())
                        else -> v.put(k, x.toString())
                    }
                }
                db.insertOrThrow("movimientos", null, v)
            }
            for (k in ajustes.keys()) if (!k.startsWith("nube_")) guardarAjuste(k, ajustes.getString(k))
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
        return movimientos.length()
    }

    /** Lo gastado en compras entre dos momentos, menos lo que te devolvieron. */
    fun gastado(desde: Long, hasta: Long): Long =
        readableDatabase.rawQuery(
            "SELECT MAX(0, IFNULL(SUM(CASE tipo WHEN 'compra' THEN monto ELSE -monto END),0)) FROM movimientos WHERE tipo IN ('compra','devolucion') AND duplicado_de IS NULL AND prueba=0 AND fecha>=? AND fecha<?",
            arrayOf(desde.toString(), hasta.toString())
        ).use { it.moveToFirst(); it.getLong(0) }

    fun listar(desde: Long, hasta: Long): JSONArray =
        readableDatabase.rawQuery(
            "SELECT * FROM movimientos WHERE fecha>=? AND fecha<? ORDER BY fecha DESC, id DESC",
            arrayOf(desde.toString(), hasta.toString())
        ).use { aJson(it) }

    fun porRevisar(): JSONArray =
        readableDatabase.rawQuery(
            "SELECT * FROM movimientos WHERE revisar=1 AND duplicado_de IS NULL ORDER BY fecha DESC", null
        ).use { aJson(it) }

    private fun aJson(c: Cursor): JSONArray {
        val lista = JSONArray()
        while (c.moveToNext()) {
            val o = JSONObject()
            for (i in 0 until c.columnCount) {
                val valor: Any = when (c.getType(i)) {
                    Cursor.FIELD_TYPE_NULL -> JSONObject.NULL
                    Cursor.FIELD_TYPE_INTEGER -> c.getLong(i)
                    else -> c.getString(i)
                }
                o.put(c.getColumnName(i), valor)
            }
            lista.put(o)
        }
        return lista
    }

    /** Enlaza el aviso [id] con el de otro banco, si es la otra cara del mismo movimiento. */
    fun emparejar(id: Long) {
        val db = writableDatabase
        // Solo lo que no está corregido, repetido ni ya emparejado.
        val libres = "(corregido=0 OR tipo='transferencia_propia') AND duplicado_de IS NULL AND monto IS NOT NULL AND IFNULL(motivo,'')<>?"
        fun leer(donde: String, args: Array<String>): List<Pair<Long, Clasificador.Lado>> =
            db.rawQuery(
                "SELECT id, paquete, tipo, monto, titulo, texto, fecha, prueba FROM movimientos WHERE $libres AND $donde",
                arrayOf(Clasificador.MOTIVO_ENTRE_BANCOS) + args
            ).use {
                val filas = mutableListOf<Pair<Long, Clasificador.Lado>>()
                while (it.moveToNext()) filas += it.getLong(0) to Clasificador.Lado(
                    it.getString(1), it.getString(2), it.getLong(3), it.getString(4) + ". " + it.getString(5), it.getLong(6)
                )
                filas
            }

        val propio = leer("id=?", arrayOf(id.toString())).firstOrNull() ?: return
        val a = propio.second
        val candidatos = leer(
            "id<>? AND monto=? AND prueba=(SELECT prueba FROM movimientos WHERE id=?)",
            arrayOf(id.toString(), a.monto.toString(), id.toString())
        ).sortedBy { kotlin.math.abs(it.second.fecha - a.fecha) }

        for ((otroId, b) in candidatos) {
            when (Clasificador.pareja(a, b)) {
                Clasificador.Pareja.ENTRE_BANCOS -> {
                    val v = ContentValues().apply {
                        put("tipo", Clasificador.TRANSFERENCIA_PROPIA); putNull("comercio")
                        put("revisar", 0); put("motivo", Clasificador.MOTIVO_ENTRE_BANCOS)
                    }
                    db.update("movimientos", v, "id IN (?,?)", arrayOf(id.toString(), otroId.toString()))
                }
                Clasificador.Pareja.PAGO_REPETIDO -> {
                    // Se conserva el aviso de Nu; el del otro banco queda como repetido.
                    val (nu, banco) = if (a.paquete.startsWith("com.nu.")) id to otroId else otroId to id
                    val v = ContentValues().apply {
                        put("tipo", Clasificador.PAGO_TARJETA); put("duplicado_de", nu); putNull("comercio")
                        put("revisar", 0); put("motivo", "Mismo pago avisado por otra app")
                    }
                    db.update("movimientos", v, "id=?", arrayOf(banco.toString()))
                }
                null -> continue
            }
            return
        }
    }

    /** Tras actualizar la app, relee una vez los avisos guardados con las reglas nuevas. */
    fun reclasificarSiCambio(version: String) {
        if (ajuste("version_reglas") == version) return
        reclasificar()
        rescatarDevoluciones()
        rescatarNotificaciones()
        unirRepetidos()
        guardarAjuste("version_reglas", version)
    }

    /** Antes de la 1.20 una devolución solo podía quedar como «Otro», aunque la hubieras revisado a mano. */
    private fun rescatarDevoluciones() {
        val db = writableDatabase
        db.rawQuery(
            "SELECT id, paquete, titulo, texto FROM movimientos WHERE tipo='otro' AND corregido=1 AND duplicado_de IS NULL AND monto IS NOT NULL", null
        ).use {
            while (it.moveToNext()) {
                if (!Clasificador.esDevolucion(it.getString(1), it.getString(2) ?: "", it.getString(3) ?: "")) continue
                val v = ContentValues().apply { put("tipo", Clasificador.DEVOLUCION); put("motivo", "Devolución de una compra") }
                db.update("movimientos", v, "id=?", arrayOf(it.getLong(0).toString()))
            }
        }
    }

    /** Antes de la 1.23 la publicidad y los recordatorios solo podían quedar como «Otro», aunque los hubieras revisado a mano. */
    private fun rescatarNotificaciones() {
        val db = writableDatabase
        db.rawQuery(
            "SELECT id, paquete, titulo, texto FROM movimientos WHERE tipo='otro' AND corregido=1 AND duplicado_de IS NULL", null
        ).use {
            while (it.moveToNext()) {
                if (!Clasificador.esNotificacion(it.getString(1), it.getString(2) ?: "", it.getString(3) ?: "")) continue
                val v = ContentValues().apply { put("tipo", Clasificador.NOTIFICACION); put("revisar", 0) }
                db.update("movimientos", v, "id=?", arrayOf(it.getLong(0).toString()))
            }
        }
    }

    /** Arregla lo que quedó contado dos veces: Billetera + banco, y factura + aviso del banco. */
    private fun unirRepetidos() {
        val db = writableDatabase
        fun filas(sql: String, vararg args: String) = db.rawQuery(sql, args).use { aJson(it) }
        val wallet = filas(
            "SELECT * FROM movimientos WHERE paquete=? AND tipo='compra' AND duplicado_de IS NULL AND prueba=0",
            Clasificador.PAQUETE_WALLET
        )
        for (i in 0 until wallet.length()) {
            val w = wallet.getJSONObject(i)
            if (w.isNull("monto")) continue
            val banco = filas(
                """SELECT id FROM movimientos m WHERE paquete NOT IN (?,?) AND tipo='compra' AND monto=? AND duplicado_de IS NULL
                   AND prueba=0 AND ABS(fecha-?)<180000 AND NOT EXISTS(SELECT 1 FROM movimientos d WHERE d.duplicado_de=m.id)
                   ORDER BY ABS(fecha-?) LIMIT 1""",
                Clasificador.PAQUETE_WALLET, Factura.PAQUETE, w.getString("monto"), w.getString("fecha"), w.getString("fecha")
            )
            if (banco.length() > 0) marcarRepetido(w.getLong("id"), banco.getJSONObject(0).getLong("id"))
        }
        val facturas = filas("SELECT * FROM movimientos WHERE paquete=? AND duplicado_de IS NULL", Factura.PAQUETE)
        for (i in 0 until facturas.length()) {
            val f = facturas.getJSONObject(i)
            val banco = Factura.buscarPago(db, f.getLong("monto"), f.getLong("fecha"), soloAvisos = true) ?: continue
            Factura.anotarEn(db, banco, f.optString("nota"), f.optString("comercio"))
            marcarRepetido(f.getLong("id"), banco.id)
        }
    }

    private fun marcarRepetido(id: Long, original: Long) {
        val v = ContentValues().apply {
            put("duplicado_de", original); put("revisar", 0); put("motivo", "Mismo pago avisado por otra app")
        }
        writableDatabase.update("movimientos", v, "id=?", arrayOf(id.toString()))
    }

    /** Vuelve a clasificar lo que no has corregido a mano (p. ej. al cambiar tus cuentas). */
    fun reclasificar() {
        val cuentas = cuentasPropias()
        val db = writableDatabase
        db.rawQuery("SELECT id, paquete, titulo, texto FROM movimientos WHERE corregido=0 AND duplicado_de IS NULL", null).use {
            while (it.moveToNext()) {
                val r = Clasificador.clasificar(it.getString(1), it.getString(2), it.getString(3), cuentas)
                val v = ContentValues().apply {
                    put("tipo", r.tipo); put("monto", r.monto); put("comercio", r.comercio)
                    put("revisar", if (r.revisar) 1 else 0); put("motivo", r.motivo)
                }
                db.update("movimientos", v, "id=?", arrayOf(it.getLong(0).toString()))
            }
        }
        db.rawQuery("SELECT id FROM movimientos WHERE corregido=0 ORDER BY fecha", null).use {
            while (it.moveToNext()) emparejar(it.getLong(0))
        }
    }
}
