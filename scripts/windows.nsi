; Local review installer. Only files in the isolated staging directory are inputs.
Unicode true
ManifestDPIAware true
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 16
SetDatablockOptimize on
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "WinVer.nsh"
!include "x64.nsh"
!include "FileFunc.nsh"
!define NAME "Research Routes"
!define EXE "Research Routes.exe"
!define APPKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\studio.researchroutes.desktop"
!define RUNTIME "SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
!define DEST "$LOCALAPPDATA\Programs\Research Routes"
Name "${NAME}"
OutFile "ResearchRoutes-x64.exe"
InstallDir "${DEST}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${NAME}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "FileDescription" "Research Routes Setup"
VIAddVersionKey "LegalCopyright" "Research Routes"
VIAddVersionKey "FileVersion" "${VERSION}"
!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_ABORTWARNING
!define MUI_LANGDLL_ALLLANGUAGES
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXE}"
!define MUI_FINISHPAGE_RUN_NOTCHECKED
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "SimpChinese"
!insertmacro MUI_RESERVEFILE_LANGDLL

LangString NeedsOS ${LANG_ENGLISH} "Research Routes requires Windows 10 or newer on an x64 PC."
LangString NeedsOS ${LANG_SIMPCHINESE} "此安装包适用于运行 Windows 10 及以上版本的 x64 电脑。"
LangString NeedsWV ${LANG_ENGLISH} "This app needs Microsoft Edge WebView2 Runtime. Download and install the runtime from Microsoft now? Internet access is required."
LangString NeedsWV ${LANG_SIMPCHINESE} "本机缺少 WebView2。是否允许微软安装程序联网下载并安装运行环境？选择否将退出本次安装。"
LangString WVError ${LANG_ENGLISH} "The WebView2 Runtime is unavailable. Install the Microsoft Evergreen Runtime and try again."
LangString WVError ${LANG_SIMPCHINESE} "未检测到可用的 WebView2。请安装 Microsoft Edge WebView2 Evergreen Runtime 后重试。"
LangString OtherFolder ${LANG_ENGLISH} "This folder already contains unrelated software. No files were changed."
LangString OtherFolder ${LANG_SIMPCHINESE} "目标文件夹中已有其他软件。为保护已有文件，安装已取消。"
LangString Busy ${LANG_ENGLISH} "Close Research Routes before continuing."
LangString Busy ${LANG_SIMPCHINESE} "请先退出 Research Routes 再继续。"

Function .onInit
  !insertmacro MUI_LANGDLL_DISPLAY
  SetShellVarContext current
  StrCpy $INSTDIR "${DEST}"
  ${IfNot} ${AtLeastWin10}
  ${OrIfNot} ${IsNativeAMD64}
    MessageBox MB_ICONSTOP|MB_OK "$(NeedsOS)"
    Abort
  ${EndIf}
  IfFileExists "$INSTDIR\*.*" 0 Ready
  ReadRegStr $0 HKCU "${APPKEY}" "InstallLocation"
  StrCmp $0 "$INSTDIR" CheckBusy
  MessageBox MB_ICONSTOP|MB_OK "$(OtherFolder)"
  Abort
  CheckBusy:
    IfFileExists "$INSTDIR\${EXE}" 0 Ready
    ClearErrors
    FileOpen $0 "$INSTDIR\${EXE}" a
    IfErrors 0 Free
    MessageBox MB_ICONEXCLAMATION|MB_RETRYCANCEL "$(Busy)" IDRETRY CheckBusy
    Abort
  Free:
    FileClose $0
  Ready:
FunctionEnd

Function RuntimeInstalled
  ; 32-bit NSIS automatically uses the WOW6432Node view of HKLM.
  SetRegView 32
  ReadRegStr $0 HKLM "${RUNTIME}" "pv"
  ${If} $0 == ""
  ${OrIf} $0 == "0.0.0.0"
    ReadRegStr $0 HKCU "${RUNTIME}" "pv"
  ${EndIf}
  ${If} $0 == "0.0.0.0"
    StrCpy $0 ""
  ${EndIf}
FunctionEnd

Section "Research Routes" SEC_MAIN
  StrCpy $INSTDIR "${DEST}"
  Call RuntimeInstalled
  ${If} $0 == ""
    IfSilent NoWebView
    MessageBox MB_ICONQUESTION|MB_YESNO|MB_DEFBUTTON2 "$(NeedsWV)" IDYES InstallWV
    SetErrorLevel 2
    Quit
    InstallWV:
      InitPluginsDir
      SetOutPath "$PLUGINSDIR"
      File "MicrosoftEdgeWebview2Setup.exe"
      ExecWait '"$PLUGINSDIR\MicrosoftEdgeWebview2Setup.exe" /silent /install' $1
      Call RuntimeInstalled
      StrCmp $0 "" NoWebView RuntimeOK
    NoWebView:
      IfSilent +2
      MessageBox MB_ICONSTOP|MB_OK "$(WVError)"
      SetErrorLevel 3
      Quit
  ${EndIf}
  RuntimeOK:
  SetOutPath "$INSTDIR"
  File "${EXE}"
  File "WebView2Loader.dll"
  File "Quick Start.txt"
  File "Third Party Notices.txt"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortCut "$SMPROGRAMS\Research Routes.lnk" "$INSTDIR\${EXE}"
  WriteRegStr HKCU "${APPKEY}" "DisplayName" "${NAME}"
  WriteRegStr HKCU "${APPKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${APPKEY}" "Publisher" "Research Routes"
  WriteRegStr HKCU "${APPKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${APPKEY}" "DisplayIcon" "$INSTDIR\${EXE}"
  WriteRegStr HKCU "${APPKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${APPKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${APPKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${APPKEY}" "EstimatedSize" $0
SectionEnd

Function un.onInit
  SetShellVarContext current
  !insertmacro MUI_LANGDLL_DISPLAY
  StrCmp $INSTDIR "${DEST}" 0 WrongFolder
  ReadRegStr $0 HKCU "${APPKEY}" "InstallLocation"
  StrCmp $0 "$INSTDIR" CorrectFolder
  WrongFolder:
    Abort
  CorrectFolder:
FunctionEnd

Section "Uninstall"
  retry:
    ClearErrors
    IfFileExists "$INSTDIR\${EXE}" 0 removed
    Delete "$INSTDIR\${EXE}"
    IfErrors 0 removed
    MessageBox MB_ICONEXCLAMATION|MB_RETRYCANCEL "$(Busy)" IDRETRY retry
    Abort
  removed:
    Delete "$SMPROGRAMS\Research Routes.lnk"
    Delete "$INSTDIR\WebView2Loader.dll"
    Delete "$INSTDIR\Quick Start.txt"
    Delete "$INSTDIR\Third Party Notices.txt"
    Delete "$INSTDIR\Uninstall.exe"
    RMDir "$INSTDIR"
    DeleteRegKey HKCU "${APPKEY}"
SectionEnd
