; Loom Test Features: its own desktop shortcut only. It never touches PATH (the real `loom` command
; stays the real Loom's) and never registers to start with Windows.

!macro NSIS_HOOK_POSTINSTALL
  CreateShortCut "$DESKTOP\Loom Test Features.lnk" "$INSTDIR\loom-app.exe" "" "$INSTDIR\loom-app.exe" 0
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  Delete "$DESKTOP\Loom Test Features.lnk"
!macroend
