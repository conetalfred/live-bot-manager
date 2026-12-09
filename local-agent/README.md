# Agente Android local - LIVE BOT MANAGER

Requisitos: Windows 10/11, Python 3.10+, Android Studio, Android Emulator, Android SDK Command-line Tools y al menos una imagen Android instalada.

## Preparación inicial
1. Instala [Android Studio](https://developer.android.com/studio).
2. Abre Android Studio > SDK Manager > SDK Tools e instala **Android Emulator** y **Android SDK Command-line Tools (latest)**.
3. En SDK Platforms instala al menos una versión de Android con una imagen compatible con tu PC.
4. Descarga la carpeta `local-agent` del repositorio y ejecuta `start-agent.bat`. Mantén abierta esa ventana.
5. Abre LIVE BOT MANAGER > Laboratorio Android y pulsa «Buscar dispositivos».

## Crear y ejecutar espacios
En el panel selecciona la imagen Android y el perfil de dispositivo. Pulsa «Crear dispositivo» en el espacio que quieras preparar. El agente creará un AVD local llamado `LBM_Slot_N`. Cuando aparezca en la lista, pulsa «Iniciar». Puedes repetirlo para los espacios restantes. Cada espacio usa un AVD distinto.

La creación y ejecución se hacen en el PC. El agente escucha solo en `127.0.0.1:8765`; no abre puertos de red ni envía datos de los emuladores a Railway. Empieza con un solo emulador: diez instancias simultáneas pueden exigir mucha RAM, CPU y almacenamiento. Uso previsto: pruebas de aplicaciones y compatibilidad; no genera espectadores ni visitas reales de TikTok.

Si no aparecen las imágenes o perfiles, confirma que SDK Manager instaló las herramientas y la imagen del sistema, cierra y vuelve a abrir el agente.
