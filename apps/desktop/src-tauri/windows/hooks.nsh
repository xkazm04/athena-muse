; Athena's own part of the installer (ADR NEXT-wpa). Tauri's template (tauri-bundler 2.10, nsis/installer.nsi) lays the
; files down and takes away the ones it knows. What it does not know is here:
;
; - The window, the service and the bridges other apps keep open run from this folder, and Windows does not replace a
;   program that runs. They are ended first: only processes whose program is this folder's own. The template would end
;   the window itself, through Windows' Restart Manager, which was seen to refuse an x64 window on an ARM computer.
; - An older version's files have to go before a newer one's come. The whole runtime is renamed in one step, which
;   Windows refuses while a program has a file in it open: either the old version is whole, or it is gone, never a
;   mixture.
; - The Task Scheduler entry goes with the app when it starts this copy.
; - A silent installer that cannot go on says why where it was started, ends with 2 and has changed nothing.
;
; What the person has with Athena (the folders named ai.athena.desktop) is never touched here. The registers $0 to $9
; and $R7 to $R9 are free at every place these run: the beginning and the end of a section.

!define ATHENA_RUNTIME_TRIES 20
!define ATHENA_RUNTIME_PAUSE 500

; Says why, and ends with nothing changed.
!macro AthenaRefuse words
  ${If} ${Silent}
    System::Call 'kernel32::GetStdHandle(i -11)p.r0'
    ${If} $0 P= 0
      System::Call 'kernel32::AttachConsole(i -1)'
      System::Call 'kernel32::GetStdHandle(i -11)p.r0'
    ${EndIf}
    FileWrite $0 "${words}$\r$\n"
  ${Else}
    MessageBox MB_OK|MB_ICONSTOP "${words}"
  ${EndIf}
  SetErrorLevel 2
  Quit
!macroend

!macro AthenaFunctions un
  ; The processes that run the program $R7: $R8 counts them, and when $R9 is 1 each is ended with what it started.
  Function ${un}AthenaRunning
    StrCpy $R8 0
    ; The name Windows gives the file itself: a short name, a link or another case in $INSTDIR would not be equal.
    System::Call 'kernel32::CreateFileW(w R7, i 0, i 7, p 0, i 3, i 0x02000000, p 0)p.r1'
    ${If} $1 P= -1
      Return
    ${EndIf}
    System::Call 'kernel32::GetFinalPathNameByHandleW(p r1, w .r2, i ${NSIS_MAX_STRLEN}, i 0)i.r3'
    System::Call 'kernel32::CloseHandle(p r1)'
    StrCpy $2 $2 "" 4 ; without the four characters such a name begins with
    System::Alloc 32768
    Pop $4
    System::Call 'psapi::EnumProcesses(p r4, i 32768, *i 0 r5)i.r3'
    IntOp $5 $5 / 4
    StrCpy $6 0
    ${While} $6 < $5
      IntOp $7 $6 * 4
      IntPtrOp $7 $4 + $7
      System::Call '*$7(i .r8)'
      System::Call 'kernel32::OpenProcess(i 0x1000, i 0, i r8)p.r7' ; to ask its name, nothing more
      ${If} $7 P<> 0
        System::Call 'kernel32::QueryFullProcessImageNameW(p r7, i 0, w .r9, *i ${NSIS_MAX_STRLEN})i.r3'
        System::Call 'kernel32::CloseHandle(p r7)'
        ${If} $3 <> 0
        ${AndIf} $9 == $2
          IntOp $R8 $R8 + 1
          ${If} $R9 = 1
            nsExec::Exec '"$SYSDIR\taskkill.exe" /PID $8 /T /F'
            Pop $3
          ${EndIf}
        ${EndIf}
      ${EndIf}
      IntOp $6 $6 + 1
    ${EndWhile}
    System::Free $4
  FunctionEnd

  ; Takes the runtime away whole. $R9 is 1 when it is gone (or never was), 0 when it is still there as it was.
  Function ${un}AthenaClearRuntime
    RMDir /r "$INSTDIR\runtime.old" ; what an installer that was cut short left
    ; a folder of this name that Athena did not make is not hers to take away
    ${IfNot} ${FileExists} "$INSTDIR\runtime\Lib\site-packages\athena\*.*"
      StrCpy $R9 1
      Return
    ${EndIf}
    again:
    StrCpy $0 0
    ${Do}
      StrCpy $R7 "$INSTDIR\runtime\python.exe"
      StrCpy $R9 1
      Call ${un}AthenaRunning
      ClearErrors
      Rename "$INSTDIR\runtime" "$INSTDIR\runtime.old"
      ${IfNot} ${Errors}
        RMDir /r "$INSTDIR\runtime.old"
        Return
      ${EndIf}
      Sleep ${ATHENA_RUNTIME_PAUSE}
      IntOp $0 $0 + 1
    ${LoopUntil} $0 >= ${ATHENA_RUNTIME_TRIES}
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Another program has some of Athena's files open. Close it, or the apps you connected to Athena, and try again." /SD IDCANCEL IDRETRY again
    StrCpy $R9 0
  FunctionEnd
!macroend

; Ends the window, and with it the service it holds; asks first when somebody is there to answer. It goes before the
; service, which it would start again.
!macro AthenaEndWindow un
  StrCpy $R7 "$INSTDIR\${MAINBINARYNAME}.exe"
  StrCpy $R9 0
  Call ${un}AthenaRunning
  ${If} $R8 > 0
    ${IfNot} ${Silent}
    ${AndIf} $PassiveMode <> 1
      nsis_tauri_utils::StrReplace "$(appRunningOkKill)" "{{product_name}}" "${PRODUCTNAME}"
      Pop $0
      ${If} ${Cmd} `MessageBox MB_OKCANCEL "$0" IDCANCEL`
        Quit
      ${EndIf}
    ${EndIf}
    ; a program ended by force is gone a moment later: until none is found
    StrCpy $R9 1
    StrCpy $0 0
    ${Do}
      Call ${un}AthenaRunning
      Sleep 200
      IntOp $0 $0 + 1
      ${If} $R8 = 0
        ${Break}
      ${EndIf}
    ${LoopUntil} $0 >= ${ATHENA_RUNTIME_TRIES}
  ${EndIf}
!macroend

!insertmacro AthenaFunctions ""
!insertmacro AthenaFunctions "un."

!macro NSIS_HOOK_PREINSTALL
  !if "${ARCH}" == "arm64"
    ${IfNot} ${IsNativeARM64}
      !insertmacro AthenaRefuse "This is Athena for computers with an ARM processor, and this computer has another one. Download the installer with x64 in its name."
    ${EndIf}
  !else
    ${IfNot} ${RunningX64}
      !insertmacro AthenaRefuse "Athena needs a 64-bit Windows."
    ${EndIf}
  !endif
  !insertmacro AthenaEndWindow ""
  Call AthenaClearRuntime
  ${If} $R9 = 0
    !insertmacro AthenaRefuse "Athena was not installed: another program has some of its files open. What was there is as it was."
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro AthenaEndWindow "un."
  ; Her entry in the Task Scheduler, when it starts this copy. An upgrade keeps it.
  ${If} $UpdateMode <> 1
    nsExec::Exec /TIMEOUT=60000 '"$INSTDIR\runtime\python.exe" -I -B -m athena.standing.backstop --forget "$INSTDIR\${MAINBINARYNAME}.exe" --identity "${BUNDLEID}"'
    Pop $0
  ${EndIf}
  Call un.AthenaClearRuntime
  ${If} $R9 = 0
    !insertmacro AthenaRefuse "Athena was not removed: another program has some of its files open."
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ; Where it was installed is remembered for an upgrade only.
  ${If} $UpdateMode <> 1
    DeleteRegKey SHCTX "${MANUPRODUCTKEY}"
    DeleteRegKey /ifempty SHCTX "${MANUKEY}"
  ${EndIf}
!macroend
