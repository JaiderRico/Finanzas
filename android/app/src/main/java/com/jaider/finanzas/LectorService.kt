package com.jaider.finanzas

import android.app.Notification
import android.content.ComponentName
import android.content.Context
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Log

class LectorService : NotificationListenerService() {

    companion object {
        @Volatile
        var conectado: LectorService? = null

        fun pedirReconexion(context: Context) {
            try {
                requestRebind(ComponentName(context, LectorService::class.java))
            } catch (e: Exception) {
                Log.w("Finanzas", "No se pudo pedir la reconexión", e)
            }
        }
    }

    override fun onListenerConnected() {
        conectado = this
        VigiaService.arrancar(this)
        leerActivas()
    }

    override fun onListenerDisconnected() {
        conectado = null
        pedirReconexion(this)
    }

    /** Recupera los avisos que siguen en la barra (llegaron mientras no estábamos escuchando). */
    fun leerActivas() {
        try {
            activeNotifications?.forEach { procesar(it) }
        } catch (e: Exception) {
            Log.w("Finanzas", "No se pudieron leer los avisos activos", e)
        }
    }

    override fun onNotificationPosted(sbn: StatusBarNotification) = procesar(sbn)

    private fun procesar(sbn: StatusBarNotification) {
        // El filtro va primero: de las demás apps no se lee ni se guarda nada.
        if (!Clasificador.paquetePermitido(sbn.packageName)) return
        if (Pausa.activa(this)) return
        val n = sbn.notification
        if (n.flags and (Notification.FLAG_GROUP_SUMMARY or Notification.FLAG_ONGOING_EVENT) != 0) return
        val extras = n.extras
        fun campo(k: String) = extras.getCharSequence(k)?.toString()?.trim().orEmpty()
        val titulo = campo(Notification.EXTRA_TITLE)
        val corto = campo(Notification.EXTRA_TEXT)
        val largo = campo(Notification.EXTRA_BIG_TEXT)
        val lineas = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)?.joinToString("\n") { it.toString() }.orEmpty()
        val texto = listOf(largo, corto, lineas).firstOrNull { it.isNotEmpty() }.orEmpty()
        if (titulo.isEmpty() && texto.isEmpty()) return
        try {
            val fecha = if (n.`when` > 0) n.`when` else sbn.postTime
            Registro.guardar(this, sbn.packageName, sbn.key, titulo, texto, fecha)
        } catch (e: Exception) {
            Log.e("Finanzas", "Error guardando el aviso", e)
        }
    }
}
