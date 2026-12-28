[Setup]
AppId=Pulse.DIONWALID2
AppName=Pulse
AppVersion=0.1.3
AppPublisher=DIONWALID2
AppPublisherURL=https://github.com/DIONWALID2/Pulse
DefaultDirName={localappdata}\Programs\Pulse
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=target
OutputBaseFilename=Pulse-Setup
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
Source: "target\MicrosoftEdgeWebview2Setup.exe"; Flags: dontcopy

[Icons]
Name: "{autoprograms}\Pulse"; Filename: "{app}\Pulse.exe"
Name: "{autodesktop}\Pulse"; Filename: "{app}\Pulse.exe"

[Run]
Filename: "{app}\Pulse.exe"; WorkingDir: "{app}"; Flags: nowait skipifsilent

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
  if not RuntimeInstalled then begin
    ExtractTemporaryFile('MicrosoftEdgeWebview2Setup.exe');
    if not Exec(ExpandConstant('{tmp}\MicrosoftEdgeWebview2Setup.exe'), '/silent /install', '', SW_HIDE, ewWaitUntilTerminated, Code)
      or not RuntimeInstalled then
      Result := 'Microsoft WebView2 could not be installed. Connect to the internet and retry Pulse Setup.';
  end;
end;
