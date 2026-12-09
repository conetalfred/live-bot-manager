# Agente Android local - LIVE BOT MANAGER

Requisitos: Windows 10/11, Python 3.10+, Android Studio y Android Emulator.

1. En Android Studio > SDK Manager instala Android Emulator y una imagen de sistema.
2. En Device Manager crea AVD diferentes. Cada espacio del panel debe usar un AVD distinto.
3. Ejecuta start-agent.bat y deja abierta la ventana.
4. Abre LIVE BOT MANAGER > Laboratorio Android y pulsa Buscar dispositivos.

El agente escucha solo en 127.0.0.1:8765. No abre puertos de red ni envía datos de los emuladores a Railway. Empieza con uno: diez instancias simultáneas pueden exigir mucha RAM, CPU y almacenamiento. Uso previsto: pruebas de aplicaciones y compatibilidad; no genera espectadores ni visitas reales de TikTok.
