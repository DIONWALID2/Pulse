$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$dir = Join-Path $PWD ("target/release-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory "$dir/licenses" | Out-Null
Copy-Item preview/Pulse.exe,preview/yt-dlp.exe,THIRD_PARTY.md $dir
foreach ($pkg in 'lucide','@fontsource-variable/dm-sans','papaparse','mqtt') {
    $name = Split-Path $pkg -Leaf
    Copy-Item "ui/node_modules/$pkg/LICENSE*" "$dir/licenses/$name.txt"
}
$packages = Get-Content Cargo.lock -Raw
foreach ($entry in [regex]::Matches($packages, 'name = "([^"]+)"\s+version = "([^"]+)"')) {
    $pkg = $entry.Groups[1].Value + "-" + $entry.Groups[2].Value
    $files = Get-ChildItem "$HOME/.cargo/registry/src/*/$pkg/LICENSE*" -File -ErrorAction SilentlyContinue
    foreach ($item in $files) {
        Copy-Item $item.FullName "$dir/licenses/$pkg-$($item.Name).txt"
    }
}
Invoke-WebRequest https://raw.githubusercontent.com/yt-dlp/yt-dlp/2026.12.12/LICENSE -UseBasicParsing -OutFile "$dir/licenses/yt-dlp.txt"
Invoke-WebRequest https://raw.githubusercontent.com/yt-dlp/yt-dlp/2026.12.12/README.md -UseBasicParsing -OutFile "$dir/licenses/yt-dlp-README.md"
$zip = 'target/Pulse-Windows-x64.zip'
$dir | Set-Content target/package-dir.txt -Encoding utf8
Get-ChildItem $dir -Recurse -File | Where-Object { $_.LastWriteTime.Year -lt 1980 } | ForEach-Object { $_.LastWriteTime = Get-Date }
Compress-Archive -Path "$dir/*" -DestinationPath $zip -Force
$hash = (Get-FileHash $zip).Hash.ToLowerInvariant()
"$hash  Pulse-Windows-x64.zip" | Set-Content "$zip.sha256" -Encoding ascii
Write-Output $hash
