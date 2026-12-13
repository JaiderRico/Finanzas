package com.jaider.finanzas

import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import org.json.JSONArray
import org.json.JSONObject

class BaseDatos private constructor(context: Context) : SQLiteOpenHelper(context, "finanzas.db", null, 1) {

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
                huella TEXT NOT NULL UNIQUE)"""
        )
        db.execSQL("CREATE INDEX idx_mov_fecha ON movimientos(fecha)")
        db.execSQL("CREATE TABLE ajustes(clave TEXT PRIMARY KEY, valor TEXT NOT NULL)")
    }

    override fun onUpgrade(db: SQLiteDatabase, anterior: Int, nueva: Int) {}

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

    /** Vuelve a clasificar lo que no has corregido a mano (p. ej. al cambiar tus cuentas). */
    fun reclasificar() {
        val cuentas = cuentasPropias()
        val db = writableDatabase
        db.rawQuery("SELECT id, paquete, titulo, texto FROM movimientos WHERE corregido=0", null).use {
            while (it.moveToNext()) {
                val r = Clasificador.clasificar(it.getString(1), it.getString(2), it.getString(3), cuentas)
                val v = ContentValues().apply {
                    put("tipo", r.tipo); put("monto", r.monto); put("comercio", r.comercio)
                    put("revisar", if (r.revisar) 1 else 0); put("motivo", r.motivo)
                }
                db.update("movimientos", v, "id=?", arrayOf(it.getLong(0).toString()))
            }
        }
    }
}
