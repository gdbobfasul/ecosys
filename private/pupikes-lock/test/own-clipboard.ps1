# Version: 1.0253
# Пуска команда в отделна „станция“ на Windows със СОБСТВЕН буфер за копиране: тестовете не пипат буфера на човека. Последен аргумент: общо време в секунди.
param([string]$Line, [int]$Sec = 60)
$ErrorActionPreference = 'Stop'
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices;
public static class Own {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] struct SI { public int cb; public string r, desk, title; public int x, y, w, h, cw, ch, fill, flags; public short show, r2; public IntPtr r3, i, o, e; }
  [StructLayout(LayoutKind.Sequential)] struct PI { public IntPtr p, t; public int pid, tid; }
  [DllImport("user32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern IntPtr CreateWindowStationW(string n, int f, uint a, IntPtr s);
  [DllImport("user32.dll", SetLastError=true)] static extern bool SetProcessWindowStation(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetProcessWindowStation();
  [DllImport("user32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern IntPtr CreateDesktopW(string n, IntPtr d, IntPtr m, int f, uint a, IntPtr s);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern bool GetUserObjectInformationW(IntPtr h, int i, StringBuilder b, int n, out int need);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern bool CreateProcessW(string a, StringBuilder c, IntPtr p, IntPtr t, bool inh, int f, IntPtr env, string dir, ref SI s, out PI i);
  [DllImport("kernel32.dll")] static extern IntPtr GetStdHandle(int n); [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr h, uint ms); [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr h, out int c); [DllImport("kernel32.dll")] static extern bool TerminateProcess(IntPtr h, int c);
  public static int Run(string line, int sec) {
    IntPtr old = GetProcessWindowStation(), st = CreateWindowStationW(null, 0, 0x37F, IntPtr.Zero); if (st == IntPtr.Zero) throw new System.ComponentModel.Win32Exception();
    int n; StringBuilder b = new StringBuilder(256); GetUserObjectInformationW(st, 2, b, 512, out n); if (!SetProcessWindowStation(st)) throw new System.ComponentModel.Win32Exception();
    IntPtr dk = CreateDesktopW("PkTest", IntPtr.Zero, IntPtr.Zero, 0, 0x10000000, IntPtr.Zero); SetProcessWindowStation(old); if (dk == IntPtr.Zero) throw new System.ComponentModel.Win32Exception();
    SI s = new SI(); s.cb = Marshal.SizeOf(typeof(SI)); s.desk = b + "\\PkTest"; s.flags = 0x100; s.i = GetStdHandle(-10); s.o = GetStdHandle(-11); s.e = GetStdHandle(-12); PI p;
    if (!CreateProcessW(null, new StringBuilder(line), IntPtr.Zero, IntPtr.Zero, true, 0, IntPtr.Zero, null, ref s, out p)) throw new System.ComponentModel.Win32Exception();
    int c = 1; if (WaitForSingleObject(p.p, (uint)sec * 1000) != 0) { TerminateProcess(p.p, 9); return 9; } GetExitCodeProcess(p.p, out c); return c;
  }
}
"@
exit [Own]::Run($Line, $Sec)
