@echo off
chcp 65001 >nul
title WinIsland - Restaurar barra do Windows
cd /d "%~dp0"
rem Emergencia: fecha o WinIsland (se estiver aberto) e devolve a barra de tarefas do Windows.
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-Process electron -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*WinIsland*' } | Stop-Process -Force"
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\restore-taskbar.ps1"
timeout /t 2 >nul
