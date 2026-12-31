; Aluma.exe – one file that opens Aluma (30.12; before, electron-builder's "portable" exe unpacked 1,664 files / 359 MB on EVERY
; start, with nothing on the screen, and a second double-click deleted the folder of the copy that was already running).
; The first start unpacks once to %LOCALAPPDATA%\AlumaApp\app-<version>, with a progress window; every later start runs it at once.
; Built by make-exe.sh. Defines: VERSION, PAYLOAD (a .7z of the app folder), OUT, ICON, PLUGINS.
Unicode true
!addplugindir "${PLUGINS}"
; "אלומה נסיונות" (-DBETA): its own folder, name and lock, next to the regular one
!ifdef BETA
  !define APPNAME "אלומה נסיונות"
  !define FOLDER "AlumaBetaApp"
!else
  !define APPNAME "אלומה"
  !define FOLDER "AlumaApp"
!endif
Name "${APPNAME}"
Caption "${APPNAME}"
OutFile "${OUT}"
Icon "${ICON}"
RequestExecutionLevel user
CRCCheck off
SetCompress off
AutoCloseWindow true
ShowInstDetails nevershow
BrandingText "${APPNAME} ${VERSION}"
!include LogicLib.nsh
!include FileFunc.nsh
!include WinMessages.nsh
!define ROOT "$LOCALAPPDATA\${FOLDER}"
!define DIR "${ROOT}\app-${VERSION}"
Page instfiles "" onShow
LoadLanguageFile "${NSISDIR}\Contrib\Language files\Hebrew.nlf"
VIProductVersion "1.0.0.0"
VIAddVersionKey /LANG=1037 "ProductName" "Aluma"
VIAddVersionKey /LANG=1037 "FileDescription" "Aluma"
VIAddVersionKey /LANG=1037 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1037 "LegalCopyright" "Aluma"

!macro RunAluma
  ${GetParameters} $R0
  SetOutPath "${DIR}"
  Exec '"${DIR}\Aluma.exe" $R0'
!macroend

Function .onInit
  ; unpacked before → open and leave, no window of ours
  ${If} ${FileExists} "${DIR}\Aluma.exe"
  ${AndIf} ${FileExists} "${DIR}\resources\app\main.cjs"
    !insertmacro RunAluma
    Quit
  ${EndIf}
  ; another double-click while the first one is still unpacking → only show that window
  System::Call 'kernel32::CreateMutex(p 0, i 0, t "${FOLDER}Unpack") p .r1 ?e'
  Pop $0
  ${If} $0 = 183
    FindWindow $1 "#32770" "${APPNAME}"
    ${If} $1 <> 0
      ShowWindow $1 ${SW_RESTORE}
      System::Call 'user32::SetForegroundWindow(p r1)'
    ${EndIf}
    Quit
  ${EndIf}
FunctionEnd

Function onShow
  FindWindow $0 "#32770" "" $HWNDPARENT
  GetDlgItem $1 $0 1006
  SendMessage $1 ${WM_SETTEXT} 0 "STR:מכינים את אלומה (רק בפעם הראשונה, כדקה)"
FunctionEnd

Section
  SetDetailsPrint none
  RMDir /r "${DIR}.new"
  CreateDirectory "${DIR}.new"
  SetOutPath "$PLUGINSDIR"
  InitPluginsDir
  File "/oname=$PLUGINSDIR\app.7z" "${PAYLOAD}"
  SetOutPath "${DIR}.new"
  Nsis7z::Extract "$PLUGINSDIR\app.7z"
  Delete "$PLUGINSDIR\app.7z"
  SetOutPath "${ROOT}"
  ${IfNot} ${FileExists} "${DIR}.new\Aluma.exe"
  ${OrIfNot} ${FileExists} "${DIR}.new\resources\app\main.cjs"
    RMDir /r "${DIR}.new"
    MessageBox MB_OK|MB_ICONEXCLAMATION|MB_RTLREADING "אלומה לא הצליחה להתכונן לפתיחה. כדאי לבדוק שיש לפחות 1GB פנוי במחשב, ולנסות שוב."
    Quit
  ${EndIf}
  ; a complete folder only gets its real name at the end; an antivirus may hold a file for a moment → a few tries
  RMDir /r "${DIR}"
  StrCpy $2 0
  retry:
    ClearErrors
    Rename "${DIR}.new" "${DIR}"
    ${If} ${Errors}
      IntOp $2 $2 + 1
      Sleep 1000
      ${If} $2 < 20
        Goto retry
      ${EndIf}
      MessageBox MB_OK|MB_ICONEXCLAMATION|MB_RTLREADING "תוכנה אחרת במחשב (אולי האנטי-וירוס) מחזיקה את הקבצים של אלומה. אפשר לנסות שוב בעוד דקה."
      Quit
    ${EndIf}
  !insertmacro RunAluma
  ; older versions: only our own app-* folders. One that is open now cannot be renamed, so it is never half deleted.
  SetOutPath "${ROOT}"
  FindFirst $3 $4 "${ROOT}\app-*"
  ${DoWhile} $4 != ""
    ${If} $4 != "app-${VERSION}"
      ClearErrors
      Rename "${ROOT}\$4" "${ROOT}\old-$4"
      ${IfNot} ${Errors}
        RMDir /r "${ROOT}\old-$4"
      ${EndIf}
    ${EndIf}
    FindNext $3 $4
  ${Loop}
  FindClose $3
SectionEnd
