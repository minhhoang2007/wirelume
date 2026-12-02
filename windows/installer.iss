; Inno Setup script for WireLume-Setup.exe. windows/build.py fills dist\WireLume and runs this.

#define AppName "WireLume"
#define AppVersion "1.0"

[Setup]
AppId={{B3E1A6C2-7F4D-4C1E-9A2B-5D8E0F3C6A71}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher=Minh Hoang Tran
AppPublisherURL=https://github.com/minhhoang2007/wirelume
DefaultDirName={autopf}\{#AppName}
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
DisableReadyPage=yes
; Installs for the current user, so no administrator prompt.
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
OutputDir=..\dist
OutputBaseFilename=WireLume-Setup
SetupIconFile=wirelume.ico
UninstallDisplayIcon={app}\WireLume.exe
UninstallDisplayName={#AppName}
WizardStyle=modern
Compression=lzma2/ultra64
SolidCompression=yes
LZMAUseSeparateProcess=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
CloseApplications=yes

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Shortcuts:"

[Files]
Source: "..\dist\WireLume\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[InstallDelete]
; Replace the bundled tools as a whole when updating.
Type: filesandordirs; Name: "{app}\tools"

[Icons]
Name: "{autoprograms}\{#AppName}"; Filename: "{app}\WireLume.exe"
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\WireLume.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\WireLume.exe"; Description: "Open WireLume"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; Your Verilog files live in your WireLume folder, not here; only clean our own folder.
Type: filesandordirs; Name: "{app}"
