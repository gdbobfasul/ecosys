// PupikesDeskService — нативна Windows услуга за достъп до ЗАЩИТЕНИЯ работен плот (login/заключен екран).
// ─────────────────────────────────────────────────────────────────────────────────────────────────────
// ЗАЩО: Electron приложението се пуска чак СЛЕД вход и НЕ може да стигне secure desktop (Winlogon, сесия 0).
// За да се види и управлява login екранът ОТДАЛЕЧЕНО (както прави AnyDesk), трябва услуга като SYSTEM,
// която пуска агент в активната конзолна сесия и се закача за ТЕКУЩИЯ входен работен плот (OpenInputDesktop) —
// това е единственият път до защитения екран.
//
// ЕТАП 1 (този файл): услугата пуска агента като SYSTEM в активната сесия; агентът се закача за входния
// десктоп (вкл. Winlogon) и заснема екрана в кадри → доказва, че secure desktop се ХВАЩА. Запис във
// C:\ProgramData\PupikesDesk\frame.bmp (за проверка на самата машина).
// ЕТАП 2 (следва): кадрите + въвеждане на мишка/клавиатура през сигналния сървър → истинска връзка.
// ЕТАП 3: бутон/чекбокс в Pupikes-Desk, който инсталира/пуска услугата (с еднократно UAC повишение).
//
// Компилира се с ВГРАДЕНИЯ csc (без инсталации):
//   C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe  (виж build.cmd)
//
// Използване (изисква администратор):
//   PupikesDeskService.exe --install      // регистрира услугата (auto-start, LocalSystem)
//   PupikesDeskService.exe --uninstall    // маха услугата
//   PupikesDeskService.exe --console      // пуска в конзолен режим за тест (без да е услуга)
//   PupikesDeskService.exe --agent        // ВЪТРЕШНО: самата услуга го пуска в активната сесия
using System;
using System.Collections.Generic;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Net.WebSockets;
using System.Runtime.InteropServices;
using System.ServiceProcess;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace PupikesDesk
{
    public static class Native
    {
        // ── сесии / процеси ──
        [DllImport("kernel32.dll")] public static extern uint WTSGetActiveConsoleSessionId();

        // ── токени (за да пуснем агента като SYSTEM в активната сесия) ──
        [DllImport("advapi32.dll", SetLastError = true)]
        public static extern bool OpenProcessToken(IntPtr ProcessHandle, uint DesiredAccess, out IntPtr TokenHandle);
        [DllImport("advapi32.dll", SetLastError = true)]
        public static extern bool DuplicateTokenEx(IntPtr hExistingToken, uint dwDesiredAccess, IntPtr lpTokenAttributes,
            int ImpersonationLevel, int TokenType, out IntPtr phNewToken);
        [DllImport("advapi32.dll", SetLastError = true)]
        public static extern bool SetTokenInformation(IntPtr TokenHandle, int TokenInformationClass, ref uint TokenInformation, uint TokenInformationLength);
        [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        public static extern bool CreateProcessAsUser(IntPtr hToken, string lpApplicationName, string lpCommandLine,
            IntPtr lpProcessAttributes, IntPtr lpThreadAttributes, bool bInheritHandles, uint dwCreationFlags,
            IntPtr lpEnvironment, string lpCurrentDirectory, ref STARTUPINFO lpStartupInfo, out PROCESS_INFORMATION lpProcessInformation);
        [DllImport("kernel32.dll", SetLastError = true)] public static extern bool CloseHandle(IntPtr h);

        // ── работни плотове (вкл. secure desktop) ──
        [DllImport("user32.dll", SetLastError = true)]
        public static extern IntPtr OpenInputDesktop(uint dwFlags, bool fInherit, uint dwDesiredAccess);
        [DllImport("user32.dll", SetLastError = true)] public static extern bool SetThreadDesktop(IntPtr hDesktop);
        [DllImport("user32.dll", SetLastError = true)] public static extern bool CloseDesktop(IntPtr hDesktop);
        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool GetUserObjectInformation(IntPtr hObj, int nIndex, byte[] pvInfo, uint nLength, out uint lpnLengthNeeded);

        // ── заснемане (GDI) ──
        [DllImport("user32.dll")] public static extern IntPtr GetDC(IntPtr hWnd);
        [DllImport("user32.dll")] public static extern int ReleaseDC(IntPtr hWnd, IntPtr hDC);
        [DllImport("user32.dll")] public static extern int GetSystemMetrics(int nIndex);
        [DllImport("gdi32.dll")] public static extern IntPtr CreateCompatibleDC(IntPtr hdc);
        [DllImport("gdi32.dll")] public static extern IntPtr CreateCompatibleBitmap(IntPtr hdc, int w, int h);
        [DllImport("gdi32.dll")] public static extern IntPtr SelectObject(IntPtr hdc, IntPtr h);
        [DllImport("gdi32.dll")] public static extern bool BitBlt(IntPtr hdcDest, int x, int y, int w, int h, IntPtr hdcSrc, int sx, int sy, uint rop);
        [DllImport("gdi32.dll")] public static extern int GetDIBits(IntPtr hdc, IntPtr hbmp, uint start, uint lines, byte[] bits, ref BITMAPINFO bmi, uint usage);
        [DllImport("gdi32.dll")] public static extern bool DeleteObject(IntPtr h);
        [DllImport("gdi32.dll")] public static extern bool DeleteDC(IntPtr hdc);

        // ── кой прозорец е с администраторски права (виж Agent.ElevatedNow) ──
        [StructLayout(LayoutKind.Sequential)] public struct POINT { public int x, y; }
        [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
        [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
        [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
        [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
        [DllImport("kernel32.dll", SetLastError = true)] public static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
        [DllImport("advapi32.dll", SetLastError = true)] public static extern bool GetTokenInformation(IntPtr token, int cls, IntPtr info, int len, out int need);
        [DllImport("advapi32.dll")] public static extern IntPtr GetSidSubAuthorityCount(IntPtr sid);
        [DllImport("advapi32.dll")] public static extern IntPtr GetSidSubAuthority(IntPtr sid, uint n);

        // ── въвеждане (мишка/клавиатура) на закачения десктоп ──
        [DllImport("user32.dll", SetLastError = true)] public static extern uint SendInput(uint n, INPUT[] inputs, int cb);
        [DllImport("user32.dll")] public static extern short VkKeyScan(char ch);

        [StructLayout(LayoutKind.Sequential)]
        public struct INPUT { public int type; public INPUTUNION u; }
        [StructLayout(LayoutKind.Explicit)]
        public struct INPUTUNION { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
        [StructLayout(LayoutKind.Sequential)]
        public struct MOUSEINPUT { public int dx, dy; public uint mouseData, dwFlags, time; public IntPtr dwExtraInfo; }
        [StructLayout(LayoutKind.Sequential)]
        public struct KEYBDINPUT { public ushort wVk, wScan; public uint dwFlags, time; public IntPtr dwExtraInfo; }

        public const int INPUT_MOUSE = 0, INPUT_KEYBOARD = 1;
        public const uint MOUSEEVENTF_MOVE = 0x0001, MOUSEEVENTF_ABSOLUTE = 0x8000, MOUSEEVENTF_VIRTUALDESK = 0x4000,
            MOUSEEVENTF_LEFTDOWN = 0x0002, MOUSEEVENTF_LEFTUP = 0x0004, MOUSEEVENTF_RIGHTDOWN = 0x0008, MOUSEEVENTF_RIGHTUP = 0x0010, MOUSEEVENTF_WHEEL = 0x0800;
        public const uint KEYEVENTF_KEYUP = 0x0002, KEYEVENTF_EXTENDEDKEY = 0x0001, KEYEVENTF_UNICODE = 0x0004;

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        public struct STARTUPINFO { public int cb; public string r1; public string lpDesktop; public string r2;
            public int x, y, xs, ys, xcc, ycc, fa, fb; public int flags; public short sw, r3; public IntPtr r4, hi, ho, he; }
        [StructLayout(LayoutKind.Sequential)]
        public struct PROCESS_INFORMATION { public IntPtr hProcess, hThread; public int pid, tid; }
        [StructLayout(LayoutKind.Sequential)]
        public struct BITMAPINFOHEADER { public uint biSize; public int biWidth, biHeight; public short biPlanes, biBitCount;
            public uint biCompression, biSizeImage; public int biXPels, biYPels; public uint biClrUsed, biClrImportant; }
        [StructLayout(LayoutKind.Sequential)]
        public struct BITMAPINFO { public BITMAPINFOHEADER h; public uint colors; }

        public const uint SRCCOPY = 0x00CC0020;
        public const uint CAPTUREBLT = 0x40000000;   // хваща и слоести/DWM-композирани прозорци (login екран)
        public const int SM_XVIRTUAL = 76, SM_YVIRTUAL = 77, SM_CXVIRTUAL = 78, SM_CYVIRTUAL = 79;
        public const uint MAXIMUM_ALLOWED = 0x02000000, GENERIC_ALL = 0x10000000;
        public const uint TOKEN_DUP = 0x0002, TOKEN_QUERY = 0x0008, TOKEN_ASSIGN_PRIMARY = 0x0001,
            TOKEN_ADJUST_DEFAULT = 0x0080, TOKEN_ADJUST_SESSIONID = 0x0100, TOKEN_ALL = 0xF01FF;
    }

    // ── УСЛУГАТА (върви в сесия 0 като LocalSystem) ──
    public class DeskService : ServiceBase
    {
        private Thread _worker; private volatile bool _run;
        public DeskService() { ServiceName = "PupikesDeskSecure"; }
        protected override void OnStart(string[] args) { _run = true; _worker = new Thread(Loop) { IsBackground = true }; _worker.Start(); }
        protected override void OnStop() { _run = false; }

        // Следи активната сесия + входния десктоп; пуска агента като SYSTEM там и го пресъздава при смяна.
        private void Loop()
        {
            int lastSession = -1; Process agent = null;
            while (_run)
            {
                try
                {
                    int sess = (int)Native.WTSGetActiveConsoleSessionId();
                    bool agentDead = agent == null || agent.HasExited;
                    if (sess >= 0 && (sess != lastSession || agentDead))
                    {
                        if (agent != null && !agent.HasExited) { try { agent.Kill(); } catch { } }
                        agent = LaunchAgentInSession(sess);
                        lastSession = sess;
                        Log("Агент пуснат в сесия " + sess + (agent != null ? (" (pid " + SafePid(agent) + ")") : " — НЕУСПЕХ"));
                    }
                }
                catch (Exception ex) { Log("Loop грешка: " + ex.Message); }
                Thread.Sleep(2000);
            }
            if (agent != null && !agent.HasExited) { try { agent.Kill(); } catch { } }
        }

        private static int SafePid(Process p) { try { return p.Id; } catch { return -1; } }

        // Пуска THIS .exe с --agent като SYSTEM в дадената сесия, ползвайки токена на winlogon.exe от нея.
        private Process LaunchAgentInSession(int session)
        {
            IntPtr hWinlogon = IntPtr.Zero, hTok = IntPtr.Zero, hDup = IntPtr.Zero;
            try
            {
                Process wl = null;
                foreach (var p in Process.GetProcessesByName("winlogon"))
                { try { if (p.SessionId == session) { wl = p; break; } } catch { } }
                if (wl == null) { Log("Няма winlogon.exe в сесия " + session); return null; }

                if (!Native.OpenProcessToken(wl.Handle, Native.TOKEN_DUP | Native.TOKEN_QUERY, out hTok))
                { Log("OpenProcessToken неуспех: " + Marshal.GetLastWin32Error()); return null; }

                // 2 = SecurityImpersonation, 1 = TokenPrimary
                if (!Native.DuplicateTokenEx(hTok, Native.TOKEN_ALL, IntPtr.Zero, 2, 1, out hDup))
                { Log("DuplicateTokenEx неуспех: " + Marshal.GetLastWin32Error()); return null; }

                uint s = (uint)session;
                Native.SetTokenInformation(hDup, 12 /*TokenSessionId*/, ref s, sizeof(uint)); // към активната сесия

                var si = new Native.STARTUPINFO();
                si.cb = Marshal.SizeOf(si);
                si.lpDesktop = "winsta0\\default"; // стартов десктоп; агентът после се закача за ВХОДНИЯ (вкл. Winlogon)
                Native.PROCESS_INFORMATION pi;
                string exe = Process.GetCurrentProcess().MainModule.FileName;
                const uint CREATE_NO_WINDOW = 0x08000000, CREATE_UNICODE_ENV = 0x00000400;
                bool ok = Native.CreateProcessAsUser(hDup, exe, "\"" + exe + "\" --agent", IntPtr.Zero, IntPtr.Zero,
                    false, CREATE_NO_WINDOW | CREATE_UNICODE_ENV, IntPtr.Zero, null, ref si, out pi);
                if (!ok) { Log("CreateProcessAsUser неуспех: " + Marshal.GetLastWin32Error()); return null; }
                Native.CloseHandle(pi.hThread);
                try { return Process.GetProcessById(pi.pid); } catch { return null; }
            }
            catch (Exception ex) { Log("LaunchAgent грешка: " + ex.Message); return null; }
            finally { if (hTok != IntPtr.Zero) Native.CloseHandle(hTok); if (hDup != IntPtr.Zero) Native.CloseHandle(hDup); }
        }

        public static void Log(string m)
        {
            try
            {
                string dir = Path.Combine(Environment.GetEnvironmentVariable("ProgramData") ?? "C:\\ProgramData", "PupikesDesk");
                Directory.CreateDirectory(dir);
                File.AppendAllText(Path.Combine(dir, "service.log"), DateTime.Now.ToString("HH:mm:ss") + "  " + m + Environment.NewLine);
            }
            catch { }
        }
    }

    // Общ конфиг (приложението го записва в C:\ProgramData\PupikesDesk\config.json).
    public class Cfg { public string id = "", viewPassword = "", fullPassword = "", signal = "", guard = ""; }

    // ── АГЕНТЪТ (върви в активната сесия като SYSTEM; закача се за ВХОДНИЯ десктоп, вкл. secure) ──
    // ЕТАП 2: свързва се към сигналния сървър под номера на машината, стрийм на JPEG кадри към контролера
    // и приема мишка/клавиатура → SendInput на закачения десктоп (вкл. login/заключен екран).
    public static class Agent
    {
        static Cfg cfg; static DateTime cfgAt = DateTime.MinValue;
        static ClientWebSocket ws;
        static readonly object sendLock = new object();
        static volatile string controllerId = null;            // кой Pupikes-Desk гледа сега (идва при secure-attach)
        static readonly ConcurrentQueue<Dictionary<string, object>> inQ = new ConcurrentQueue<Dictionary<string, object>>();
        static readonly JavaScriptSerializer JS = new JavaScriptSerializer();
        static int vx, vy, vw, vh;                              // правоъгълник на виртуалния екран (за мащаба на входа)
        static DateTime lastConnTry = DateTime.MinValue;
        static Thread rxThread;
        // Отделна РАБОТНА нишка за заснемане/вход, закачена ЧИСТО за входния десктоп. Защо: ако закачим
        // десктопа на основната нишка СЛЕД като тя вече е създала D3D/GDI обекти, SetThreadDesktop връща 170
        // (ERROR_BUSY) и оставаме на „Default" → DuplicateOutput дава 0x80070005 (E_ACCESSDENIED) за secure
        // екрана = ЧЕРНО, а и входът отива на грешния десктоп. Нова нишка на всяка смяна решава и двете.
        static volatile bool workerStop = false;
        static Thread worker = null;
        static string workerDesk = "";
        static DateTime plainSince = DateTime.MinValue;         // откога входният десктоп е обикновеният
        static volatile bool elevated = false;                  // отпред (или под мишката) има прозорец с администраторски права
        static DateTime elevatedAt = DateTime.MinValue;

        public static void Run()
        {
            DeskService.Log("Агент старт (сесия " + Process.GetCurrentProcess().SessionId + ")");
            JS.MaxJsonLength = 64 * 1024 * 1024;
            try { Native.SetProcessDPIAware(); } catch { }      // истински пиксели; иначе при мащаб 125%/150% кликът пада встрани
            // .NET Framework по подразбиране НЕ ползва TLS 1.2 → wss връзката към сигнала гърми
            // („Could not create SSL/TLS secure channel"). Налагаме TLS 1.2 (+1.3, ако го има).
            try { System.Net.ServicePointManager.SecurityProtocol = (System.Net.SecurityProtocolType)3072; } catch { }
            try { System.Net.ServicePointManager.SecurityProtocol |= (System.Net.SecurityProtocolType)12288; } catch { }
            // Основната нишка НЕ закача десктоп и НЕ заснема — само следи входния десктоп, държи връзката
            // към сигнала и пуска/спира РАБОТНАТА нишка. (Заснемане + вход стават в работната нишка.)
            while (true)
            {
                try
                {
                    // ВИНАГИ стоим регистрирани на сигнала под под-номера „<номер>!s" — не се блъскаме с
                    // приложението (то е на голия номер), затова няма нужда да късаме връзката при отключване.
                    // Така услугата е ВЕДНАГА достъпна в мига, в който машината се заключи (без 2-3 мин чакане
                    // контролерът да улучи кратък прозорец). Стриймът пак тръгва САМО на защитения десктоп.
                    EnsureConfig();
                    EnsureConnected();

                    IntPtr inp = Native.OpenInputDesktop(0, false, Native.GENERIC_ALL);
                    string name = (inp != IntPtr.Zero) ? DesktopName(inp) : "";
                    bool known = name.Length > 0 && name != "?";
                    bool secure = known && !string.Equals(name, "Default", StringComparison.OrdinalIgnoreCase);

                    if (secure)
                    {
                        plainSince = DateTime.MinValue; elevated = false;
                        // (пре)пусни работната нишка, ако десктопът се е сменил или нишката е умряла.
                        if (worker == null || !worker.IsAlive || !string.Equals(workerDesk, name, StringComparison.Ordinal))
                        {
                            StopWorker();
                            workerStop = false; workerDesk = name;
                            IntPtr handed = inp; inp = IntPtr.Zero;   // ДАВАМЕ handle-а на работната нишка
                            worker = new Thread(() => WorkerRun(handed, name)) { IsBackground = true };
                            worker.Start();
                        }
                    }
                    else if (known)
                    {
                        // „Default" (влязъл потребител) → спираме САМО стрийма (без да късаме сигнала).
                        // WorkerRun и без това не праща кадри на „Default" (поверителност). Остава достъпен.
                        if (plainSince == DateTime.MinValue) plainSince = DateTime.UtcNow;
                        if (worker != null && (DateTime.UtcNow - plainSince).TotalSeconds > 1.5) StopWorker();
                        PlainDesktop();
                    }
                    // name == "?" / празно → неизвестно, не пипаме текущото състояние.
                    if (inp != IntPtr.Zero) { try { Native.CloseDesktop(inp); } catch { } }
                }
                catch (Exception ex) { DeskService.Log("Агент грешка: " + ex.Message); }
                Thread.Sleep(controllerId == null ? 500 : elevated ? 15 : 100);
            }
        }

        // Обикновеният екран: НИКАКВИ кадри (образа го праща приложението). Но програма без администраторски права
        // не може да кликне в прозорец с такива (напр. инсталатор след „Да“) — затова, докато има такъв отпред,
        // казваме на управляващия да праща мишката и клавишите през нас. Във всички други случаи входът се изхвърля.
        static void PlainDesktop()
        {
            string to = controllerId;
            if (to == null) { elevated = false; Dictionary<string, object> x; while (inQ.TryDequeue(out x)) { } return; }
            if ((DateTime.UtcNow - elevatedAt).TotalMilliseconds > 150)
            {
                elevatedAt = DateTime.UtcNow; bool now = ElevatedNow();
                if (now != elevated) { elevated = now; Send(Sig(to, new Dictionary<string, object> { { "kind", "elevated" }, { "on", now } })); }
            }
            DrainInput(true);
        }
        static bool ElevatedNow()
        {
            if (IsElevated(Native.GetForegroundWindow())) return true;
            Native.POINT p; return Native.GetCursorPos(out p) && IsElevated(Native.WindowFromPoint(p));
        }
        static bool IsElevated(IntPtr hWnd)
        {
            uint pid; if (hWnd == IntPtr.Zero || Native.GetWindowThreadProcessId(hWnd, out pid) == 0) return false;
            IntPtr pr = Native.OpenProcess(0x1000 /*QUERY_LIMITED_INFORMATION*/, false, pid), tok = IntPtr.Zero, buf = IntPtr.Zero;
            if (pr == IntPtr.Zero) return false;
            try
            {
                if (!Native.OpenProcessToken(pr, Native.TOKEN_QUERY, out tok)) return false;
                int need; buf = Marshal.AllocHGlobal(256);
                if (!Native.GetTokenInformation(tok, 25 /*TokenIntegrityLevel*/, buf, 256, out need)) return false;
                IntPtr sid = Marshal.ReadIntPtr(buf); int n = Marshal.ReadByte(Native.GetSidSubAuthorityCount(sid));
                return Marshal.ReadInt32(Native.GetSidSubAuthority(sid, (uint)(n - 1))) >= 0x3000;      // High и нагоре
            }
            finally { if (buf != IntPtr.Zero) Marshal.FreeHGlobal(buf); if (tok != IntPtr.Zero) Native.CloseHandle(tok); Native.CloseHandle(pr); }
        }

        // Спира работната нишка и изчаква да приключи (освобождава D3D/десктоп handle в своя finally).
        static void StopWorker()
        {
            workerStop = true;
            var t = worker;
            if (t != null && controllerId != null) Send(Sig(controllerId, new Dictionary<string, object> { { "kind", "secure-ended" } }));
            if (t != null) { try { t.Join(1500); } catch { } }
            worker = null; workerDesk = "";
        }

        // РАБОТНА нишка: ПЪРВО се закача за десктопа (чиста нишка → SetThreadDesktop успява), после заснема и
        // инжектира вход ТУК (на правилния десктоп). Приключва при смяна на десктопа или спиране.
        static void WorkerRun(IntPtr desk, string name)
        {
            try
            {
                bool ok = Native.SetThreadDesktop(desk);
                DeskService.Log("Работна нишка на десктоп " + name + (ok ? " ✓" : " (SetThreadDesktop неуспех " + Marshal.GetLastWin32Error() + ")"));
                Dxgi.Reset();   // свежо DXGI дублиране на ТАЗИ нишка/десктоп
                long frames = 0;
                while (!workerStop)
                {
                    try
                    {
                        // ПОВЕРИТЕЛНОСТ (fail-closed): пращаме САМО ако СМЕ СИГУРНИ, че входният десктоп е защитен
                        // (не „Default", не неизвестен). При всяко съмнение (отключено/нечетим десктоп) спираме
                        // веднага и казваме на контролера да изчисти образа — иначе отключеният екран „изтича".
                        IntPtr cur = Native.OpenInputDesktop(0, false, Native.GENERIC_ALL);
                        bool okSecure = false;
                        if (cur != IntPtr.Zero) { string n = DesktopName(cur); try { Native.CloseDesktop(cur); } catch { } okSecure = n.Length > 0 && n != "?" && !string.Equals(n, "Default", StringComparison.OrdinalIgnoreCase); }
                        if (!okSecure)
                        {
                            if (controllerId != null) { try { Send(Sig(controllerId, new Dictionary<string, object> { { "kind", "secure-ended" } })); } catch { } }
                            break;   // отключено/несигурно → спри; основната нишка пресъздава работната при пак заключване
                        }
                        if (controllerId != null)
                        {
                            CaptureAndSend(); DrainInput(false);
                            if ((++frames % 40) == 0) DeskService.Log("кадри изпратени: " + frames);
                            if (frames % 10 == 1) { try { Send(Sig(controllerId, new Dictionary<string, object> { { "kind", "secure-diag" }, { "text", "десктоп=" + name + " · " + capMode } })); } catch { } }
                        }
                        else WriteDebugBmpThrottled();      // без контролер: пази frame.bmp (проверка)
                    }
                    catch (Exception ex) { DeskService.Log("Работна нишка грешка: " + ex.Message); }
                    Thread.Sleep(controllerId != null ? 150 : 600);
                }
            }
            catch (Exception ex) { DeskService.Log("Работна нишка фатал: " + ex.Message); }
            finally { try { Dxgi.Reset(); } catch { } try { Native.CloseDesktop(desk); } catch { } }
        }

        static void EnsureConfig()
        {
            try
            {
                string f = Path.Combine(ProgramData(), "config.json");
                if (!File.Exists(f)) return;
                DateTime at = File.GetLastWriteTimeUtc(f); if (at == cfgAt) return; cfgAt = at;      // сменени пароли важат веднага, не след рестарт
                string was = cfg == null ? "" : cfg.id + " " + cfg.signal;
                var d = JS.Deserialize<Dictionary<string, object>>(File.ReadAllText(f));
                cfg = new Cfg {
                    id = Str(d, "id"), viewPassword = Str(d, "viewPassword"),
                    fullPassword = Str(d, "fullPassword"), signal = Str(d, "signal"), guard = Str(d, "guard")
                };
                if (cfg.guard != "") cfg.fullPassword = Str(d, "guardedFull");      // компютър на клуба
                if (cfg.id == "" || cfg.signal == "") { cfg = null; Disconnect(); return; }
                if (was != "" && was != cfg.id + " " + cfg.signal) Disconnect();
                DeskService.Log("Конфиг зареден: номер " + cfg.id + ", сигнал " + cfg.signal);
            }
            catch (Exception ex) { DeskService.Log("Конфиг грешка: " + ex.Message); cfgAt = DateTime.MinValue; }
        }

        static void EnsureConnected()
        {
            if (cfg == null) return;
            if (ws != null && ws.State == WebSocketState.Open) return;
            if ((DateTime.UtcNow - lastConnTry).TotalSeconds < 5) return;   // без спам при провал
            lastConnTry = DateTime.UtcNow;
            try
            {
                Disconnect();
                ws = new ClientWebSocket();
                ws.ConnectAsync(new Uri(cfg.signal), CancellationToken.None).GetAwaiter().GetResult();
                // Регистрираме се под ОТДЕЛЕН под-номер „<номер>!s" (не под голия номер на машината): така
                // услугата и Electron приложението НЕ се блъскат за един и същ номер на сигналния сървър
                // (сървърът пази ПЪРВИЯ държащ → иначе secure-attach отиваше в приложението, не в услугата).
                Send(new Dictionary<string, object> { { "type", "hello" }, { "id", cfg.id + "!s" } });
                rxThread = new Thread(ReceiveLoop) { IsBackground = true };
                rxThread.Start(ws);
                DeskService.Log("Свързан към сигнала като " + cfg.id + "!s (под-номер за защитен екран)");
            }
            catch (Exception ex) { DeskService.Log("Връзка неуспех: " + ex.Message); try { if (ws != null) ws.Abort(); } catch { } ws = null; }
        }

        static void Disconnect()
        {
            controllerId = null;
            var w = ws; ws = null;
            if (w != null) { try { w.Abort(); } catch { } try { w.Dispose(); } catch { } }
        }

        static void Send(Dictionary<string, object> obj)
        {
            var w = ws; if (w == null || w.State != WebSocketState.Open) return;
            string json = JS.Serialize(obj);
            var bytes = Encoding.UTF8.GetBytes(json);
            lock (sendLock)
            { try { w.SendAsync(new ArraySegment<byte>(bytes), WebSocketMessageType.Text, true, CancellationToken.None).GetAwaiter().GetResult(); } catch { } }
        }

        static void ReceiveLoop(object o)
        {
            var w = (ClientWebSocket)o;
            var buf = new byte[65536];
            var sb = new StringBuilder();
            try
            {
                while (w.State == WebSocketState.Open)
                {
                    var r = w.ReceiveAsync(new ArraySegment<byte>(buf), CancellationToken.None).GetAwaiter().GetResult();
                    if (r.MessageType == WebSocketMessageType.Close) break;
                    sb.Append(Encoding.UTF8.GetString(buf, 0, r.Count));
                    if (!r.EndOfMessage) continue;
                    string msg = sb.ToString(); sb.Clear();
                    HandleMessage(msg);
                }
            }
            catch (Exception ex) { DeskService.Log("RX край: " + ex.Message); }
        }

        static void HandleMessage(string msg)
        {
            Dictionary<string, object> m;
            try { m = JS.Deserialize<Dictionary<string, object>>(msg); } catch { return; }
            string type = Str(m, "type");
            if (type == "error") {
                string err = Str(m, "error");
                if (err == "peer-offline") { controllerId = null; return; }      // управляващият си е отишъл → не пращаме повече нищо
                DeskService.Log("Сигнал грешка: " + err);
                // Номерът е зает (Electron приложението още го държи, преди да освободи при заключване) →
                // пускаме връзката и опитваме пак (EnsureConnected с 5с пауза), докато приложението освободи.
                if (err == "id-taken") Disconnect();
                return;
            }
            if (type == "hello-ok") { DeskService.Log("Регистриран на сигнала ✓ (" + Str(m, "id") + ")"); return; }
            if (type == "bye") { controllerId = null; return; }
            if (type != "signal") return;
            string from = Str(m, "from");
            var data = m.ContainsKey("data") ? m["data"] as Dictionary<string, object> : null;
            if (data == null) return;
            string kind = Str(data, "kind");
            // Диагностика: всяко входящо от контролер — за да личи в лога дали „secure-attach" изобщо стига.
            if (kind != "input" && !(kind == "secure-attach" && from == controllerId)) DeskService.Log("← от " + from + " kind=" + kind);
            if (kind == "secure-attach")
            {
                string extra = "ok";
                if (Str(data, "pass") == cfg.fullPassword && cfg.guard != "") extra = CheckExtra(Str(data, "extra"));
                if (extra != "ok") { Send(Sig(from, new Dictionary<string, object> { { "kind", "secure-deny" }, { "extra", extra } })); DeskService.Log("Допълнителна парола: " + extra); }
                else if (cfg.fullPassword != "" && Str(data, "pass") == cfg.fullPassword) { if (controllerId != from) { controllerId = from; elevated = false; DeskService.Log("Контролер закачен: " + from); } else if (elevated) Send(Sig(from, new Dictionary<string, object> { { "kind", "elevated" }, { "on", true } })); Send(Sig(from, new Dictionary<string, object> { { "kind", "secure-ok" } })); }
                else { Send(Sig(from, new Dictionary<string, object> { { "kind", "secure-deny" } })); DeskService.Log("Грешна парола от " + from); }
            }
            else if (kind == "secure-bye") { if (from == controllerId) controllerId = null; }
            else if (kind == "input") { if (from == controllerId) inQ.Enqueue(data); }
        }

        // Допълнителната парола на клуба, както в club-guard.cjs: ok | ask | bad | wait (5 грешни → 5 минути)
        static int extraBad = 0; static DateTime extraUntil = DateTime.MinValue;
        static string CheckExtra(string key)
        {
            if (key == "") return "ask"; if (DateTime.UtcNow < extraUntil) return "wait";
            string h; using (var s = System.Security.Cryptography.SHA256.Create()) h = BitConverter.ToString(s.ComputeHash(Encoding.UTF8.GetBytes(key))).Replace("-", "").ToLowerInvariant();
            if (h == cfg.guard) { extraBad = 0; return "ok"; }
            if (++extraBad >= 5) { extraBad = 0; extraUntil = DateTime.UtcNow.AddMinutes(5); return "wait"; }
            return "bad";
        }

        static Dictionary<string, object> Sig(string to, Dictionary<string, object> data)
        { return new Dictionary<string, object> { { "type", "signal" }, { "to", to }, { "data", data } }; }

        // ── ЗАСНЕМАНЕ → JPEG → сигнал към контролера ──
        static void CaptureAndSend()
        {
            using (var bmp = GrabSecureOnly())
            {
                if (bmp == null) return;   // DXGI още не е готов → пропускаме кадъра (без черен GDI кадър)
                int maxW = 1366;                                  // смаляваме за по-малък кадър
                Bitmap use = bmp;
                if (bmp.Width > maxW)
                {
                    int nw = maxW, nh = (int)((long)bmp.Height * maxW / bmp.Width);
                    use = new Bitmap(bmp, nw, nh);
                }
                try
                {
                    byte[] jpeg = ToJpeg(use, 45L);
                    string b64 = Convert.ToBase64String(jpeg);
                    Send(Sig(controllerId, new Dictionary<string, object> {
                        { "kind", "frame" }, { "w", use.Width }, { "h", use.Height }, { "jpeg", b64 }
                    }));
                }
                finally { if (use != bmp) use.Dispose(); }
            }
        }

        // Хваща екрана: ПЪРВО през DXGI (надеждно за login/secure екрана), иначе GDI резерва.
        static string capMode = "(стартиране)";
        static Bitmap Grab()
        {
            try { var d = Dxgi.Capture(); if (d != null) { vx = 0; vy = 0; vw = d.Width; vh = d.Height; capMode = "DXGI: " + Dxgi.Status; return d; } } catch (Exception ex) { DeskService.Log("DXGI изключение: " + ex.Message); }
            capMode = "GDI резерва (login екранът ще е ЧЕРЕН) — DXGI: " + Dxgi.Status;
            return GrabGdi();
        }
        // Само DXGI (за secure десктопа): при провал връща null → пропускаме кадъра вместо да пратим ЧЕРЕН
        // GDI кадър (GDI връща черно на login екрана). Работната нишка ще опита пак след ~150мс.
        static Bitmap GrabSecureOnly()
        {
            try { var d = Dxgi.Capture(); if (d != null) { vx = 0; vy = 0; vw = d.Width; vh = d.Height; capMode = "DXGI: " + Dxgi.Status; return d; } }
            catch (Exception ex) { DeskService.Log("DXGI изключение: " + ex.Message); }
            capMode = "DXGI още не дава кадър (чакам secure екрана) — " + Dxgi.Status;
            return null;
        }
        static Bitmap GrabGdi()
        {
            IntPtr screen = Native.GetDC(IntPtr.Zero);
            if (screen == IntPtr.Zero) return null;
            IntPtr mem = Native.CreateCompatibleDC(screen);
            vx = Native.GetSystemMetrics(Native.SM_XVIRTUAL); vy = Native.GetSystemMetrics(Native.SM_YVIRTUAL);
            vw = Native.GetSystemMetrics(Native.SM_CXVIRTUAL); vh = Native.GetSystemMetrics(Native.SM_CYVIRTUAL);
            if (vw <= 0 || vh <= 0) { vw = Native.GetSystemMetrics(0); vh = Native.GetSystemMetrics(1); vx = 0; vy = 0; }
            IntPtr hbmp = Native.CreateCompatibleBitmap(screen, vw, vh);
            IntPtr old = Native.SelectObject(mem, hbmp);
            Bitmap result = null;
            try
            {
                if (Native.BitBlt(mem, 0, 0, vw, vh, screen, vx, vy, Native.SRCCOPY | Native.CAPTUREBLT))
                    result = Image.FromHbitmap(hbmp);
            }
            catch { }
            finally
            {
                Native.SelectObject(mem, old); Native.DeleteObject(hbmp);
                Native.DeleteDC(mem); Native.ReleaseDC(IntPtr.Zero, screen);
            }
            return result;
        }

        static byte[] ToJpeg(Bitmap bmp, long quality)
        {
            var enc = GetEncoder(ImageFormat.Jpeg);
            var ps = new EncoderParameters(1);
            ps.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, quality);
            using (var ms = new MemoryStream()) { bmp.Save(ms, enc, ps); return ms.ToArray(); }
        }
        static ImageCodecInfo GetEncoder(ImageFormat fmt)
        { foreach (var c in ImageCodecInfo.GetImageEncoders()) if (c.FormatID == fmt.Guid) return c; return null; }

        // ── ИНЖЕКТИРАНЕ НА ВХОД (мишка/клавиатура) на закачения десктоп ──
        static void DrainInput(bool plain)
        {
            Dictionary<string, object> ev;
            while (inQ.TryDequeue(out ev))
            {
                try
                {
                    string t = Str(ev, "t");
                    if (plain && !elevated && t != "mu") continue;
                    if (t == "m" || t == "md" || t == "mu" || t == "click")
                    {
                        if (ev.ContainsKey("x")) MoveAbs(Dbl(ev, "x"), Dbl(ev, "y"), plain);
                        int b = (int)Dbl(ev, "b");
                        if (t == "md") MouseBtn(b, true);
                        else if (t == "mu") MouseBtn(b, false);
                        else if (t == "click") { MouseBtn(b, true); MouseBtn(b, false); }
                    }
                    else if (t == "type") { TypeText(Str(ev, "text")); }
                    else if (t == "wheel") { Wheel((int)Dbl(ev, "n")); }
                    else if (t == "combo") { Combo((ushort)Dbl(ev, "vk"), Str(ev, "ctrl") == "True", Str(ev, "alt") == "True", Str(ev, "shift") == "True", Str(ev, "meta") == "True"); }
                    else if (t == "key") { KeyVk((ushort)Dbl(ev, "vk"), true); KeyVk((ushort)Dbl(ev, "vk"), false); }
                }
                catch (Exception ex) { DeskService.Log("Вход грешка: " + ex.Message); }
            }
        }

        static void MoveAbs(double nx, double ny, bool plain)
        {
            // Нормализираните 0..1 са спрямо ПОКАЗАНИЯ изход (този, който заснемаме). Превръщаме ги в
            // пиксел върху неговия правоъгълник, после в 0..65535 по ЦЕЛИЯ виртуален плот (VIRTUALDESK) —
            // така кликът уцелва точния монитор дори при няколко екрана (иначе „бяга" настрани).
            int vsX = Native.GetSystemMetrics(Native.SM_XVIRTUAL), vsY = Native.GetSystemMetrics(Native.SM_YVIRTUAL);
            int vsW = Native.GetSystemMetrics(Native.SM_CXVIRTUAL), vsH = Native.GetSystemMetrics(Native.SM_CYVIRTUAL);
            if (vsW <= 0) { vsW = Native.GetSystemMetrics(0); vsX = 0; }
            if (vsH <= 0) { vsH = Native.GetSystemMetrics(1); vsY = 0; }
            double px, py;
            if (plain) { px = Clamp01(nx) * Native.GetSystemMetrics(0); py = Clamp01(ny) * Native.GetSystemMetrics(1); }      // приложението показва основния екран
            else if (Dxgi.OutWidth > 0 && Dxgi.OutHeight > 0) { px = Dxgi.OutLeft + Clamp01(nx) * Dxgi.OutWidth; py = Dxgi.OutTop + Clamp01(ny) * Dxgi.OutHeight; }
            else { px = vsX + Clamp01(nx) * vsW; py = vsY + Clamp01(ny) * vsH; }   // няма данни за изхода → по целия плот
            int ax = (int)Math.Round((px - vsX) * 65535.0 / Math.Max(1, vsW));
            int ay = (int)Math.Round((py - vsY) * 65535.0 / Math.Max(1, vsH));
            var inp = new Native.INPUT[1];
            inp[0].type = Native.INPUT_MOUSE;
            inp[0].u.mi = new Native.MOUSEINPUT { dx = ax, dy = ay, dwFlags = Native.MOUSEEVENTF_MOVE | Native.MOUSEEVENTF_ABSOLUTE | Native.MOUSEEVENTF_VIRTUALDESK };
            Native.SendInput(1, inp, Marshal.SizeOf(typeof(Native.INPUT)));
        }
        static void MouseBtn(int b, bool down)
        {
            uint f = b == 2 ? (down ? Native.MOUSEEVENTF_RIGHTDOWN : Native.MOUSEEVENTF_RIGHTUP)
                            : (down ? Native.MOUSEEVENTF_LEFTDOWN : Native.MOUSEEVENTF_LEFTUP);
            var inp = new Native.INPUT[1];
            inp[0].type = Native.INPUT_MOUSE;
            inp[0].u.mi = new Native.MOUSEINPUT { dwFlags = f };
            Native.SendInput(1, inp, Marshal.SizeOf(typeof(Native.INPUT)));
        }
        static void Wheel(int notches)
        {
            var inp = new Native.INPUT[1];
            inp[0].type = Native.INPUT_MOUSE;
            inp[0].u.mi = new Native.MOUSEINPUT { dwFlags = Native.MOUSEEVENTF_WHEEL, mouseData = unchecked((uint)(notches * 120)) };
            Native.SendInput(1, inp, Marshal.SizeOf(typeof(Native.INPUT)));
        }
        static void Combo(ushort vk, bool ctrl, bool alt, bool shift, bool meta)
        {
            if (vk == 0) return;
            if (ctrl) KeyVk(17, true); if (alt) KeyVk(18, true); if (shift) KeyVk(16, true); if (meta) KeyVk(91, true);
            try { KeyVk(vk, true); KeyVk(vk, false); }
            finally { if (meta) KeyVk(91, false); if (shift) KeyVk(16, false); if (alt) KeyVk(18, false); if (ctrl) KeyVk(17, false); }
        }
        static void TypeText(string s)
        {
            if (string.IsNullOrEmpty(s)) return;
            foreach (char ch in s) { UniKey(ch, true); UniKey(ch, false); }
        }
        static void UniKey(char ch, bool down)
        {
            var inp = new Native.INPUT[1];
            inp[0].type = Native.INPUT_KEYBOARD;
            inp[0].u.ki = new Native.KEYBDINPUT { wVk = 0, wScan = ch, dwFlags = Native.KEYEVENTF_UNICODE | (down ? 0 : Native.KEYEVENTF_KEYUP) };
            Native.SendInput(1, inp, Marshal.SizeOf(typeof(Native.INPUT)));
        }
        static void KeyVk(ushort vk, bool down)
        {
            var inp = new Native.INPUT[1];
            inp[0].type = Native.INPUT_KEYBOARD;
            inp[0].u.ki = new Native.KEYBDINPUT { wVk = vk, dwFlags = (down ? 0 : Native.KEYEVENTF_KEYUP) | ((vk >= 33 && vk <= 46) || vk == 91 ? Native.KEYEVENTF_EXTENDEDKEY : 0) };
            Native.SendInput(1, inp, Marshal.SizeOf(typeof(Native.INPUT)));
        }

        // ── помощни ──
        static double Clamp01(double v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
        static string Str(Dictionary<string, object> d, string k) { object v; return (d != null && d.TryGetValue(k, out v) && v != null) ? v.ToString() : ""; }
        // Винаги с точка: SYSTEM е с езика на Windows и на български/руски 0.25 става „0,25“ → 25, кликът отива в ъгъла.
        static double Dbl(Dictionary<string, object> d, string k) { object v; if (d != null && d.TryGetValue(k, out v) && v != null) { try { return Convert.ToDouble(v, System.Globalization.CultureInfo.InvariantCulture); } catch { } } return 0; }
        static string ProgramData() { string b = Environment.GetEnvironmentVariable("ProgramData") ?? "C:\\ProgramData"; string d = Path.Combine(b, "PupikesDesk"); Directory.CreateDirectory(d); return d; }

        static DateTime lastBmp = DateTime.MinValue;
        static void WriteDebugBmpThrottled()
        {
            if ((DateTime.UtcNow - lastBmp).TotalSeconds < 2) return;
            lastBmp = DateTime.UtcNow;
            try { using (var b = Grab()) { if (b != null) b.Save(Path.Combine(ProgramData(), "frame.bmp"), ImageFormat.Bmp); } } catch { }
        }

        static string DesktopName(IntPtr h)
        {
            // GetUserObjectInformation е ANSI (A версия) → четем като ASCII и режем до първия нул-байт.
            try { var buf = new byte[256]; uint need;
                if (Native.GetUserObjectInformation(h, 2 /*UOI_NAME*/, buf, (uint)buf.Length, out need)) {
                    int n = (int)Math.Min(Math.Max(0, need), buf.Length);
                    string s = Encoding.ASCII.GetString(buf, 0, n);
                    int z = s.IndexOf('\0'); if (z >= 0) s = s.Substring(0, z);
                    return s.Trim();
                }
            } catch { } return "?";
        }
    }

    // ── DXGI Desktop Duplication: НАДЕЖДНОТО заснемане на композирания екран, вкл. login/secure ──
    // GDI BitBlt връща ЧЕРНО на login екрана (LogonUI се рисува през DWM/DirectX). DXGI дублирането
    // хваща реалния композиран кадър на монитора — точно каквото ползват AnyDesk/TeamViewer.
    // Викаме COM методите директно по индекс във vtable (без SharpDX — компилира се с вградения csc).
    public static class Dxgi
    {
        [DllImport("d3d11.dll")]
        static extern int D3D11CreateDevice(IntPtr adapter, uint driverType, IntPtr software, uint flags,
            IntPtr featureLevels, uint numFeatureLevels, uint sdkVersion, out IntPtr device, IntPtr featureLevel, out IntPtr context);
        [DllImport("dxgi.dll")]
        static extern int CreateDXGIFactory1(ref Guid riid, out IntPtr factory);

        [StructLayout(LayoutKind.Sequential)] struct SampleDesc { public uint Count, Quality; }
        [StructLayout(LayoutKind.Sequential)] struct Tex2DDesc { public uint Width, Height, MipLevels, ArraySize, Format; public SampleDesc Sample; public uint Usage, BindFlags, CPUAccessFlags, MiscFlags; }
        [StructLayout(LayoutKind.Sequential)] struct MappedSub { public IntPtr pData; public uint RowPitch, DepthPitch; }
        [StructLayout(LayoutKind.Sequential)] struct PtrPos { public int x, y; public int Visible; }
        [StructLayout(LayoutKind.Sequential)] struct FrameInfo {
            public long LastPresentTime, LastMouseUpdateTime; public uint AccumulatedFrames;
            public int RectsCoalesced, ProtectedContentMaskedOut; public PtrPos PointerPosition;
            public uint TotalMetadataBufferSize, PointerShapeBufferSize; }
        [StructLayout(LayoutKind.Sequential)] struct RectL { public int left, top, right, bottom; }
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct OutputDesc {
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string DeviceName;
            public RectL DesktopCoordinates; public int AttachedToDesktop; public int Rotation; public IntPtr Monitor; }

        [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int DGetAdapter(IntPtr s, out IntPtr a);
        [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int DEnumAdapters1(IntPtr s, uint i, out IntPtr a);
        [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int DEnumOutputs(IntPtr s, uint i, out IntPtr o);
        [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int DGetOutputDesc(IntPtr s, out OutputDesc d);
        [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int DDuplicateOutput(IntPtr s, IntPtr dev, out IntPtr d);
        [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int DAcquire(IntPtr s, uint t, out FrameInfo fi, out IntPtr r);
        [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int DRelease(IntPtr s);
        [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int DCreateTex2D(IntPtr s, ref Tex2DDesc d, IntPtr init, out IntPtr tex);
        [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate void DGetTexDesc(IntPtr s, out Tex2DDesc d);
        [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate void DCopyRes(IntPtr s, IntPtr dst, IntPtr src);
        [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int DMap(IntPtr s, IntPtr res, uint sub, uint type, uint flags, out MappedSub m);
        [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate void DUnmap(IntPtr s, IntPtr res, uint sub);

        static T Vt<T>(IntPtr obj, int index) {
            IntPtr vtbl = Marshal.ReadIntPtr(obj);
            IntPtr fn = Marshal.ReadIntPtr(vtbl, index * IntPtr.Size);
            return (T)(object)Marshal.GetDelegateForFunctionPointer(fn, typeof(T));
        }

        static IntPtr dev, ctx, dupl, staging; static int sW, sH; static Bitmap last; static bool triedWarn;
        public static string Status = "(не стартиран)";   // за диагностика към контролера
        // Правоъгълник (в пиксели на виртуалния плот) на ЗАСНЕМАНИЯ изход — за да напасне входът (мишката)
        // точно върху показания монитор дори при няколко екрана (иначе кликът „бяга" настрани).
        public static int OutLeft, OutTop, OutWidth, OutHeight;

        // Опитва ВСЯКА видеокарта × ВСЕКИ изход. ПРЕДПОЧИТА ОСНОВНИЯ монитор (там е полето за парола на login
        // екрана); ако той не се дублира — ползва първия, който стане (резерва). Записва и правоъгълника на
        // избрания изход (OutLeft/OutTop), за да напасне входът точно върху показания екран (без „изместване").
        static bool Init() {
            Cleanup(false);
            OutLeft = 0; OutTop = 0; OutWidth = 0; OutHeight = 0;
            var iidFactory1 = new Guid("770aae78-f26f-4dba-a829-253c83d1b387");
            IntPtr factory; int fhr = CreateDXGIFactory1(ref iidFactory1, out factory);
            if (fhr != 0 || factory == IntPtr.Zero) { Status = "CreateDXGIFactory1 hr=0x" + fhr.ToString("X"); DeskService.Log("DXGI: " + Status); return false; }
            var iidOut1 = new Guid("00cddea8-939b-4b83-a340-a685226666cc");
            int lastHr = 0; int adaptersTried = 0, outputsTried = 0;
            IntPtr fbDev = IntPtr.Zero, fbCtx = IntPtr.Zero, fbDupl = IntPtr.Zero; RectL fbRect = new RectL(); bool haveFb = false;
            try {
                for (uint ai = 0; ai < 8; ai++) {
                    IntPtr adapter; if (Vt<DEnumAdapters1>(factory, 12)(factory, ai, out adapter) != 0) break;
                    adaptersTried++;
                    IntPtr d, c;
                    int dhr = D3D11CreateDevice(adapter, 0 /*UNKNOWN (с подаден адаптер)*/, IntPtr.Zero, 0, IntPtr.Zero, 0, 7, out d, IntPtr.Zero, out c);
                    if (dhr != 0 || d == IntPtr.Zero) { Marshal.Release(adapter); continue; }
                    bool committed = false;
                    for (uint oi = 0; oi < 8; oi++) {
                        IntPtr output; if (Vt<DEnumOutputs>(adapter, 7)(adapter, oi, out output) != 0) break;
                        outputsTried++;
                        OutputDesc od; int odhr = Vt<DGetOutputDesc>(output, 7)(output, out od);
                        IntPtr output1; int qhr = Marshal.QueryInterface(output, ref iidOut1, out output1); Marshal.Release(output);
                        if (qhr != 0) continue;
                        IntPtr dp; int ohr = Vt<DDuplicateOutput>(output1, 22)(output1, d, out dp); Marshal.Release(output1);
                        if (ohr == 0 && dp != IntPtr.Zero) {
                            RectL rc = (odhr == 0) ? od.DesktopCoordinates : new RectL();
                            bool primary = (odhr == 0) && rc.left == 0 && rc.top == 0;
                            if (primary) {
                                if (haveFb) { Marshal.Release(fbDupl); Marshal.Release(fbCtx); Marshal.Release(fbDev); haveFb = false; }
                                dev = d; ctx = c; dupl = dp; OutLeft = rc.left; OutTop = rc.top; committed = true;
                                Marshal.Release(adapter);
                                Status = "активно (карта " + ai + ", изход " + oi + ", основен)"; DeskService.Log("DXGI: " + Status);
                                return true;
                            } else if (!haveFb) {
                                haveFb = true; fbDev = d; fbCtx = c; fbDupl = dp; fbRect = rc;   // d/c се пазят от резервата
                            } else { Marshal.Release(dp); }
                        } else { lastHr = ohr; }
                    }
                    // освободи устройството на тази карта, освен ако резервата не го държи
                    if (!committed && !(haveFb && fbDev == d)) { Marshal.Release(c); Marshal.Release(d); }
                    Marshal.Release(adapter);
                }
            } finally { Marshal.Release(factory); }
            if (haveFb) {
                dev = fbDev; ctx = fbCtx; dupl = fbDupl; OutLeft = fbRect.left; OutTop = fbRect.top;
                Status = "активно (резервен изход, не основен)"; DeskService.Log("DXGI: " + Status);
                return true;
            }
            Status = "няма дублируем изход (карти=" + adaptersTried + ", изходи=" + outputsTried + ", hr=0x" + lastHr.ToString("X") + ")";
            DeskService.Log("DXGI: " + Status);
            return false;
        }

        static void EnsureStaging(ref Tex2DDesc d) {
            if (staging != IntPtr.Zero && sW == (int)d.Width && sH == (int)d.Height) return;
            if (staging != IntPtr.Zero) { Marshal.Release(staging); staging = IntPtr.Zero; }
            var sd = d; sd.MipLevels = 1; sd.ArraySize = 1; sd.BindFlags = 0; sd.MiscFlags = 0;
            sd.Usage = 3; sd.CPUAccessFlags = 0x20000; sd.Sample.Count = 1; sd.Sample.Quality = 0;
            IntPtr tex; if (Vt<DCreateTex2D>(dev, 5)(dev, ref sd, IntPtr.Zero, out tex) == 0) { staging = tex; sW = (int)d.Width; sH = (int)d.Height; }
        }

        // Връща КОПИЕ на текущия кадър (или последния при таймаут), или null при провал → GDI резерва.
        // ВАЖНО за login екрана: той е НЕПОДВИЖЕН → AcquireNextFrame връща WAIT_TIMEOUT и без семе няма
        // кадър. Затова при ПЪРВИЯ кадър (last==null) чакаме по-дълго и опитваме няколко пъти, докато
        // компоузерът поднесе поне един кадър (мигащ курсор/часовник) — иначе екранът остава черен.
        public static Bitmap Capture() {
            if (dupl == IntPtr.Zero && !Init()) return null;
            int WAIT = unchecked((int)0x887A0027), LOST = unchecked((int)0x887A0026);
            int tries = (last == null) ? 10 : 1;          // семе за първия кадър: до ~10 опита
            uint wait = (last == null) ? 400u : 150u;
            for (int k = 0; k < tries; k++) {
                IntPtr res = IntPtr.Zero; bool acquired = false;
                try {
                    FrameInfo fi; int hr = Vt<DAcquire>(dupl, 8)(dupl, wait, out fi, out res);
                    if (hr == WAIT) { if (last != null) return Clone(last); else continue; }   // няма нов → пробвай пак за семето
                    if (hr == LOST) { Cleanup(false); return Clone(last); }
                    if (hr != 0 || res == IntPtr.Zero) { if (last != null) return Clone(last); else continue; }
                    acquired = true;
                    var iidTex = new Guid("6f15aaf2-d208-4e89-9ab4-489535d34f9c");
                    IntPtr tex; if (Marshal.QueryInterface(res, ref iidTex, out tex) != 0) return Clone(last);
                    Tex2DDesc desc; Vt<DGetTexDesc>(tex, 10)(tex, out desc);
                    EnsureStaging(ref desc);
                    if (staging == IntPtr.Zero) { Marshal.Release(tex); return Clone(last); }
                    Vt<DCopyRes>(ctx, 47)(ctx, staging, tex); Marshal.Release(tex);
                    MappedSub map;
                    if (Vt<DMap>(ctx, 14)(ctx, staging, 0, 1, 0, out map) != 0) return Clone(last);
                    try {
                        using (var wrap = new Bitmap((int)desc.Width, (int)desc.Height, (int)map.RowPitch, PixelFormat.Format32bppRgb, map.pData)) {
                            var copy = new Bitmap(wrap);
                            if (last != null) last.Dispose(); last = copy;
                            OutWidth = (int)desc.Width; OutHeight = (int)desc.Height;   // пиксели на заснемания изход (за входа)
                        }
                    } catch (Exception ex) { DeskService.Log("DXGI map грешка: " + ex.Message); }
                    finally { Vt<DUnmap>(ctx, 15)(ctx, staging, 0); }
                    return Clone(last);
                }
                catch (Exception ex) { DeskService.Log("DXGI грешка: " + ex.Message); return Clone(last); }
                finally { if (acquired) { try { Vt<DRelease>(dupl, 14)(dupl); } catch { } } if (res != IntPtr.Zero) Marshal.Release(res); }
            }
            return Clone(last);
        }
        static Bitmap Clone(Bitmap b) { try { return b == null ? null : new Bitmap(b); } catch { return null; } }
        // Освобождава всички DXGI/D3D обекти (за свежа инициализация на нова нишка/десктоп).
        public static void Reset() { try { Cleanup(true); } catch { } }
        static void Cleanup(bool all) {
            if (dupl != IntPtr.Zero) { try { Marshal.Release(dupl); } catch { } dupl = IntPtr.Zero; }
            if (staging != IntPtr.Zero) { try { Marshal.Release(staging); } catch { } staging = IntPtr.Zero; sW = sH = 0; }
            if (ctx != IntPtr.Zero) { try { Marshal.Release(ctx); } catch { } ctx = IntPtr.Zero; }
            if (dev != IntPtr.Zero) { try { Marshal.Release(dev); } catch { } dev = IntPtr.Zero; }
            if (all && last != null) { last.Dispose(); last = null; }
        }
    }

    public static class Program
    {
        [STAThread]
        public static int Main(string[] args)
        {
            System.Globalization.CultureInfo.DefaultThreadCurrentCulture = Thread.CurrentThread.CurrentCulture = System.Globalization.CultureInfo.InvariantCulture;
            string a = args.Length > 0 ? args[0].ToLowerInvariant() : "";
            switch (a)
            {
                case "--install": case "--setup": return Setup();
                case "--uninstall": Sc("stop PupikesDeskSecure"); return Sc("delete PupikesDeskSecure");
                case "--agent":     Agent.Run(); return 0;
                case "--console":   new DeskServiceConsole().RunConsole(); return 0;
                default:
                    ServiceBase.Run(new ServiceBase[] { new DeskService() });
                    return 0;
            }
        }

        // Слага услугата (иска администратор): копира този файл там, където само администратор пише, и я пуска.
        // Вика се от инсталатора на Pupikes-Desk и от отметката в програмата.
        private static int Setup()
        {
            try
            {
                string pf = Environment.GetEnvironmentVariable("ProgramW6432") ?? Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
                string dir = Path.Combine(pf, "Pupikes-Desk-Service"), exe = Path.Combine(dir, "PupikesDeskService.exe");
                string data = Path.Combine(Environment.GetEnvironmentVariable("ProgramData") ?? "C:\\ProgramData", "PupikesDesk");
                Directory.CreateDirectory(dir); Directory.CreateDirectory(data);
                Sc("failure PupikesDeskSecure reset= 0 actions= \"\""); Sc("stop PupikesDeskSecure");
                int me = Process.GetCurrentProcess().Id;
                foreach (var p in Process.GetProcessesByName("PupikesDeskService")) if (p.Id != me) { try { p.Kill(); p.WaitForExit(5000); } catch { } }
                Tool("icacls.exe", "\"" + data + "\" /grant *S-1-5-32-545:(OI)(CI)M");      // приложението пише тук номера и паролите
                for (int i = 0; ; i++) { try { File.Copy(Exe(), exe, true); break; } catch (Exception) { if (i >= 20) throw; Thread.Sleep(500); } }
                string bin = "binPath= \"\\\"" + exe + "\\\"\" start= auto obj= LocalSystem";
                int r = Sc("config PupikesDeskSecure " + bin);
                if (r == 1060) r = Sc("create PupikesDeskSecure " + bin + " DisplayName= \"Pupikes-Desk Secure Access\"");
                if (r != 0) return r;
                Sc("failure PupikesDeskSecure reset= 60 actions= restart/5000/restart/5000/restart/10000");
                r = Sc("start PupikesDeskSecure"); return r == 1056 ? 0 : r;      // 1056: вече работи
            }
            catch (Exception ex) { DeskService.Log("Слагане на услугата: " + ex.Message); return 1; }
        }

        private static string Exe() { return Process.GetCurrentProcess().MainModule.FileName; }

        // Пуска `sc.exe` с подадените аргументи (изисква администратор). Връща exit кода.
        private static int Sc(string arguments) { return Tool("sc.exe", arguments); }
        private static int Tool(string name, string arguments)
        {
            try
            {
                var psi = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, name), arguments) { UseShellExecute = false, CreateNoWindow = true };
                var p = Process.Start(psi); p.WaitForExit(); return p.ExitCode;
            }
            catch (Exception ex) { Console.WriteLine("sc грешка: " + ex.Message); return 1; }
        }
    }

    // Конзолен режим за тест без инсталиране на услуга (пуска агента директно; НЕ стига secure desktop,
    // защото не е SYSTEM — но проверява заснемането на текущия десктоп).
    public class DeskServiceConsole
    {
        public void RunConsole()
        {
            Console.WriteLine("Конзолен тест: заснемам текущия десктоп в ProgramData\\PupikesDesk\\frame.bmp (Ctrl+C за изход).");
            Agent.Run();
        }
    }
}
