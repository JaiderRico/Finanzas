package com.jaider.finanzas

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import java.util.Calendar

/** Apagar y encender la lectura de avisos. */
object Pausa {
    private const val CLAVE = "pausa_hasta"
    const val SIN_HORA = Long.MAX_VALUE

    /** 0 si está encendida; si no, hasta cuándo está apagada. */
    fun hasta(context: Context): Long {
        val t = BaseDatos.de(context).ajuste(CLAVE)?.toLongOrNull() ?: 0L
        return if (t > System.currentTimeMillis()) t else 0L
    }

    fun activa(context: Context) = hasta(context) > 0

    fun apagar(context: Context, hastaLasSiete: Boolean) {
        val t = if (!hastaLasSiete) SIN_HORA else Calendar.getInstance().apply {
            if (get(Calendar.HOUR_OF_DAY) >= 7) add(Calendar.DAY_OF_MONTH, 1)
            set(Calendar.HOUR_OF_DAY, 7); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
        }.timeInMillis
        BaseDatos.de(context).guardarAjuste(CLAVE, t.toString())
        context.stopService(Intent(context, VigiaService::class.java))
        programar(context)
    }

    fun encender(context: Context) {
        BaseDatos.de(context).guardarAjuste(CLAVE, "0")
        programar(context)
        VigiaService.arrancar(context)
        val lector = LectorService.conectado
        if (lector != null) lector.leerActivas() else LectorService.pedirReconexion(context)
    }

    /** Alarma para encender sola a las 7 (hay que volver a ponerla tras reiniciar el celular). */
    fun programar(context: Context) {
        val alarmas = context.getSystemService(AlarmManager::class.java)
        val aviso = PendingIntent.getBroadcast(
            context, 4, Intent(context, PausaReceiver::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val t = hasta(context)
        if (t == 0L || t == SIN_HORA) alarmas.cancel(aviso)
        else alarmas.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, t, aviso)
    }
}

class PausaReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = Pausa.encender(context)
}
