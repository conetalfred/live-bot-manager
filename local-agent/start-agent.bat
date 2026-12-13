@echo off
title LIVE BOT MANAGER - Local Agent (Android + Unity)
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (py -3 agent.py) else (python agent.py)
if errorlevel 1 (
 echo No se pudo iniciar el agente. Instala Python 3 desde https://www.python.org/downloads/
 pause
)
