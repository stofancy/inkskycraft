param([string]$Cmd, [string]$Cwd = "C:\", [int]$TimeoutSec = 60, [string]$Desktop = "InkskyCapture")
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices;
public class DeskRun {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  public struct STARTUPINFO { public int cb; public string lpReserved; public string lpDesktop; public string lpTitle; public int dwX, dwY, dwXSize, dwYSize, dwXCountChars, dwYCountChars, dwFillAttribute, dwFlags; public short wShowWindow, cbReserved2; public IntPtr lpReserved2, hStdInput, hStdOutput, hStdError; }
  [StructLayout(LayoutKind.Sequential)] public struct PROCESS_INFORMATION { public IntPtr hProcess, hThread; public int dwProcessId, dwThreadId; }
  [DllImport("user32.dll", SetLastError=true, CharSet=CharSet.Unicode)] public static extern IntPtr CreateDesktopW(string lpszDesktop, IntPtr lpszDevice, IntPtr pDevmode, int dwFlags, uint dwDesiredAccess, IntPtr lpsa);
  [DllImport("user32.dll", SetLastError=true)] public static extern bool CloseDesktop(IntPtr h);
  [DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)] public static extern bool CreateProcessW(string app, StringBuilder cmd, IntPtr pa, IntPtr ta, bool inherit, uint flags, IntPtr env, string cwd, ref STARTUPINFO si, out PROCESS_INFORMATION pi);
  [DllImport("kernel32.dll", SetLastError=true)] public static extern uint WaitForSingleObject(IntPtr h, uint ms);
  [DllImport("kernel32.dll", SetLastError=true)] public static extern bool TerminateProcess(IntPtr h, uint code);
  [DllImport("kernel32.dll", SetLastError=true)] public static extern bool GetExitCodeProcess(IntPtr h, out uint code);
  [DllImport("kernel32.dll", SetLastError=true)] public static extern bool CloseHandle(IntPtr h);
  public static int Run(string desktop, string cmdline, string cwd, uint timeoutMs) {
    IntPtr d = CreateDesktopW(desktop, IntPtr.Zero, IntPtr.Zero, 0, 0x10000000, IntPtr.Zero);
    if (d == IntPtr.Zero) return -1000 - Marshal.GetLastWin32Error();
    STARTUPINFO si = new STARTUPINFO(); si.cb = Marshal.SizeOf(typeof(STARTUPINFO)); si.lpDesktop = "WinSta0\\" + desktop;
    PROCESS_INFORMATION pi;
    if (!CreateProcessW(null, new StringBuilder(cmdline), IntPtr.Zero, IntPtr.Zero, false, 0, IntPtr.Zero, cwd, ref si, out pi)) { int e = Marshal.GetLastWin32Error(); CloseDesktop(d); return -2000 - e; }
    Console.WriteLine("pid=" + pi.dwProcessId);
    uint w = WaitForSingleObject(pi.hProcess, timeoutMs); uint code = 0;
    if (w != 0) { TerminateProcess(pi.hProcess, 124); code = 124; } else { GetExitCodeProcess(pi.hProcess, out code); }
    CloseHandle(pi.hThread); CloseHandle(pi.hProcess); CloseDesktop(d); return (int)code;
  }
}
"@
$code = [DeskRun]::Run($Desktop, $Cmd, $Cwd, [uint32]($TimeoutSec * 1000))
Write-Output ("exit=" + $code)
exit $code
