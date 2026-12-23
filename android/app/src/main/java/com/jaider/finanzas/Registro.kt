package com.jaider.finanzas

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import java.security.MessageDigest

/** Guarda un aviso: descarta repetidos, lo clasifica y enlaza los avisos dobles entre apps. */
object Registro {
    private const val VENTANA_REPETIDO = 60_000L
    private const val VENTANA_DOS_APPS = 3 * 60_000L
    private const val VENTANA_FACTURA = 24 * 60 * 60_000L

    @Volatile
    var alCambiar: (() -> Unit)? = null

    @Synchronized
    fun guardar(
        context: Context, paquete: String, clave: String, titulo: String, texto: String,
        fecha: Long, prueba: Boolean = false
    ): Boolean {
        val base = BaseDatos.de(context)
        val db = base.writableDatabase
        val huella = sha256("$paquete|$clave|$fecha|$titulo|$texto")

        // Android vuelve a publicar avisos ya leídos (reconexión, actualización del mismo aviso).
        db.rawQuery(
            "SELECT 1 FROM movimientos WHERE huella=? OR (paquete=? AND titulo=? AND texto=? AND ABS(fecha-?)<CAST(? AS INTEGER))",
            arrayOf(huella, paquete, titulo, texto, fecha.toString(), VENTANA_REPETIDO.toString())
        ).use { if (it.moveToFirst()) return false }

        val r = Clasificador.clasificar(paquete, titulo, texto, base.cuentasPropias())

        // Una compra con Billetera usando una tarjeta del banco genera dos avisos: se cuenta solo una vez.
        var original: Long? = null
        if (r.monto != null && (r.tipo == Clasificador.COMPRA || r.tipo == Clasificador.DEVOLUCION)) {
            val esWallet = paquete == Clasificador.PAQUETE_WALLET
            val otraApp = if (esWallet) "paquete<>?" else "paquete=?"
            db.rawQuery(
                """SELECT id, comercio FROM movimientos m WHERE $otraApp AND monto=? AND tipo=?
                   AND duplicado_de IS NULL AND prueba=? AND ABS(fecha-?)<CAST(? AS INTEGER)
                   AND NOT EXISTS(SELECT 1 FROM movimientos d WHERE d.duplicado_de=m.id)
                   ORDER BY ABS(fecha-?) LIMIT 1""",
                arrayOf(
                    Clasificador.PAQUETE_WALLET, r.monto.toString(), r.tipo, if (prueba) "1" else "0",
                    fecha.toString(), VENTANA_DOS_APPS.toString(), fecha.toString()
                )
            ).use {
                if (it.moveToFirst()) {
                    original = it.getLong(0)
                    if (it.isNull(1) && r.comercio != null) {
                        val v = ContentValues().apply { put("comercio", r.comercio) }
                        db.update("movimientos", v, "id=?", arrayOf(original.toString()))
                    }
                }
            }
        }

        // La factura se registró antes de que llegara el aviso del banco: no se cuenta dos veces.
        if (original == null && !prueba && r.monto != null && r.tipo == Clasificador.COMPRA) {
            db.rawQuery(
                """SELECT id FROM movimientos m WHERE paquete=? AND (monto=? OR (ABS(monto-?)<=CAST(? AS INTEGER) AND ABS(fecha-?)<CAST(? AS INTEGER))) AND ABS(fecha-?)<CAST(? AS INTEGER)
                   AND NOT EXISTS(SELECT 1 FROM movimientos d WHERE d.duplicado_de=m.id AND d.paquete=?) LIMIT 1""",
                arrayOf(
                    Factura.PAQUETE, r.monto.toString(), r.monto.toString(), Factura.REDONDEO.toString(),
                    fecha.toString(), Factura.CERCA.toString(), fecha.toString(), VENTANA_FACTURA.toString(), paquete
                )
            ).use { if (it.moveToFirst()) original = it.getLong(0) }
        }

        val v = ContentValues().apply {
            put("paquete", paquete); put("titulo", titulo); put("texto", texto); put("fecha", fecha)
            put("monto", r.monto); put("tipo", r.tipo); put("comercio", r.comercio)
            put("revisar", if (r.revisar && original == null) 1 else 0)
            put("motivo", if (original != null) "Mismo pago avisado por otra app" else r.motivo)
            put("prueba", if (prueba) 1 else 0); put("duplicado_de", original); put("huella", huella)
        }
        val id = db.insert("movimientos", null, v)
        if (id == -1L) return false
        base.emparejar(id)
        if (!prueba) preguntarTarjeta(context, base, "$titulo. $texto")
        alCambiar?.invoke()
        if (!prueba) Nube.pronto(context)
        return true
    }

    /** La primera vez que salen unos números que no conoce, pregunta qué son. */
    private fun preguntarTarjeta(context: Context, base: BaseDatos, aviso: String) {
        val conocidas = base.tarjetas().map { it.numero }
        val preguntadas = (base.ajuste("tarjetas_preguntadas") ?: "").split(',')
        val nueva = Saldo.digitos(aviso).firstOrNull { it !in conocidas && it !in preguntadas } ?: return
        base.guardarAjuste("tarjetas_preguntadas", (preguntadas + nueva).joinToString(","))
        val gestor = context.getSystemService(NotificationManager::class.java)
        gestor.createNotificationChannel(NotificationChannel("tarjetas", "Tarjetas nuevas", NotificationManager.IMPORTANCE_DEFAULT))
        val abrir = PendingIntent.getActivity(
            context, 2, Intent(context, MainActivity::class.java).putExtra("vista", "movimientos"),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        gestor.notify(
            nueva.toInt() + 100, Notification.Builder(context, "tarjetas")
                .setSmallIcon(R.drawable.ic_aviso)
                .setContentTitle("¿Qué es la terminada en $nueva?")
                .setContentText("Toca para decirme de qué cuenta es")
                .setContentIntent(abrir)
                .setAutoCancel(true)
                .build()
        )
    }

    private fun sha256(s: String): String =
        MessageDigest.getInstance("SHA-256").digest(s.toByteArray()).joinToString("") { "%02x".format(it) }
}
