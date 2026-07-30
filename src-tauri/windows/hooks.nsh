; NSIS installer hooks for mdv.
;
; Adds the install directory ($INSTDIR) to the user's PATH on install and
; removes it on uninstall, by writing a small PowerShell script to a temp
; file and running it. This avoids NSIS string-escaping pitfalls and plugin
; conflicts entirely. Idempotent and offline. A WM_SETTINGCHANGE broadcast is
; emitted by the PowerShell via [Environment]::SetEnvironmentVariable, which
; already notifies the system.

!macro MDV_RunPathScript
  ; $0 holds the script body. We write it to $TEMP\mdv_path.ps1 then execute.
  FileOpen $0 "$TEMP\mdv_path.ps1" w
  FileWrite $0 "$$dir = '${MDV_PATH_DIR}'$\r$\n"
  FileWrite $0 "$$mode = '${MDV_PATH_MODE}'$\r$\n"
  FileWrite $0 "$$p = [Environment]::GetEnvironmentVariable('Path','User')$\r$\n"
  FileWrite $0 "if ($$mode -eq 'add') {$\r$\n"
  FileWrite $0 "  if ($$p -and (($$p -split ';') -contains $$dir)) { $$msg = 'already' }$\r$\n"
  FileWrite $0 "  else { $$v = if ($$p) { $$p.TrimEnd(';') + ';' + $$dir } else { $$dir }; [Environment]::SetEnvironmentVariable('Path', $$v, 'User'); $$msg = 'added' }$\r$\n"
  FileWrite $0 "} else {$\r$\n"
  FileWrite $0 "  if (-not $$p) { $$msg = 'empty' }$\r$\n"
  FileWrite $0 "  else { $$parts = ($$p -split ';') | Where-Object { $$_.Trim() -and $$_.Trim() -ne $$dir }; $$v = $$parts -join ';'; if ($$v) { [Environment]::SetEnvironmentVariable('Path', $$v, 'User') } else { [Environment]::SetEnvironmentVariable('Path', $$null, 'User') }; $$msg = 'removed' }$\r$\n"
  FileWrite $0 "}$\r$\n"
  FileClose $0
  nsExec::ExecToLog 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$TEMP\mdv_path.ps1"'
  Delete "$TEMP\mdv_path.ps1"
!macroend

!macro NSIS_HOOK_POSTINSTALL
  !define MDV_PATH_DIR "$INSTDIR"
  !define MDV_PATH_MODE "add"
  !insertmacro MDV_RunPathScript
  !undef MDV_PATH_DIR
  !undef MDV_PATH_MODE
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  !define MDV_PATH_DIR "$INSTDIR"
  !define MDV_PATH_MODE "remove"
  !insertmacro MDV_RunPathScript
  !undef MDV_PATH_DIR
  !undef MDV_PATH_MODE
!macroend