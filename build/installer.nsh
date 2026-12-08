; Mira (antes WinIsland) — ao desinstalar (não em atualização): desliga avisos do Claude, tira do início do Windows e devolve a barra
!macro customUnInstall
  ${ifNot} ${isUpdated}
    ExecWait '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --cleanup'
    Delete "$APPDATA\Microsoft\Windows\Start Menu\Programs\Startup\WinIsland.lnk"
    nsExec::Exec 'schtasks.exe /Delete /TN WinIsland /F'
  ${endIf}
!macroend
