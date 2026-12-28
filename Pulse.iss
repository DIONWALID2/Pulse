[Setup]
AppId=Pulse.DIONWALID2
AppName=Pulse
AppVersion=0.1.8
AppPublisher=DIONWALID2
AppPublisherURL=https://github.com/DIONWALID2/Pulse
DefaultDirName={localappdata}\Programs\Pulse
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=target
#ifdef FixedRuntime
OutputBaseFilename=Pulse-Standalone
SolidCompression=yes
#else
OutputBaseFilename=Pulse-Setup
#endif
SetupIconFile=target\Pulse.ico
UninstallDisplayIcon={app}\Pulse.exe
DisableWelcomePage=yes
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
DisableFinishedPage=yes
Compression=lzma2/fast
CloseApplications=yes
RestartApplications=no
WizardStyle=modern

[Files]
Source: "{#Payload}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs
#ifdef FixedRuntime
Source: "{#FixedRuntime}\*"; DestDir: "{app}\WebViewRuntime"; Flags: ignoreversion recursesubdirs createallsubdirs
#else
Source: "target\MicrosoftEdgeWebview2Setup.exe"; Flags: dontcopy
#endif

[Icons]
Name: "{autoprograms}\Pulse"; Filename: "{app}\Pulse.exe"
Name: "{autodesktop}\Pulse"; Filename: "{app}\Pulse.exe"

[Run]
#ifdef FixedRuntime
Filename: "{sys}\icacls.exe"; Parameters: """{app}\WebViewRuntime"" /grant *S-1-15-2-2:(OI)(CI)(RX) *S-1-15-2-1:(OI)(CI)(RX)"; Flags: runhidden waituntilterminated
#endif
Filename: "{app}\Pulse.exe"; WorkingDir: "{app}"; Flags: nowait skipifsilent

#ifndef FixedRuntime
[Code]
function RuntimeInstalled: Boolean;
var
  Key, Version: String;
begin
  Key := 'Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}';
  Result := (RegQueryStringValue(HKLM32, Key, 'pv', Version) and (Version <> '') and (Version <> '0.0.0.0'))
    or (RegQueryStringValue(HKCU, Key, 'pv', Version) and (Version <> '') and (Version <> '0.0.0.0'));
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Code: Integer;
begin
  Result := '';
  if FileExists(ExpandConstant('{app}\WebViewRuntime\msedgewebview2.exe')) then Exit;
  if not RuntimeInstalled then begin
    ExtractTemporaryFile('MicrosoftEdgeWebview2Setup.exe');
    if not Exec(ExpandConstant('{tmp}\MicrosoftEdgeWebview2Setup.exe'), '/silent /install', '', SW_HIDE, ewWaitUntilTerminated, Code)
      or not RuntimeInstalled then
      Result := 'Microsoft WebView2 could not be installed. Connect to the internet and retry Pulse Setup.';
  end;
end;
#endif
