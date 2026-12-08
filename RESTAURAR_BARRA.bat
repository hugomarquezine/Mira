@echo off
chcp 65001 >nul
title Mira - Restaurar barra do Windows
cd /d "%~dp0"
rem Emergencia: fecha a Mira (se estiver aberto) e devolve a barra de tarefas do Windows.
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-Process electron -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*WinIsland*' -or $_.Path -like '*\Mira\*' } | Stop-Process -Force"
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\restore-taskbar.ps1"
timeout /t 2 >nul
