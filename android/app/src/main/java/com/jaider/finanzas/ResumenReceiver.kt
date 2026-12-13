package com.jaider.finanzas

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import java.text.NumberFormat
import java.util.Calendar
import java.util.Locale

/** La notificación diaria con tu balance. */
class ResumenReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        try {
            mostrar(context)
            BaseDatos.de(context).guardarAjuste("resumen_ultimo", hoy())
            programar(context)
        } catch (e: Exception) {
            Log.e("Finanzas", "No se pudo mostrar el resumen", e)
        }
    }

    companion object {
        private const val CANAL = "resumen"
        private const val HORA = 20

        fun activo(context: Context) = BaseDatos.de(context).ajuste("resumen_activo") != "0"
        fun hora(context: Context) = BaseDatos.de(context).ajuste("resumen_hora")?.toIntOrNull() ?: HORA

        private fun hoy(): String = Calendar.getInstance().let { "${it.get(Calendar.YEAR)}-${it.get(Calendar.DAY_OF_YEAR)}" }

        /** Deja programado el próximo aviso (o lo cancela si está apagado). */
        fun programar(context: Context) {
            val alarmas = context.getSystemService(AlarmManager::class.java)
            val aviso = PendingIntent.getBroadcast(
                context, 0, Intent(context, ResumenReceiver::class.java),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            if (!activo(context)) return alarmas.cancel(aviso)
            val ahora = System.currentTimeMillis()
            val c = Calendar.getInstance().apply {
                set(Calendar.HOUR_OF_DAY, hora(context)); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
            }
            var cuando = c.timeInMillis
            if (cuando <= ahora) {
                // Si Android atrasó el de hoy, no se pierde.
                val pendiente = ahora - cuando < 60 * 60_000L && BaseDatos.de(context).ajuste("resumen_ultimo") != hoy()
                cuando = if (pendiente) ahora + 60_000L else c.apply { add(Calendar.DAY_OF_MONTH, 1) }.timeInMillis
            }
            alarmas.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cuando, aviso)
        }

        fun mostrar(context: Context) {
            val base = BaseDatos.de(context)
            val pesos = NumberFormat.getCurrencyInstance(Locale("es", "CO")).apply { maximumFractionDigits = 0 }
            val c = Calendar.getInstance().apply {
                set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
            }
            val inicioDia = c.timeInMillis
            c.set(Calendar.DAY_OF_MONTH, 1)
            val inicioMes = c.timeInMillis
            val cuentas = base.cuentas()
            val titulo = cuentas.tengo?.let { "Tienes ${pesos.format(it)}" } ?: "Tu resumen de hoy"
            val texto = listOfNotNull(
                "Hoy gastaste ${pesos.format(base.gastado(inicioDia, Long.MAX_VALUE))}",
                "este mes ${pesos.format(base.gastado(inicioMes, Long.MAX_VALUE))}",
                cuentas.debo?.let { "debes ${pesos.format(it)}" }
            ).joinToString(" · ")

            val gestor = context.getSystemService(NotificationManager::class.java)
            gestor.createNotificationChannel(NotificationChannel(CANAL, "Resumen diario", NotificationManager.IMPORTANCE_DEFAULT))
            val abrir = PendingIntent.getActivity(
                context, 1, Intent(context, MainActivity::class.java).putExtra("vista", "graficas"),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            // En la pantalla bloqueada no se muestran los valores.
            val publico = Notification.Builder(context, CANAL)
                .setSmallIcon(R.drawable.ic_aviso).setContentTitle("Resumen de Finanzas").build()
            gestor.notify(
                2, Notification.Builder(context, CANAL)
                    .setSmallIcon(R.drawable.ic_aviso)
                    .setContentTitle(titulo)
                    .setContentText(texto)
                    .setStyle(Notification.BigTextStyle().bigText(texto))
                    .setVisibility(Notification.VISIBILITY_PRIVATE)
                    .setPublicVersion(publico)
                    .setContentIntent(abrir)
                    .setAutoCancel(true)
                    .build()
            )
        }
    }
}
