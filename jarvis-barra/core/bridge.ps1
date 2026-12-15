# Ponte com o Windows: um processo do PowerShell que fica aberto e recebe
# comandos em JSON (uma linha por comando) e responde em JSON.
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace JB {
  [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioEndpointVolume {
    int _a(); int _b(); int _c(); int _d();
    int SetMasterVolumeLevelScalar(float fLevel, Guid ctx);
    int _e();
    int GetMasterVolumeLevelScalar(out float pfLevel);
    int _f(); int _g(); int _h(); int _i();
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid ctx);
    int GetMute(out bool pbMute);
  }
  [Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionControl2 {
    int GetState(out int s); int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string n);
    int _a(); int _b(); int _c(); int _d(); int _e(); int _f(); int _g();
    int GetSessionIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string s);
    int GetSessionInstanceIdentifier([MarshalAs(UnmanagedType.LPWStr)] out string s);
    int GetProcessId(out uint pid);
  }
  [Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISimpleAudioVolume {
    int SetMasterVolume(float fLevel, ref Guid ctx);
    int GetMasterVolume(out float pfLevel);
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, ref Guid ctx);
    int GetMute(out bool pbMute);
  }
  [Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionEnumerator {
    int GetCount(out int count);
    int GetSession(int idx, out IAudioSessionControl2 session);
  }
  [Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionManager2 {
    int _a(); int _b();
    int GetSessionEnumerator(out IAudioSessionEnumerator e);
  }
  [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice {
    int Activate(ref Guid id, int clsCtx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o);
  }
  [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator {
    int _a();
    int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice d);
  }
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291695E")] class MMDeviceEnumeratorCom {}

  public class AppVolume { public string app; public int pid; public int volume; public bool muted; }

  public static class Win {
    [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
    [DllImport("user32.dll")] public static extern bool LockWorkStation();
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
    [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFO i);
    [DllImport("user32.dll")] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
    [StructLayout(LayoutKind.Sequential)] struct MONITORINFO { public int cb; public RECT rcMonitor; public RECT rcWork; public uint dwFlags; }

    public static void Key(byte vk) { keybd_event(vk, 0, 0, UIntPtr.Zero); keybd_event(vk, 0, 2, UIntPtr.Zero); }

    static IMMDevice Speakers() {
      var en = (IMMDeviceEnumerator)(new MMDeviceEnumeratorCom());
      IMMDevice d; Marshal.ThrowExceptionForHR(en.GetDefaultAudioEndpoint(0, 1, out d));
      return d;
    }
    static IAudioEndpointVolume Endpoint() {
      var id = typeof(IAudioEndpointVolume).GUID; object o;
      Marshal.ThrowExceptionForHR(Speakers().Activate(ref id, 23, IntPtr.Zero, out o));
      return (IAudioEndpointVolume)o;
    }
    public static int GetVolume() { float f; Endpoint().GetMasterVolumeLevelScalar(out f); return (int)Math.Round(f * 100); }
    public static void SetVolume(int v) { Endpoint().SetMasterVolumeLevelScalar(Math.Max(0, Math.Min(100, v)) / 100f, Guid.Empty); }
    public static bool GetMute() { bool m; Endpoint().GetMute(out m); return m; }
    public static void SetMute(bool m) { Endpoint().SetMute(m, Guid.Empty); }

    static List<KeyValuePair<AppVolume, ISimpleAudioVolume>> Sessions() {
      var list = new List<KeyValuePair<AppVolume, ISimpleAudioVolume>>();
      var id = typeof(IAudioSessionManager2).GUID; object o;
      Marshal.ThrowExceptionForHR(Speakers().Activate(ref id, 23, IntPtr.Zero, out o));
      var mgr = (IAudioSessionManager2)o;
      IAudioSessionEnumerator en; mgr.GetSessionEnumerator(out en);
      int n; en.GetCount(out n);
      for (int i = 0; i < n; i++) {
        IAudioSessionControl2 c; en.GetSession(i, out c);
        uint pid; c.GetProcessId(out pid);
        if (pid == 0) continue;
        string name;
        try { name = Process.GetProcessById((int)pid).ProcessName; } catch { continue; }
        var vol = (ISimpleAudioVolume)c;
        float f; vol.GetMasterVolume(out f); bool m; vol.GetMute(out m);
        list.Add(new KeyValuePair<AppVolume, ISimpleAudioVolume>(new AppVolume { app = name, pid = (int)pid, volume = (int)Math.Round(f * 100), muted = m }, vol));
      }
      return list;
    }
    public static List<AppVolume> ListApps() {
      var r = new List<AppVolume>(); foreach (var kv in Sessions()) r.Add(kv.Key); return r;
    }
    public static int SetAppVolume(string app, int v, int mute) {
      int count = 0; var g = Guid.Empty; app = app.ToLowerInvariant();
      foreach (var kv in Sessions()) {
        if (!kv.Key.app.ToLowerInvariant().Contains(app)) continue;
        if (v >= 0) kv.Value.SetMasterVolume(Math.Max(0, Math.Min(100, v)) / 100f, ref g);
        if (mute >= 0) kv.Value.SetMute(mute == 1, ref g);
        count++;
      }
      return count;
    }

    // true quando o app em primeiro plano ocupa o monitor inteiro (jogo, vídeo em tela cheia).
    public static string Fullscreen(int ownPid) {
      IntPtr h = GetForegroundWindow();
      if (h == IntPtr.Zero) return "";
      var cls = new StringBuilder(256); GetClassName(h, cls, 256);
      string c = cls.ToString();
      if (c == "Progman" || c == "WorkerW" || c == "Shell_TrayWnd") return "";
      uint pid; GetWindowThreadProcessId(h, out pid);
      if ((int)pid == ownPid) return "";
      RECT r; if (!GetWindowRect(h, out r)) return "";
      var mi = new MONITORINFO(); mi.cb = Marshal.SizeOf(mi);
      if (!GetMonitorInfo(MonitorFromWindow(h, 2), ref mi)) return "";
      bool full = r.L <= mi.rcMonitor.L && r.T <= mi.rcMonitor.T && r.R >= mi.rcMonitor.R && r.B >= mi.rcMonitor.B;
      if (!full) return "";
      try { return Process.GetProcessById((int)pid).ProcessName; } catch { return "?"; }
    }
    public static string ActiveWindow() {
      IntPtr h = GetForegroundWindow(); var s = new StringBuilder(512); GetWindowText(h, s, 512);
      uint pid; GetWindowThreadProcessId(h, out pid); string p = "";
      try { p = Process.GetProcessById((int)pid).ProcessName; } catch {}
      return p + "|" + s.ToString();
    }
  }
}
'@

$keys = @{ play_pause = 0xB3; proxima = 0xB0; anterior = 0xB1; parar = 0xB2; mudo = 0xAD; vol_mais = 0xAF; vol_menos = 0xAE }

function Run-Command($cmd, $a) {
  switch ($cmd) {
    'ping' { return 'pong' }
    'media' { [JB.Win]::Key([byte]$keys[$a.acao]); return $true }
    'getVolume' { return @{ volume = [JB.Win]::GetVolume(); muted = [JB.Win]::GetMute() } }
    'setVolume' { [JB.Win]::SetVolume([int]$a.nivel); if ([JB.Win]::GetMute()) { [JB.Win]::SetMute($false) }; return [JB.Win]::GetVolume() }
    'setMute' { [JB.Win]::SetMute([bool]$a.mudo); return $true }
    'listApps' { return @([JB.Win]::ListApps()) }
    'setAppVolume' { return [JB.Win]::SetAppVolume([string]$a.app, [int]$a.nivel, [int]$a.mudo) }
    'fullscreen' { return [JB.Win]::Fullscreen([int]$a.pid) }
    'activeWindow' { return [JB.Win]::ActiveWindow() }
    'lock' { [JB.Win]::LockWorkStation() | Out-Null; return $true }
    'sendKeys' { [System.Windows.Forms.SendKeys]::SendWait([string]$a.keys); return $true }
    'type' {
      Set-Clipboard -Value ([string]$a.texto)
      Start-Sleep -Milliseconds 80
      [System.Windows.Forms.SendKeys]::SendWait('^v'); return $true
    }
    'setClipboard' { Set-Clipboard -Value ([string]$a.texto); return $true }
    'getClipboard' { return [string](Get-Clipboard -Raw) }
    'sysinfo' {
      $os = Get-CimInstance Win32_OperatingSystem
      $cpu = (Get-CimInstance Win32_Processor | Measure-Object -Property LoadPercentage -Average).Average
      $disk = Get-CimInstance Win32_LogicalDisk -Filter "DeviceID='C:'"
      $bat = Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue | Select-Object -First 1
      return @{
        cpu_percent = [int]$cpu
        ram_usada_gb = [math]::Round(($os.TotalVisibleMemorySize - $os.FreePhysicalMemory) / 1MB, 1)
        ram_total_gb = [math]::Round($os.TotalVisibleMemorySize / 1MB, 1)
        disco_livre_gb = [math]::Round($disk.FreeSpace / 1GB, 1)
        disco_total_gb = [math]::Round($disk.Size / 1GB, 1)
        bateria = if ($bat) { [int]$bat.EstimatedChargeRemaining } else { $null }
        ligado_desde = $os.LastBootUpTime.ToString('dd/MM HH:mm')
      }
    }
    'findApp' {
      # Procura atalhos no Menu Iniciar pelo nome.
      $q = ([string]$a.nome).ToLower()
      $dirs = @("$env:ProgramData\Microsoft\Windows\Start Menu\Programs", "$env:APPDATA\Microsoft\Windows\Start Menu\Programs", "$env:USERPROFILE\Desktop", "$env:PUBLIC\Desktop")
      $hits = foreach ($d in $dirs) { if (Test-Path $d) { Get-ChildItem -Path $d -Recurse -Include *.lnk, *.url -ErrorAction SilentlyContinue } }
      $best = $hits | Where-Object { $_.BaseName.ToLower() -eq $q } | Select-Object -First 1
      if (-not $best) { $best = $hits | Where-Object { $_.BaseName.ToLower().StartsWith($q) } | Sort-Object { $_.BaseName.Length } | Select-Object -First 1 }
      if (-not $best) { $best = $hits | Where-Object { $_.BaseName.ToLower().Contains($q) } | Sort-Object { $_.BaseName.Length } | Select-Object -First 1 }
      if ($best) { return @{ path = $best.FullName; nome = $best.BaseName } }
      $uwp = Get-StartApps | Where-Object { $_.Name.ToLower().Contains($q) } | Sort-Object { $_.Name.Length } | Select-Object -First 1
      if ($uwp) { return @{ appid = $uwp.AppID; nome = $uwp.Name } }
      return $null
    }
    'closeApp' {
      $q = ([string]$a.nome).ToLower()
      $procs = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and ($_.ProcessName.ToLower().Contains($q) -or $_.MainWindowTitle.ToLower().Contains($q)) }
      $n = 0
      foreach ($p in $procs) { if ($p.CloseMainWindow()) { $n++ } }
      return $n
    }
    'startupApps' {
      return @(Get-CimInstance Win32_StartupCommand | Select-Object Name, Command, Location)
    }
    'clean' {
      $antes = (Get-PSDrive C).Free
      $restore = $false
      if ($a.restorePoint) {
        try {
          Start-Process powershell -Verb RunAs -WindowStyle Hidden -Wait -ArgumentList '-NoProfile', '-Command', "Enable-ComputerRestore -Drive 'C:\'; Checkpoint-Computer -Description 'Assistente - antes da limpeza' -RestorePointType MODIFY_SETTINGS"
          $restore = $true
        } catch { $restore = $false }
      }
      $alvos = @($env:TEMP, "$env:LOCALAPPDATA\Temp", "$env:LOCALAPPDATA\Microsoft\Windows\INetCache", "$env:LOCALAPPDATA\CrashDumps", "$env:LOCALAPPDATA\D3DSCache")
      foreach ($d in $alvos) { if (Test-Path $d) { Get-ChildItem -Path $d -Force -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue } }
      if ($a.lixeira) { Clear-RecycleBin -Force -ErrorAction SilentlyContinue }
      $depois = (Get-PSDrive C).Free
      return @{ liberado_mb = [math]::Round(($depois - $antes) / 1MB); ponto_restauracao = $restore }
    }
    default { throw "comando desconhecido: $cmd" }
  }
}

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if (-not $line.Trim()) { continue }
  $req = $null
  try {
    $req = $line | ConvertFrom-Json
    $data = Run-Command $req.cmd $req.args
    $out = @{ id = $req.id; ok = $true; data = $data }
  } catch {
    $out = @{ id = if ($req) { $req.id } else { 0 }; ok = $false; error = $_.Exception.Message }
  }
  [Console]::Out.WriteLine(($out | ConvertTo-Json -Depth 6 -Compress))
  [Console]::Out.Flush()
}
