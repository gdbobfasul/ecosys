// Version: 1.0253
// Буферът на Windows за Pupikes-Desk: казва какво е копирано тук и слага тук файловете на отсрещния компютър.
// Файловете се слагат само като имена и размери; съдържанието се иска едва когато някой ги постави (както при Remote Desktop).
// Вход (двоичен): [вид 1 байт][дължина 4 байта][данни]. Изход: редове. Пуска се от clip.cjs.
using System; using System.Collections.Generic; using System.IO; using System.Text; using System.Threading; using System.Runtime.InteropServices; using System.Runtime.InteropServices.ComTypes; using System.Windows.Forms;
namespace PkClip {
[ComImport, Guid("3D8B0590-F691-11d2-8EA9-006097DF5BD4"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IAsyncCap { void SetAsyncMode(int on); void GetAsyncMode(out int on); void StartOperation(IntPtr bc); void InOperation(out int on); void EndOperation(int hr, IntPtr bc, uint effects); }
public static class N {
  [DllImport("user32.dll")] public static extern bool AddClipboardFormatListener(IntPtr h);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, int m, IntPtr w, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern uint RegisterClipboardFormat(string s);
  [DllImport("user32.dll")] public static extern bool IsClipboardFormatAvailable(uint f);
  [DllImport("ole32.dll")] public static extern int OleSetClipboard(System.Runtime.InteropServices.ComTypes.IDataObject d);
  [DllImport("ole32.dll")] public static extern int OleIsCurrentClipboard(System.Runtime.InteropServices.ComTypes.IDataObject d);
  [DllImport("ole32.dll")] public static extern void ReleaseStgMedium(ref STGMEDIUM m);
  [DllImport("shell32.dll")] public static extern int SHCreateStdEnumFmtEtc(uint n, FORMATETC[] f, out IEnumFORMATETC e);
  public static readonly uint Own = RegisterClipboardFormat("PupikesDeskClip"), Secret = RegisterClipboardFormat("ExcludeClipboardContentFromMonitorProcessing"), Desc = RegisterClipboardFormat("FileGroupDescriptorW"), Body = RegisterClipboardFormat("FileContents"), Drop = RegisterClipboardFormat("Preferred DropEffect");
}
public class Item { public bool d; public long s, m; public string p; }
public static class Say { static readonly object l = new object(); static readonly Stream o = Console.OpenStandardOutput(); public static void W(string s) { byte[] b = Encoding.ASCII.GetBytes(s + "\n"); lock (l) { try { o.Write(b, 0, b.Length); o.Flush(); } catch { Environment.Exit(0); } } } }
// Поисканите файлове: данните идват по номер на искането и чакат да бъдат прочетени
public static class Net {
  class Req { public Queue<byte[]> q = new Queue<byte[]>(); public int off; public bool bad; }
  static readonly Dictionary<int, Req> r = new Dictionary<int, Req>(); static int n;
  public static int Open(string id, int i, long at) { int k; lock (r) { k = ++n; r[k] = new Req(); } Say.W("G " + k + " " + id + " " + i + " " + at); return k; }
  public static void Data(int k, byte[] b) { lock (r) { Req q; if (r.TryGetValue(k, out q)) { q.q.Enqueue(b); Monitor.PulseAll(r); } } }
  public static void Bad(int k) { lock (r) { Req q; if (r.TryGetValue(k, out q)) { q.bad = true; Monitor.PulseAll(r); } } }
  public static void Close(int k) { bool had; lock (r) { had = r.Remove(k); Monitor.PulseAll(r); } if (had) Say.W("C " + k); }
  public static void CloseAll() { int[] a; lock (r) { a = new int[r.Count]; r.Keys.CopyTo(a, 0); } foreach (int k in a) Close(k); }
  public static int Take(int k, byte[] to, int at, int max) {
    lock (r) { Req q; for (;;) { if (!r.TryGetValue(k, out q)) return -1; if (q.q.Count > 0) break; if (q.bad || !Monitor.Wait(r, 30000)) return -1; }
      byte[] b = q.q.Peek(); int c = Math.Min(max, b.Length - q.off); Buffer.BlockCopy(b, q.off, to, at, c); q.off += c; if (q.off >= b.Length) { q.q.Dequeue(); q.off = 0; } return c; }
  }
}
[ClassInterface(ClassInterfaceType.None)]
public class Body : IStream {
  readonly string id; readonly int i; readonly long size; long pos, told; int k;
  public Body(string id, int i, long size) { this.id = id; this.i = i; this.size = size; }
  ~Body() { if (k != 0) Net.Close(k); }
  public void Read(byte[] to, int cb, IntPtr got) {
    int c = 0; cb = (int)Math.Min(cb, size - pos);
    while (c < cb) {
      if (k == 0) { k = Net.Open(id, i, pos); told = pos; start = pos; }
      int x = Net.Take(k, to, c, cb - c); if (x < 0) { Net.Close(k); k = 0; throw new COMException("read", unchecked((int)0x8003001E)); }
      c += x; pos += x; if (pos - told >= 1048576) { told = pos; Say.W("P " + k + " " + (pos - start)); }
    }
    if (pos >= size && k != 0) { Net.Close(k); k = 0; }
    if (got != IntPtr.Zero) Marshal.WriteInt32(got, c);
  }
  long start;
  public void Seek(long o, int from, IntPtr now) { long p = from == 0 ? o : from == 1 ? pos + o : size + o; if (p < 0 || p > size) throw new COMException("seek", unchecked((int)0x80030019)); if (p != pos) { if (k != 0) { Net.Close(k); k = 0; } pos = p; } if (now != IntPtr.Zero) Marshal.WriteInt64(now, pos); }
  public void Stat(out System.Runtime.InteropServices.ComTypes.STATSTG s, int f) { s = new System.Runtime.InteropServices.ComTypes.STATSTG(); s.type = 2; s.cbSize = size; }
  public void Clone(out IStream s) { throw new NotImplementedException(); } public void Commit(int f) { } public void CopyTo(IStream s, long c, IntPtr r, IntPtr w) { throw new NotImplementedException(); } public void LockRegion(long o, long c, int t) { } public void Revert() { } public void SetSize(long s) { throw new NotImplementedException(); } public void UnlockRegion(long o, long c, int t) { } public void Write(byte[] b, int c, IntPtr w) { throw new NotImplementedException(); }
}
[ClassInterface(ClassInterfaceType.None)]
public class Files : System.Runtime.InteropServices.ComTypes.IDataObject, IAsyncCap {
  const int BadFormat = unchecked((int)0x80040064); readonly string id; readonly List<Item> l; int busy, mode = 1;
  public Files(string id, List<Item> l) { this.id = id; this.l = l; }
  static FORMATETC F(uint cf, TYMED t) { FORMATETC f = new FORMATETC(); f.cfFormat = unchecked((short)cf); f.dwAspect = DVASPECT.DVASPECT_CONTENT; f.lindex = -1; f.tymed = t; return f; }
  static IntPtr Mem(byte[] b) { IntPtr h = Marshal.AllocHGlobal(b.Length); Marshal.Copy(b, 0, h, b.Length); return h; }
  byte[] List() {
    MemoryStream s = new MemoryStream(4 + l.Count * 592); BinaryWriter w = new BinaryWriter(s); w.Write(l.Count);
    foreach (Item x in l) {
      long t = x.m > 0 ? DateTimeOffset.FromUnixTimeMilliseconds(x.m).ToFileTime() : 0;
      w.Write(0x80000000u | 0x4000u | 4u | (t > 0 ? 0x20u : 0u) | (x.d ? 0u : 0x40u)); w.Write(new byte[32]); w.Write(x.d ? 0x10u : 0x80u); w.Write(0L); w.Write(0L); w.Write(t); w.Write((uint)(x.s >> 32)); w.Write((uint)(x.s & 0xffffffff));
      byte[] p = new byte[520]; Encoding.Unicode.GetBytes(x.p, 0, x.p.Length, p, 0); w.Write(p);
    }
    return s.ToArray();
  }
  public void GetData(ref FORMATETC f, out STGMEDIUM m) {
    m = new STGMEDIUM(); uint cf = unchecked((ushort)f.cfFormat);
    if (cf == N.Body && (f.tymed & TYMED.TYMED_ISTREAM) != 0 && f.lindex >= 0 && f.lindex < l.Count && !l[f.lindex].d) { m.tymed = TYMED.TYMED_ISTREAM; m.unionmember = Marshal.GetComInterfaceForObject(new Body(id, f.lindex, l[f.lindex].s), typeof(IStream)); return; }
    if ((f.tymed & TYMED.TYMED_HGLOBAL) == 0) Marshal.ThrowExceptionForHR(BadFormat);
    byte[] b = cf == N.Desc ? List() : cf == N.Drop ? new byte[] { 1, 0, 0, 0 } : cf == N.Own || cf == N.Secret ? new byte[] { 1, 0, 0, 0 } : null; if (b == null) Marshal.ThrowExceptionForHR(BadFormat);
    m.tymed = TYMED.TYMED_HGLOBAL; m.unionmember = Mem(b);
  }
  public void GetDataHere(ref FORMATETC f, ref STGMEDIUM m) { Marshal.ThrowExceptionForHR(BadFormat); }
  public int QueryGetData(ref FORMATETC f) { uint cf = unchecked((ushort)f.cfFormat); return cf == N.Body ? ((f.tymed & TYMED.TYMED_ISTREAM) != 0 ? 0 : BadFormat) : (cf == N.Desc || cf == N.Drop || cf == N.Own || cf == N.Secret) && (f.tymed & TYMED.TYMED_HGLOBAL) != 0 ? 0 : BadFormat; }
  public int GetCanonicalFormatEtc(ref FORMATETC i, out FORMATETC o) { o = i; return 0x00040130; }
  public void SetData(ref FORMATETC f, ref STGMEDIUM m, bool release) { if (release) N.ReleaseStgMedium(ref m); }
  public IEnumFORMATETC EnumFormatEtc(DATADIR d) { if (d != DATADIR.DATADIR_GET) throw new NotImplementedException(); FORMATETC[] a = { F(N.Desc, TYMED.TYMED_HGLOBAL), F(N.Body, TYMED.TYMED_ISTREAM), F(N.Drop, TYMED.TYMED_HGLOBAL), F(N.Own, TYMED.TYMED_HGLOBAL), F(N.Secret, TYMED.TYMED_HGLOBAL) }; IEnumFORMATETC e; Marshal.ThrowExceptionForHR(N.SHCreateStdEnumFmtEtc((uint)a.Length, a, out e)); return e; }
  public int DAdvise(ref FORMATETC f, ADVF a, IAdviseSink s, out int c) { c = 0; return unchecked((int)0x80040003); } public void DUnadvise(int c) { Marshal.ThrowExceptionForHR(unchecked((int)0x80040003)); } public int EnumDAdvise(out IEnumSTATDATA e) { e = null; return unchecked((int)0x80040003); }
  public void SetAsyncMode(int on) { mode = on; } public void GetAsyncMode(out int on) { on = mode != 0 ? 1 : 0; } public void StartOperation(IntPtr b) { busy = 1; } public void InOperation(out int on) { on = busy; } public void EndOperation(int hr, IntPtr b, uint e) { busy = 0; Net.CloseAll(); }
}
public class Win : NativeWindow {
  readonly Queue<Action> q = new Queue<Action>(); readonly System.Windows.Forms.Timer wait = new System.Windows.Forms.Timer(); Files mine; int tries;
  public Win() { CreateParams c = new CreateParams(); c.Parent = new IntPtr(-3); CreateHandle(c); wait.Interval = 150; wait.Tick += delegate { wait.Stop(); Look(); }; N.AddClipboardFormatListener(Handle); }
  public void Do(Action a) { lock (q) q.Enqueue(a); N.PostMessage(Handle, 0x8001, IntPtr.Zero, IntPtr.Zero); }
  protected override void WndProc(ref Message m) {
    if (m.Msg == 0x031D) { tries = 0; wait.Stop(); wait.Start(); }      // програмата още допълва буфера → малко изчакване
    else if (m.Msg == 0x8001) { for (;;) { Action a; lock (q) { if (q.Count == 0) break; a = q.Dequeue(); } try { a(); } catch { } } return; }
    base.WndProc(ref m);
  }
  static string B(string s) { return Convert.ToBase64String(Encoding.UTF8.GetBytes(s)); }
  void Look() {
    if (N.IsClipboardFormatAvailable(N.Own) || N.IsClipboardFormatAvailable(N.Secret)) return;      // нашите файлове и тайните на програмите за пароли
    try {
      if (N.IsClipboardFormatAvailable(15)) { string[] a = new string[Clipboard.GetFileDropList().Count]; Clipboard.GetFileDropList().CopyTo(a, 0); if (a.Length > 0) Say.W("F " + B(string.Join("\n", a))); }
      else if (N.IsClipboardFormatAvailable(13)) { string t = Clipboard.GetText(TextDataFormat.UnicodeText); if (t.Length > 60000) Say.W("B"); else if (t.Length > 0) Say.W("T " + B(t)); }
    } catch (ExternalException) { if (++tries < 5) wait.Start(); }
  }
  public void Offer(string s) {
    string[] a = s.Split('\n'); List<Item> l = new List<Item>(); for (int i = 1; i < a.Length; i++) { string[] p = a[i].Split(new[] { ' ' }, 4); Item x = new Item(); x.d = p[0] == "1"; x.s = long.Parse(p[1]); x.m = long.Parse(p[2]); x.p = p[3]; l.Add(x); }
    Files f = new Files(a[0], l); int hr = -1; for (int i = 0; i < 10 && hr != 0; i++) { hr = N.OleSetClipboard(f); if (hr != 0) Thread.Sleep(50); } if (hr == 0) mine = f; Say.W((hr == 0 ? "O " : "X ") + a[0]);
  }
  // Текстът от отсреща носи нашия знак, затова не се връща обратно
  public void Text(string t) { DataObject d = new DataObject(); d.SetText(t, TextDataFormat.UnicodeText); d.SetData("PupikesDeskClip", new MemoryStream(new byte[] { 1, 0, 0, 0 })); bool ok = false; try { Clipboard.SetDataObject(d, true, 10, 50); ok = true; } catch (ExternalException) { } mine = null; Say.W((ok ? "O " : "X ") + "text"); }
  public void Clear() { if (mine != null && N.OleIsCurrentClipboard(mine) == 0) N.OleSetClipboard(null); mine = null; }
}
public static class App {
  static bool Full(Stream s, byte[] b) { int n = 0; while (n < b.Length) { int c = s.Read(b, n, b.Length - n); if (c <= 0) return false; n += c; } return true; }
  public static void Run() {
    Thread t = new Thread(delegate() {
      Application.OleRequired(); Win w = new Win(); Say.W("R");
      Thread i = new Thread(delegate() {
        Stream s = Console.OpenStandardInput(); byte[] h = new byte[5];
        while (Full(s, h)) { byte[] b = new byte[BitConverter.ToInt32(h, 1)]; if (!Full(s, b)) break; if (h[0] == 2) { string x = Encoding.UTF8.GetString(b); w.Do(delegate { w.Offer(x); }); } else if (h[0] == 3) { byte[] d = new byte[b.Length - 4]; Buffer.BlockCopy(b, 4, d, 0, d.Length); Net.Data(BitConverter.ToInt32(b, 0), d); } else if (h[0] == 5) { string x = Encoding.UTF8.GetString(b); w.Do(delegate { w.Text(x); }); } else if (h[0] == 4) Net.Bad(BitConverter.ToInt32(b, 0)); }
        Net.CloseAll(); w.Do(delegate { w.Clear(); Application.ExitThread(); }); Thread.Sleep(1500); Environment.Exit(0);      // Pupikes-Desk свърши или връзката прекъсна
      }); i.IsBackground = true; i.Start(); Application.Run();
    }); t.SetApartmentState(ApartmentState.STA); t.Start(); t.Join();
  }
}
}
