param([string]$Compiler = "ISCC.exe")
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
$payload = Get-Content target/package-dir.txt -First 1
$bootstrap = "target/MicrosoftEdgeWebview2Setup.exe"
Invoke-WebRequest 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -UseBasicParsing -OutFile $bootstrap
$signature = Get-AuthenticodeSignature $bootstrap
if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notlike 'CN=Microsoft Corporation,*') {
    throw 'WebView2 bootstrapper signature verification failed'
}
& $Compiler "/DPayload=$payload" Pulse.iss
if ($LASTEXITCODE) { throw 'Setup compilation failed' }
$hash = (Get-FileHash target/Pulse-Setup.exe).Hash.ToLowerInvariant()
"$hash  Pulse-Setup.exe" | Set-Content target/Pulse-Setup.exe.sha256 -Encoding ascii
& $Compiler "/DPayload=$payload" /DLite Pulse.iss
if ($LASTEXITCODE) { throw 'Lite compilation failed' }
$hash = (Get-FileHash target/Pulse-Lite.exe).Hash.ToLowerInvariant()
"$hash  Pulse-Lite.exe" | Set-Content target/Pulse-Lite.exe.sha256 -Encoding ascii
