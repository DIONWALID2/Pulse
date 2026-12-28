Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Win {
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
[DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h,int x,int y,int w,int height,bool r);
[DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h,IntPtr dc,uint flags);
}
"@
$env:WEBVIEW2_USER_DATA_FOLDER="$env:TEMP\PulseControls-$PID"
$dir="$pwd\target\ui-check"
New-Item -ItemType Directory -Force "$dir\app" | Out-Null
Copy-Item preview/Pulse.exe $dir -Force
Copy-Item ui/dist/* "$dir\app" -Recurse -Force
foreach($n in 1..3){
 if($n -gt 1){
 (Get-Content ui/dist/index.html -Raw -Encoding utf8).Replace('</body>','<script type="module" src="/test.js"></script></body>') | Set-Content "$dir\app\index.html" -Encoding utf8
 "document.querySelector('header .avatar').click();const box=document.querySelector('#minimizeOnClose');if($n===2 && box.checked)box.click();else if($n===3 && !box.checked){box.click();document.querySelector('#quitPulse').click()}" | Set-Content "$dir\app\test.js"
 }
 $p=Start-Process "$dir\Pulse.exe" -PassThru
 Start-Sleep 3
 $p.Refresh()
 if($n -eq 1){
 $h=$p.MainWindowHandle
 foreach($w in 1160,480){
 [void][Win]::MoveWindow($h,40,40,$w,760,$true)
 Start-Sleep -Milliseconds 700
 $b=New-Object Drawing.Bitmap $w,760
 $g=[Drawing.Graphics]::FromImage($b)
 $dc=$g.GetHdc()
 [void][Win]::PrintWindow($h,$dc,2)
 $g.ReleaseHdc($dc);$g.Dispose()
 $b.Save("$dir\view$w.png");$b.Dispose()
 }
 [void]$p.CloseMainWindow()
 Start-Sleep -Milliseconds 700
 "Minimized: $([Win]::IsIconic($h))"
 }elseif($n -eq 2){[void]$p.CloseMainWindow(); "Close exits: $($p.WaitForExit(1500))"}
 else{"Persisted and quit: $($p.HasExited)"}
 if(!$p.HasExited){Stop-Process -Id $p.Id}
}
