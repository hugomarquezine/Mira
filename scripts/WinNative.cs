// WinIsland - ponte nativa (compilada pelo PowerShell via Add-Type; C# 5)
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

public static class WinNative
{
    // ------------------------------------------------------------------ Win32
    public delegate bool EnumProc(IntPtr h, IntPtr l);

    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] public struct MONITORINFO { public int cbSize; public RECT rcMonitor; public RECT rcWork; public uint dwFlags; }
    [StructLayout(LayoutKind.Sequential)] public struct APPBARDATA { public int cbSize; public IntPtr hWnd; public uint uCallbackMessage; public uint uEdge; public RECT rc; public IntPtr lParam; }

    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr l);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, EnumProc cb, IntPtr l);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetLastActivePopup(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] static extern IntPtr GetWindowLongPtr(IntPtr h, int i);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool attach);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] static extern void SwitchToThisWindow(IntPtr h, bool altTab);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint f);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
    [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte sc, uint f, UIntPtr e);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string c, string t);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(POINT p, uint f);
    [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFO mi);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr h, uint msg, IntPtr w, IntPtr l, uint flags, uint timeout, out IntPtr result);
    [DllImport("user32.dll", EntryPoint = "GetClassLongPtrW")] static extern IntPtr GetClassLongPtr(IntPtr h, int i);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern uint PrivateExtractIcons(string file, int idx, int cx, int cy, IntPtr[] icons, uint[] ids, uint n, uint flags);
    [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr SetProcessDpiAwarenessContext(IntPtr v);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int size);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint acc, bool inh, uint pid);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, int f, StringBuilder s, ref int size);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("shell32.dll")] static extern UIntPtr SHAppBarMessage(uint msg, ref APPBARDATA d);

    // ---------------------------------------------------------------- AUMID (id do app da Store) da janela
    [StructLayout(LayoutKind.Sequential, Pack = 4)] public struct PROPERTYKEY { public Guid fmtid; public uint pid; }
    [StructLayout(LayoutKind.Explicit, Size = 24)] public struct PROPVARIANT { [FieldOffset(0)] public ushort vt; [FieldOffset(8)] public IntPtr p; }
    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPropertyStore
    {
        [PreserveSig] int GetCount(out uint c);
        [PreserveSig] int GetAt(uint i, out PROPERTYKEY k);
        [PreserveSig] int GetValue(ref PROPERTYKEY k, out PROPVARIANT v);
        [PreserveSig] int SetValue(ref PROPERTYKEY k, ref PROPVARIANT v);
        [PreserveSig] int Commit();
    }
    [DllImport("shell32.dll")] static extern int SHGetPropertyStoreForWindow(IntPtr h, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out IPropertyStore ps);
    [DllImport("ole32.dll")] static extern int PropVariantClear(ref PROPVARIANT v);

    public static string Aumid(IntPtr h) { return AppProp(h, 5); }

    // propriedades do app na janela: 5 = AUMID, 4 = nome de relançar, 3 = ícone, 2 = comando
    // (o Chrome/Edge usam isso para cada perfil virar um botão separado na barra)
    public static string AppProp(IntPtr h, uint pid)
    {
        try
        {
            Guid iid = new Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99");
            IPropertyStore ps;
            if (SHGetPropertyStoreForWindow(h, ref iid, out ps) != 0 || ps == null) return null;
            var key = new PROPERTYKEY(); key.fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"); key.pid = pid;
            PROPVARIANT v;
            string r = null;
            if (ps.GetValue(ref key, out v) == 0)
            {
                if (v.vt == 31 && v.p != IntPtr.Zero) r = Marshal.PtrToStringUni(v.p); // VT_LPWSTR
                PropVariantClear(ref v);
            }
            Marshal.ReleaseComObject(ps);
            return r;
        }
        catch { return null; }
    }

    const int GWL_EXSTYLE = -20, GWL_STYLE = -16;
    const long WS_CAPTION = 0xC00000;
    const long WS_EX_TOOLWINDOW = 0x80, WS_EX_APPWINDOW = 0x40000, WS_EX_NOACTIVATE = 0x8000000;
    const uint GW_OWNER = 4;
    const int DWMWA_CLOAKED = 14;

    // ------------------------------------------------------------------ init
    public static void Init()
    {
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { } // PER_MONITOR_AWARE_V2: coordenadas reais em pixels
    }

    // ------------------------------------------------------------------ JSON
    static string J(string s)
    {
        if (s == null) return "null";
        var sb = new StringBuilder("\"");
        foreach (char c in s)
        {
            switch (c)
            {
                case '"': sb.Append("\\\""); break;
                case '\\': sb.Append("\\\\"); break;
                case '\n': sb.Append("\\n"); break;
                case '\r': sb.Append("\\r"); break;
                case '\t': sb.Append("\\t"); break;
                default:
                    if (c < 0x20) sb.Append("\\u" + ((int)c).ToString("x4")); else sb.Append(c);
                    break;
            }
        }
        return sb.Append('"').ToString();
    }

    // ------------------------------------------------------------------ processos
    static Dictionary<uint, string> exeCache = new Dictionary<uint, string>();
    static Dictionary<string, string> descCache = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

    static Dictionary<uint, long> startCache = new Dictionary<uint, long>();
    // hora em que o processo abriu (ms desde 1970): define a ordem dos apps abertos no dock, como na barra do Windows
    static long StartedAt(uint pid)
    {
        long v;
        if (startCache.TryGetValue(pid, out v)) return v;
        v = 0;
        try { v = (long)(Process.GetProcessById((int)pid).StartTime.ToUniversalTime() - new DateTime(1970, 1, 1)).TotalMilliseconds; } catch { }
        if (startCache.Count > 600) startCache.Clear();
        startCache[pid] = v;
        return v;
    }

    static string ExeOf(uint pid)
    {
        string v;
        if (exeCache.TryGetValue(pid, out v)) return v;
        string path = "";
        IntPtr h = OpenProcess(0x1000, false, pid); // PROCESS_QUERY_LIMITED_INFORMATION
        if (h != IntPtr.Zero)
        {
            var sb = new StringBuilder(1024); int size = sb.Capacity;
            if (QueryFullProcessImageName(h, 0, sb, ref size)) path = sb.ToString();
            CloseHandle(h);
        }
        if (exeCache.Count > 600) exeCache.Clear();
        exeCache[pid] = path;
        return path;
    }

    public static string Describe(string exe)
    {
        if (string.IsNullOrEmpty(exe)) return "";
        string v;
        if (descCache.TryGetValue(exe, out v)) return v;
        string d = "";
        try
        {
            var fi = FileVersionInfo.GetVersionInfo(exe);
            d = string.IsNullOrEmpty(fi.FileDescription) ? fi.ProductName : fi.FileDescription;
        }
        catch { }
        if (string.IsNullOrEmpty(d)) d = Path.GetFileNameWithoutExtension(exe);
        descCache[exe] = d.Trim();
        return descCache[exe];
    }

    static string Cls(IntPtr h)
    {
        var sb = new StringBuilder(256);
        GetClassName(h, sb, sb.Capacity);
        return sb.ToString();
    }

    static string Title(IntPtr h)
    {
        int n = GetWindowTextLength(h);
        if (n <= 0) return "";
        var sb = new StringBuilder(n + 1);
        GetWindowText(h, sb, sb.Capacity);
        return sb.ToString();
    }

    static bool Cloaked(IntPtr h)
    {
        int v = 0;
        try { DwmGetWindowAttribute(h, DWMWA_CLOAKED, out v, 4); } catch { }
        return v != 0;
    }

    // apps UWP ficam dentro do ApplicationFrameHost: procura o processo real nos filhos
    static uint RealPid(IntPtr h, uint pid, string exe)
    {
        if (!exe.EndsWith("ApplicationFrameHost.exe", StringComparison.OrdinalIgnoreCase)) return pid;
        uint found = pid;
        EnumChildWindows(h, delegate (IntPtr c, IntPtr l)
        {
            uint cp; GetWindowThreadProcessId(c, out cp);
            if (cp != pid) { found = cp; return false; }
            return true;
        }, IntPtr.Zero);
        return found;
    }

    // por que uma janela não entra no dock (para o log, quando um app aberto some)
    public static string Why(long hl)
    {
        IntPtr h = new IntPtr(hl);
        if (!IsWindow(h)) return "fechou";
        if (!IsWindowVisible(h)) return "invisível";
        long ex = GetWindowLongPtr(h, GWL_EXSTYLE).ToInt64();
        bool app = (ex & WS_EX_APPWINDOW) != 0;
        if (!app && GetWindow(h, GW_OWNER) != IntPtr.Zero) return "tem dono";
        if (!app && (ex & WS_EX_TOOLWINDOW) != 0) return "toolwindow";
        if ((ex & WS_EX_NOACTIVATE) != 0 && !app) return "noactivate";
        int c = 0; try { DwmGetWindowAttribute(h, DWMWA_CLOAKED, out c, 4); } catch { }
        if (c != 0) return "escondida pelo Windows (cloaked " + c + ")";
        if (Title(h).Length == 0) return "sem título, estilo 0x" + GetWindowLongPtr(h, GWL_STYLE).ToInt64().ToString("X");
        return "visível";
    }

    // ------------------------------------------------------------------ janelas (lista estilo alt-tab)
    public static string State(uint selfPid)
    {
        var sb = new StringBuilder();
        IntPtr fg = GetForegroundWindow();
        sb.Append("{\"fg\":").Append(fg.ToInt64()).Append(",\"fullscreen\":").Append(IsFullscreen(fg, selfPid) ? "true" : "false").Append(",\"fgcls\":").Append(J(fg == IntPtr.Zero ? "" : Cls(fg))).Append(",\"windows\":[");
        bool first = true;
        EnumWindows(delegate (IntPtr h, IntPtr l)
        {
            if (!IsWindowVisible(h)) return true;
            long ex = GetWindowLongPtr(h, GWL_EXSTYLE).ToInt64();
            IntPtr owner = GetWindow(h, GW_OWNER);
            bool app = (ex & WS_EX_APPWINDOW) != 0;
            if (!app && (owner != IntPtr.Zero || (ex & WS_EX_TOOLWINDOW) != 0)) return true;
            if ((ex & WS_EX_NOACTIVATE) != 0 && !app) return true;
            if (Cloaked(h)) return true;
            string title = Title(h);
            // janela sem título: a barra do Windows mostra mesmo assim (o WhatsApp, por exemplo, às vezes
            // fica sem título); aqui só aceita se for janela de verdade, com moldura
            if (title.Length == 0 && (GetWindowLongPtr(h, GWL_STYLE).ToInt64() & WS_CAPTION) != WS_CAPTION) return true;
            string cls = Cls(h);
            if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd" || cls == "Shell_SecondaryTrayWnd") return true;
            uint pid; GetWindowThreadProcessId(h, out pid);
            if (pid == selfPid) return true;
            string exe = ExeOf(pid);
            uint rp = RealPid(h, pid, exe);
            if (rp != pid) exe = ExeOf(rp);
            if (title.Length == 0) title = Describe(exe);
            // app instalado pelo Chrome/Edge (PWA): tem id próprio (Chrome._crx_…), vira um botão separado do navegador
            string pwa = cls == "Chrome_WidgetWin_1" ? AppProp(h, 5) : null;
            if (pwa != null && pwa.IndexOf("_crx_", StringComparison.OrdinalIgnoreCase) < 0) pwa = null;
            if (!first) sb.Append(',');
            first = false;
            sb.Append("{\"hwnd\":").Append(h.ToInt64())
              .Append(",\"title\":").Append(J(title))
              .Append(",\"exe\":").Append(J(exe))
              .Append(",\"name\":").Append(J(Describe(exe)))
              .Append(",\"cls\":").Append(J(cls))
              .Append(",\"min\":").Append(IsIconic(h) ? "true" : "false")
              .Append(",\"started\":").Append(rp != pid || !exe.EndsWith("ApplicationFrameHost.exe", StringComparison.OrdinalIgnoreCase) ? StartedAt(rp) : 0)
              .Append(",\"aumid\":").Append(J(pwa ?? (exe.IndexOf(@"\WindowsApps\",StringComparison.OrdinalIgnoreCase) >= 0 || exe.EndsWith("ApplicationFrameHost.exe", StringComparison.OrdinalIgnoreCase) ? Aumid(h) : null)))
              .Append(",\"pwa\":").Append(pwa != null ? "true" : "false")
              ;
            if (cls == "Chrome_WidgetWin_1" && pwa == null)
            {
                string cmd = AppProp(h, 2);
                if (cmd != null && cmd.IndexOf("--profile-directory=", StringComparison.OrdinalIgnoreCase) >= 0
                    && cmd.IndexOf("--profile-directory=Default", StringComparison.OrdinalIgnoreCase) < 0)
                {
                    sb.Append(",\"profile\":{\"id\":").Append(J(AppProp(h, 5)))
                      .Append(",\"name\":").Append(J(AppProp(h, 4)))
                      .Append(",\"icon\":").Append(J(AppProp(h, 3)))
                      .Append(",\"cmd\":").Append(J(cmd)).Append('}');
                }
            }
            sb.Append('}');
            return true;
        }, IntPtr.Zero);
        sb.Append("]}");
        return sb.ToString();
    }

    // ------------------------------------------------------------------ tela cheia (monitor principal)
    static RECT PrimaryRect()
    {
        var mi = new MONITORINFO(); mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
        var p = new POINT(); p.X = 0; p.Y = 0;
        GetMonitorInfo(MonitorFromPoint(p, 1), ref mi);
        return mi.rcMonitor;
    }

    public static bool IsFullscreen(IntPtr fg, uint selfPid)
    {
        if (fg == IntPtr.Zero) return false;
        string cls = Cls(fg);
        if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd") return false;
        uint pid; GetWindowThreadProcessId(fg, out pid);
        if (pid == selfPid) return false;
        // janela maximizada não é tela cheia: no login, antes do dock reservar a faixa de baixo,
        // um app que abre maximizado cobre a tela toda e escondia a ilha e o dock por minutos
        if (IsZoomed(fg) || Cloaked(fg)) return false;
        RECT r; if (!GetWindowRect(fg, out r)) return false;
        RECT m = PrimaryRect();
        return r.Left <= m.Left && r.Top <= m.Top && r.Right >= m.Right && r.Bottom >= m.Bottom;
    }

    // ------------------------------------------------------------------ ações de janela
    // Um Alt "fantasma" libera a trava de foco do Windows. Nunca dois seguidos: Alt-Alt é atalho de alguns apps
    // (o Claude, por exemplo, escondia a própria janela logo depois do clique no dock)
    static long lastAltTap = 0;
    static void AltTap()
    {
        long now = Environment.TickCount;
        if (now - lastAltTap < 800 && now >= lastAltTap) return;
        lastAltTap = now;
        keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero);
    }

    public static bool Activate(long hwnd)
    {
        IntPtr h = new IntPtr(hwnd);
        if (!IsWindow(h)) return false;
        if (IsIconic(h)) ShowWindow(h, 9); // SW_RESTORE
        // 1) Alt "fantasma" libera a trava de foco do Windows
        AltTap();
        BringWindowToTop(h);
        if (SetForegroundWindow(h) && GetForegroundWindow() == h) return true;
        // 2) se a trava segurou: gruda na fila de entrada da janela da frente e pede de novo
        uint dummy;
        uint fgThread = GetWindowThreadProcessId(GetForegroundWindow(), out dummy);
        uint me = GetCurrentThreadId();
        bool attached = fgThread != 0 && fgThread != me && AttachThreadInput(me, fgThread, true);
        try
        {
            AltTap();
            BringWindowToTop(h);
            ShowWindow(h, IsIconic(h) ? 9 : 5);
            SetForegroundWindow(h);
        }
        finally { if (attached) AttachThreadInput(me, fgThread, false); }
        if (GetForegroundWindow() == h) return true;
        // 3) último recurso: o mesmo caminho do Alt+Tab do Windows, e pelo menos traz a janela pra cima
        SwitchToThisWindow(h, true);
        SetWindowPos(h, new IntPtr(-1), 0, 0, 0, 0, 0x0003 | 0x0040); // TOPMOST, sem mover/redimensionar
        SetWindowPos(h, new IntPtr(-2), 0, 0, 0, 0, 0x0003 | 0x0040); // e tira o topmost
        return GetForegroundWindow() == h;
    }

    // o app escondeu a janela logo depois do clique: mostra de novo (era o que a pessoa queria ao clicar)
    public static bool Unhide(long hwnd)
    {
        IntPtr h = new IntPtr(hwnd);
        if (!IsWindow(h) || IsWindowVisible(h)) return false;
        ShowWindow(h, 5); // SW_SHOW
        BringWindowToTop(h);
        SetForegroundWindow(h);
        return IsWindowVisible(h);
    }

    public static bool Minimize(long hwnd)
    {
        IntPtr h = new IntPtr(hwnd);
        return IsWindow(h) && ShowWindow(h, 6); // SW_MINIMIZE
    }

    public static bool Close(long hwnd)
    {
        IntPtr h = new IntPtr(hwnd);
        if (!IsWindow(h)) return false;
        // minimizada: o app pode perguntar "salvar?" numa janela que fica escondida atrás dela.
        // Restaura antes (como a barra do Windows faz), pra pergunta aparecer.
        if (IsIconic(h)) ShowWindow(h, 9); // SW_RESTORE
        return PostMessage(h, 0x0112, new IntPtr(0xF060), IntPtr.Zero); // WM_SYSCOMMAND SC_CLOSE
    }

    // se a janela não fechou (pediu confirmação), traz a pergunta pra frente
    public static bool Reveal(long hwnd)
    {
        IntPtr h = new IntPtr(hwnd);
        if (!IsWindow(h) || !IsWindowVisible(h)) return false;
        IntPtr p = GetLastActivePopup(h);
        if (p == IntPtr.Zero || !IsWindowVisible(p)) p = h;
        return Activate(p.ToInt64());
    }

    public static void Key(int vk)
    {
        keybd_event((byte)vk, 0, 1, UIntPtr.Zero);
        keybd_event((byte)vk, 0, 3, UIntPtr.Zero);
    }

    public static void Combo(int mod, int vk) // ex.: Win+A
    {
        keybd_event((byte)mod, 0, 0, UIntPtr.Zero);
        keybd_event((byte)vk, 0, 0, UIntPtr.Zero);
        keybd_event((byte)vk, 0, 2, UIntPtr.Zero);
        keybd_event((byte)mod, 0, 2, UIntPtr.Zero);
    }

    // ------------------------------------------------------------------ ícones (PNG base64)
    static string ToPng(IntPtr hIcon, bool destroy)
    {
        if (hIcon == IntPtr.Zero) return null;
        try
        {
            using (var ico = Icon.FromHandle(hIcon))
            using (var bmp = ico.ToBitmap())
            using (var ms = new MemoryStream())
            {
                bmp.Save(ms, ImageFormat.Png);
                return "data:image/png;base64," + Convert.ToBase64String(ms.ToArray());
            }
        }
        catch { return null; }
        finally { if (destroy) DestroyIcon(hIcon); }
    }

    public static string FileIcon(string file, int index, int size)
    {
        if (string.IsNullOrEmpty(file) || !File.Exists(file)) return null;
        var icons = new IntPtr[1]; var ids = new uint[1];
        uint n = 0;
        try { n = PrivateExtractIcons(file, index, size, size, icons, ids, 1, 0); } catch { }
        if (n == 0 || n == 0xFFFFFFFF || icons[0] == IntPtr.Zero) return null;
        return ToPng(icons[0], true);
    }

    public static string WindowIcon(long hwnd)
    {
        IntPtr h = new IntPtr(hwnd), r;
        if (!IsWindow(h)) return null;
        IntPtr ic = IntPtr.Zero;
        if (SendMessageTimeout(h, 0x007F, new IntPtr(1), IntPtr.Zero, 2, 150, out r) != IntPtr.Zero) ic = r; // WM_GETICON ICON_BIG
        if (ic == IntPtr.Zero && SendMessageTimeout(h, 0x007F, new IntPtr(2), IntPtr.Zero, 2, 150, out r) != IntPtr.Zero) ic = r; // ICON_SMALL2
        if (ic == IntPtr.Zero) ic = GetClassLongPtr(h, -14); // GCLP_HICON
        return ToPng(ic, false);
    }

    // ------------------------------------------------------------------ barra de tarefas do Windows
    static IntPtr Tray() { return FindWindow("Shell_TrayWnd", null); }

    public static int GetAutoHide()
    {
        var d = new APPBARDATA(); d.cbSize = Marshal.SizeOf(typeof(APPBARDATA)); d.hWnd = Tray();
        return (int)SHAppBarMessage(4, ref d).ToUInt32(); // ABM_GETSTATE (1 = auto-ocultar)
    }

    public static void SetAutoHide(bool on)
    {
        var d = new APPBARDATA(); d.cbSize = Marshal.SizeOf(typeof(APPBARDATA)); d.hWnd = Tray();
        d.lParam = new IntPtr(on ? 1 : 2); // ABS_AUTOHIDE | ABS_ALWAYSONTOP
        SHAppBarMessage(10, ref d); // ABM_SETSTATE
    }

    // ------------------------------------------------------------------ bandeja: tipo de rede e bateria
    [StructLayout(LayoutKind.Sequential)]
    struct SYSTEM_POWER_STATUS { public byte ACLineStatus, BatteryFlag, BatteryLifePercent, SystemStatusFlag; public int BatteryLifeTime, BatteryFullLifeTime; }
    [DllImport("kernel32.dll")] static extern bool GetSystemPowerStatus(out SYSTEM_POWER_STATUS s);

    // {"net":"wired|wifi|none","battery":true|false}
    public static string TrayInfo()
    {
        string net = "none";
        try
        {
            bool wifi = false, wired = false;
            foreach (var ni in System.Net.NetworkInformation.NetworkInterface.GetAllNetworkInterfaces())
            {
                if (ni.OperationalStatus != System.Net.NetworkInformation.OperationalStatus.Up) continue;
                if (ni.GetIPProperties().GatewayAddresses.Count == 0) continue; // só a que leva pra internet
                var t = ni.NetworkInterfaceType;
                if (t == System.Net.NetworkInformation.NetworkInterfaceType.Wireless80211) wifi = true;
                else if (t == System.Net.NetworkInformation.NetworkInterfaceType.Ethernet || t == System.Net.NetworkInformation.NetworkInterfaceType.GigabitEthernet || t == System.Net.NetworkInformation.NetworkInterfaceType.FastEthernetT)
                {
                    string d = (ni.Description + " " + ni.Name).ToLowerInvariant();
                    if (d.Contains("virtual") || d.Contains("vpn") || d.Contains("hyper-v") || d.Contains("vmware") || d.Contains("tap-") || d.Contains("wsl")) continue;
                    wired = true;
                }
            }
            net = wired ? "wired" : wifi ? "wifi" : "none";
        }
        catch { }
        SYSTEM_POWER_STATUS s;
        bool battery = GetSystemPowerStatus(out s) && (s.BatteryFlag & 128) == 0 && s.BatteryFlag != 255;
        return "{\"net\":\"" + net + "\",\"battery\":" + (battery ? "true" : "false") + "}";
    }

    // ------------------------------------------------------------------ lixeira
    [StructLayout(LayoutKind.Sequential, Pack = 8)]
    struct SHQUERYRBINFO { public int cbSize; public long i64Size; public long i64NumItems; }
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHQueryRecycleBin(string root, ref SHQUERYRBINFO info);
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHEmptyRecycleBin(IntPtr h, string root, uint flags);

    // {"count":N,"size":bytes} de todos os discos
    public static string RecycleInfo()
    {
        var q = new SHQUERYRBINFO(); q.cbSize = Marshal.SizeOf(typeof(SHQUERYRBINFO));
        if (SHQueryRecycleBin(null, ref q) != 0) return "{\"count\":0,\"size\":0}";
        return "{\"count\":" + q.i64NumItems + ",\"size\":" + q.i64Size + "}";
    }

    // esvazia em outra thread (a confirmação já foi feita no menu do dock), sem travar o auxiliar
    public static bool EmptyRecycle()
    {
        var t = new System.Threading.Thread(() => { try { SHEmptyRecycleBin(IntPtr.Zero, null, 1 | 2); } catch { } }); // sem pergunta, sem janela de progresso; com som
        t.SetApartmentState(System.Threading.ApartmentState.STA);
        t.IsBackground = true;
        t.Start();
        return true;
    }

    public static bool TaskbarExists() { return Tray() != IntPtr.Zero; }
    public static bool TaskbarVisible() { IntPtr t = Tray(); return t != IntPtr.Zero && IsWindowVisible(t); }

    public static void ShowTaskbar(bool show)
    {
        IntPtr t = Tray();
        if (t != IntPtr.Zero) ShowWindow(t, show ? 5 : 0);
    }

    // ------------------------------------------------------------------ nosso dock como AppBar (reserva espaço embaixo)
    public static string AppBar(long hwnd, int heightPx)
    {
        var d = new APPBARDATA(); d.cbSize = Marshal.SizeOf(typeof(APPBARDATA));
        d.hWnd = new IntPtr(hwnd); d.uCallbackMessage = 0x0400 + 77; d.uEdge = 3; // ABE_BOTTOM
        bool isNew = SHAppBarMessage(0, ref d).ToUInt32() != 0; // ABM_NEW (false = já registrado)
        RECT m = PrimaryRect();
        d.rc.Left = m.Left; d.rc.Right = m.Right; d.rc.Bottom = m.Bottom; d.rc.Top = m.Bottom - heightPx;
        SHAppBarMessage(2, ref d); // ABM_QUERYPOS
        d.rc.Top = d.rc.Bottom - heightPx;
        SHAppBarMessage(3, ref d); // ABM_SETPOS
        return "{\"new\":" + (isNew ? "true" : "false") + ",\"top\":" + d.rc.Top + ",\"bottom\":" + d.rc.Bottom + "}";
    }

    public static void AppBarRemove(long hwnd)
    {
        var d = new APPBARDATA(); d.cbSize = Marshal.SizeOf(typeof(APPBARDATA)); d.hWnd = new IntPtr(hwnd);
        SHAppBarMessage(1, ref d); // ABM_REMOVE
    }
}
