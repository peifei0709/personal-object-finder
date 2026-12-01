# Keeps this computer awake only while this process is running; display may turn off.
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class ObjectFinderPower {
  [DllImport("kernel32.dll")]
  public static extern uint SetThreadExecutionState(uint flags);
}
'@
try {
    [void][ObjectFinderPower]::SetThreadExecutionState([uint32]2147483649)
    Write-Output 'Object Finder test session: automatic sleep prevented. Screen may turn off. Ctrl+C stops this helper.'
    while ($true) { Start-Sleep -Seconds 30 }
} finally {
    [void][ObjectFinderPower]::SetThreadExecutionState([uint32]2147483648)
}
