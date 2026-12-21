; Loom installer hooks: the `loom` command on PATH, a desktop shortcut, clean uninstall (data is kept).

!macro NSIS_HOOK_POSTINSTALL
  nsExec::Exec 'powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "$INSTDIR\path.ps1" add "$INSTDIR"'
  CreateShortCut "$DESKTOP\Loom.lnk" "$INSTDIR\loom-app.exe" "" "$INSTDIR\loom-app.exe" 0
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  nsExec::Exec 'powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "$INSTDIR\path.ps1" remove "$INSTDIR"'
  Delete "$DESKTOP\Loom.lnk"
  ; Stop starting with Windows
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Loom"
!macroend
