@echo off
chcp 65001 >nul
title WinIsland
cd /d "%~dp0"

if not exist "node_modules\electron\dist\electron.exe" (
    where npm >nul 2>nul
    if errorlevel 1 (
        echo [ERRO] Node.js nao encontrado. Instale em https://nodejs.org e rode de novo.
        pause
        exit /b 1
    )
    echo Instalando dependencias pela primeira vez ^(so acontece uma vez^)...
    call npm install
    if errorlevel 1 (
        echo [ERRO] Falha no npm install.
        pause
        exit /b 1
    )
)

rem abre a ilha sem console (se ja estiver aberta, a nova instancia sai sozinha)
start "" "node_modules\electron\dist\electron.exe" "%~dp0."
exit /b 0
