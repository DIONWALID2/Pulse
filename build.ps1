$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
if (Test-Path "$HOME\.cargo\bin\cargo.exe") { $env:Path = "$HOME\.cargo\bin;$env:Path" }
npm.cmd --prefix ui ci
if ($LASTEXITCODE) { throw "Could not install UI dependencies" }
npm.cmd --prefix ui run build
if ($LASTEXITCODE) { throw "UI build failed" }
cargo build --release --locked
if ($LASTEXITCODE) { throw "Rust build failed" }
New-Item -ItemType Directory -Force preview/app | Out-Null
Copy-Item ui/dist/* preview/app -Recurse -Force
node ui/brand.mjs
if ($LASTEXITCODE) { throw "Windows resource packaging failed" }
$version = "2026.12.12"
$helper = "preview/yt-dlp.exe"
if (!(Test-Path $helper)) {
    Invoke-WebRequest "https://github.com/yt-dlp/yt-dlp/releases/download/$version/yt-dlp.exe" -OutFile $helper -UseBasicParsing
}
if ((Get-FileHash $helper).Hash -ne "4ECF269CF8D492DF9A1E5C8B52658A2B531BB18CB7739045229707FA3D8C76B6") {
    throw "Unexpected yt-dlp binary. Check the release before running Pulse."
}
"yt-dlp Windows release $version. Source and license information at https://github.com/yt-dlp/yt-dlp/tree/$version" | Set-Content preview/yt-dlp-source.txt
Write-Output "Built preview/Pulse.exe"
