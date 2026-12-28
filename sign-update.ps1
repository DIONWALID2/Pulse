param([switch]$Initialize)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
Add-Type -AssemblyName System.Security
$folder = Join-Path $env:LOCALAPPDATA 'PulsePublisher'
$file = Join-Path $folder 'signing.dpapi'
if ($Initialize) {
    if ((Test-Path $file) -or (Test-Path src/update.pub)) { throw "Key already exists" }
    New-Item -ItemType Directory -Force $folder | Out-Null
    $key = node -e "const fs=require('fs'),k=require('crypto').generateKeyPairSync('ed25519');fs.writeFileSync('src/update.pub',k.publicKey.export({type:'spki',format:'der'}).subarray(-32));console.log(k.privateKey.export({type:'pkcs8',format:'der'}).toString('base64'))"
    if ($LASTEXITCODE) { throw 'Generation failed' }
    [IO.File]::WriteAllBytes($file,[Security.Cryptography.ProtectedData]::Protect([Convert]::FromBase64String($key),$null,'CurrentUser'))
    exit
}
$key = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($file),$null,'CurrentUser')
[Convert]::ToBase64String($key) | node sign-update.cjs
if ($LASTEXITCODE) { throw 'Signing failed' }
