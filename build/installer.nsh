; WinIsland — ao desinstalar (não em atualização): desliga avisos do Claude, tira do início do Windows e devolve a barra
!macro customUnInstall
  ${ifNot} ${isUpdated}
    ExecWait '"$INSTDIR\WinIsland.exe" --cleanup'
    Delete "$APPDATA\Microsoft\Windows\Start Menu\Programs\Startup\WinIsland.lnk"
  ${endIf}
!macroend
