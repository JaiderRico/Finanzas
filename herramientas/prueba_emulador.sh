#!/usr/bin/env bash
# Instala el APK, da los permisos, abre la app y falla si se cierra o si los servicios no arrancan.
set -euo pipefail
P=com.jaider.finanzas
mkdir -p prueba
adb install salida/Finanzas_v*.apk
adb shell pm grant $P android.permission.POST_NOTIFICATIONS
adb shell cmd deviceidle whitelist +$P
adb shell cmd notification allow_listener $P/$P.LectorService
adb logcat -c
adb shell am start -W -n $P/.MainActivity
sleep 20
adb exec-out screencap -p > prueba/inicio.png
adb logcat -d > prueba/logcat.txt
if grep -E "FATAL EXCEPTION|E Capacitor/Console|E/Capacitor/Console" prueba/logcat.txt; then echo "La app tuvo errores"; exit 1; fi
adb shell pidof $P
adb shell dumpsys activity services $P > prueba/servicios.txt
grep -q "LectorService" prueba/servicios.txt
grep -q "VigiaService" prueba/servicios.txt
grep -q "isForeground=true" prueba/servicios.txt
echo "Arranque correcto"
