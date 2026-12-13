package com.jaider.finanzas

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit

/** Servicio en primer plano: mantiene viva la app para que Android no corte la lectura de avisos. */
class VigiaService : Service() {

    companion object {
        private const val CANAL = "vigia"
        @Volatile
        var activo = false

        fun arrancar(context: Context) {
            if (Pausa.activa(context)) return
            try {
                context.startForegroundService(Intent(context, VigiaService::class.java))
            } catch (e: Exception) {
                // Android 12+ puede negarlo en segundo plano si no se quitó la optimización de batería.
                Log.w("Finanzas", "No se pudo iniciar el servicio", e)
            }
        }
    }

    private var reloj: ScheduledExecutorService? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val gestor = getSystemService(NotificationManager::class.java)
        gestor.createNotificationChannel(
            NotificationChannel(CANAL, "Lectura activa", NotificationManager.IMPORTANCE_MIN).apply { setShowBadge(false) }
        )
        val abrir = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE
        )
        val aviso = Notification.Builder(this, CANAL)
            .setSmallIcon(R.drawable.ic_aviso)
            .setContentTitle("Finanzas está atenta a tus compras")
            .setContentText("Solo lee Nu, Nequi, Bancolombia y Billetera")
            .setContentIntent(abrir)
            .setOngoing(true)
            .build()
        try {
            if (Build.VERSION.SDK_INT >= 34) startForeground(1, aviso, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
            else startForeground(1, aviso)
            activo = true
            // Cada 15 minutos recoge lo que Claude haya dejado en Drive.
            if (reloj == null) reloj = Executors.newSingleThreadScheduledExecutor().apply {
                scheduleWithFixedDelay({ Nube.pronto(applicationContext, 0) }, 1, 15, TimeUnit.MINUTES)
            }
        } catch (e: Exception) {
            Log.w("Finanzas", "No se pudo pasar a primer plano", e)
            stopSelf()
            return START_NOT_STICKY
        }
        return START_STICKY
    }

    override fun onDestroy() {
        activo = false
        reloj?.shutdownNow()
        reloj = null
        super.onDestroy()
    }
}
