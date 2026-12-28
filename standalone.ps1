param([string]$Compiler = "ISCC.exe")
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
$url = "https://msedge.sf.dl.delivery.mp.microsoft.com/filestreamingservice/files/bedba21e-005c-4139-81c2-3d01146d4940/Microsoft.WebView2.FixedVersionRuntime.159.0.4402.78.x64.cab"
$cab = "target/webview.cab"
if (!(Test-Path $cab)) { Invoke-WebRequest $url -UseBasicParsing -OutFile $cab }
if ((Get-FileHash $cab).Hash -ne "D54077F554CD2C9091184320396A4264DC21507C21C5985B487287AB9840682A") { throw "Unexpected WebView2 package" }
$destination = New-Item -Type Directory -Path ("target/runtime-" + [guid]::NewGuid())
expand.exe $cab "-F:*" $destination.FullName | Out-Null
if ($LASTEXITCODE) { throw "Extraction failed" }
$runtime = Join-Path $destination.FullName "Microsoft.WebView2.FixedVersionRuntime.159.0.4402.78.x64"
$sig = Get-AuthenticodeSignature "$runtime\msedgewebview2.exe"
if ($sig.Status -ne "Valid" -or $sig.SignerCertificate.Subject -notlike "CN=Microsoft Corporation,*") { throw "Invalid runtime signature" }
$payload = Get-Content target/package-dir.txt -First 1
& $Compiler "/DPayload=$payload" "/DFixedRuntime=$runtime" Pulse.iss
if ($LASTEXITCODE) { throw "Compilation failed" }
$hash = (Get-FileHash target/Pulse-Standalone.exe).Hash.ToLowerInvariant()
"$hash  Pulse-Standalone.exe" | Set-Content target/Pulse-Standalone.exe.sha256 -Encoding ascii
