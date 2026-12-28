Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Win {
[DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
[DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h,int x,int y,int w,int height,bool r);
[DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h,IntPtr dc,uint flags);
}
"@
$env:WEBVIEW2_USER_DATA_FOLDER="$env:TEMP\PulseControls-$PID"
$dir="$pwd\target\ui-check-$PID"
New-Item -ItemType Directory -Force $dir | Out-Null
Copy-Item preview/Pulse.exe $dir -Force
try {
 $p=Start-Process "$dir\Pulse.exe" -PassThru
 Start-Sleep 5
 $p.Refresh()

 $h=$p.MainWindowHandle
 foreach($w in 1160,480){
 [void][Win]::MoveWindow($h,40,40,$w,760,$true)
 Start-Sleep -Milliseconds 1500
 $b=New-Object Drawing.Bitmap $w,760
 $g=[Drawing.Graphics]::FromImage($b)
 $dc=$g.GetHdc()
 [void][Win]::PrintWindow($h,$dc,2)
 $g.ReleaseHdc($dc);$g.Dispose()
 $b.Save("$dir\view$w.png");$b.Dispose()
 }
 [void]$p.CloseMainWindow()
 Start-Sleep -Milliseconds 1500
 if ($p.HasExited -or [Win]::IsWindowVisible($h)) { throw "Pulse must stay running with its window hidden" }
 $p.Refresh()
 $second=Start-Process "$dir\Pulse.exe" -PassThru
 if (!$second.WaitForExit(4000)) { Stop-Process -Id $second.Id; throw "Duplicate player stayed open" }
 Start-Sleep -Milliseconds 750
 if (![Win]::IsWindowVisible($h)) { throw "Second launch did not restore Pulse" }
 Write-Output 'PASS tray hide and single-instance restore'
} finally {
 if($p -and !$p.HasExited){Stop-Process -Id $p.Id}
}
