# Finanzas

App Android de finanzas personales (Capacitor + Kotlin). Lee solo las notificaciones de Nu, Nequi, Bancolombia y Billetera de Google
y guarda todo en el celular.

- Interfaz: `www/`
- Código nativo: `android/app/src/main/java/com/jaider/finanzas/`
- Pruebas del clasificador: `android/app/src/test/` (ejemplos inventados; no subir avisos reales)
- Publicación: `.github/workflows/publicar.yml`. La versión está en `version.txt` y las notas en `notas.md`.
- applicationId: `com.jaider.finanzas`
- Drive y Claude: `Nube.kt` habla con el Apps Script de Mi Progreso (acciones `finanzas_*` en JaiderRico/APP_GYM). El código de acceso se escribe en la app; nunca va en el repo.
