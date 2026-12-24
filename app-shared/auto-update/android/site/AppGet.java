// Version: 1.0252
// „Изтегли Pupikes-Manager / Pupikes-Tools" на телефона (бутоните са в app-get-ui.js). САМО в изданията за pupikes.app —
// магазините не допускат приложение да слага други приложения, затова там този клас го няма и бутоните не се показват.
// Паролата я проверява сървърът и не се помни. Инсталирането винаги го потвърждава човекът (правило на Android).
package com.pupikes.update;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.security.MessageDigest;
import org.json.JSONArray;
import org.json.JSONObject;

public class AppGet {
  static final String DONE = "com.pupikes.update.GET_STATUS";
  static final String TOOLS = "com.pupikes.servicestoolkit.";
  private static volatile boolean busy = false;
  private static volatile int progress = 0;
  private static volatile JSONObject last = new JSONObject();
  private static final Handler ui = new Handler(Looper.getMainLooper());
  private final BridgeActivity a;
  private final String[] offers;

  private AppGet(BridgeActivity a, String[] offers) { this.a = a; this.offers = offers; }

  /** Какво предлага тази програма. */
  static String[] offers(String pkg) {
    if (PupikesUpdater.MANAGER.equals(pkg)) return new String[]{ "pupikes-tools" };
    if (pkg.startsWith(TOOLS)) return new String[]{ "pupikes-manager" };
    if (pkg.equals("com.daigroup.pupikessendto")) return new String[]{ "pupikes-manager", "pupikes-tools" };
    return new String[0];
  }
  static String[] packages(String id) {
    return "pupikes-manager".equals(id) ? new String[]{ PupikesUpdater.MANAGER } : new String[]{ TOOLS + "rustore", TOOLS + "hw" };
  }

  /** Вика се от PupikesUpdater.attach (през името на класа, защото в магазинното издание го няма). */
  public static void attach(BridgeActivity a) throws Exception {
    String[] o = offers(a.getPackageName()); if (o.length == 0) return;
    a.getBridge().getWebView().addJavascriptInterface(new AppGet(a, o), "PupikesGetNative");
    final String js = PupikesUpdater.asset(a, "pupikes-get.js");
    a.getBridge().addWebViewListener(new WebViewListener() {
      @Override public void onPageLoaded(WebView w) { w.evaluateJavascript(js, null); }
    });
  }

  static File file(Context c, String id) { File d = new File(c.getFilesDir(), "pupikes-get"); d.mkdirs(); return new File(d, id + ".apk"); }
  static String installed(Context c, String id) {
    for (String p : packages(id)) try { c.getPackageManager().getPackageInfo(p, 0); return p; } catch (Exception e) {}
    return null;
  }
  private boolean known(String id) { for (String o : offers) if (o.equals(id)) return true; return false; }
  private static JSONObject fail(String e) { try { return new JSONObject().put("error", e); } catch (Exception x) { return new JSONObject(); } }
  private static void end(JSONObject r) { last = r; busy = false; }

  @JavascriptInterface public String offers() {
    try {
      JSONArray l = new JSONArray();
      for (String o : offers) l.put(new JSONObject().put("id", o).put("have", installed(a, o) != null).put("ready", file(a, o).isFile()));
      return l.toString();
    } catch (Exception e) { return "[]"; }
  }
  @JavascriptInterface public String state() {
    try { return busy ? new JSONObject().put("busy", true).put("progress", progress).toString() : last.toString(); } catch (Exception e) { return "{}"; }
  }
  @JavascriptInterface public void open(String id) {
    String p = known(id) ? installed(a, id) : null; if (p == null) return;
    ui.post(() -> { try { a.startActivity(a.getPackageManager().getLaunchIntentForPackage(p).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Throwable e) {} });
  }
  @JavascriptInterface public void get(String id, String pass) {
    if (busy || !known(id)) return;
    busy = true; progress = 0; final Context c = a.getApplicationContext();
    new Thread(() -> end(download(c, id, pass))).start();
  }

  static JSONObject download(Context c, String id, String pass) {
    File out = file(c, id), part = new File(out.getPath() + ".part");
    HttpURLConnection h = null; boolean disk = false;
    try {
      h = PupikesUpdater.open(PupikesUpdater.SITE + "get/" + id + "-apk");
      h.setRequestProperty("Authorization", "Basic " + Base64.encodeToString(("manager:" + pass).getBytes("UTF-8"), Base64.NO_WRAP));
      int rc = h.getResponseCode();
      if (rc == 401) return fail("pass");
      if (rc == 404) return fail("none");
      if (rc != 200) return fail("net");
      JSONObject all = new JSONObject(PupikesUpdater.get(PupikesUpdater.SITE + "updates.json?t=" + System.currentTimeMillis())).optJSONObject("android");
      JSONObject want = all == null ? null : all.optJSONObject(packages(id)[0]);
      long size = want != null ? want.optLong("size") : h.getContentLength(), done = 0;
      MessageDigest md = MessageDigest.getInstance("SHA-256");
      try (InputStream in = h.getInputStream(); FileOutputStream o = new FileOutputStream(part)) {
        byte[] b = new byte[65536]; int n;
        while ((n = in.read(b)) > 0) {
          disk = true; o.write(b, 0, n); disk = false;
          md.update(b, 0, n); done += n; if (size > 0) progress = (int) Math.min(100, done * 100 / size);
        }
      }
      StringBuilder hex = new StringBuilder(); for (byte b : md.digest()) hex.append(String.format(java.util.Locale.ROOT, "%02x", b));
      out.delete();
      if ((want != null && !hex.toString().equalsIgnoreCase(want.optString("sha256"))) || !part.renameTo(out)) { part.delete(); return fail("net"); }
      // Чете се чак след преименуването: Android разчита само файл, който завършва на .apk
      PackageInfo p = c.getPackageManager().getPackageArchiveInfo(out.getPath(), 0);
      if (p == null || !packages(id)[0].equals(p.packageName)) { out.delete(); return fail("net"); }
      return new JSONObject().put("ok", true);
    } catch (Throwable e) { part.delete(); return fail(disk ? "disk" : "net"); }
    finally { if (h != null) h.disconnect(); }
  }

  @JavascriptInterface public void install(String id) {
    if (busy || !known(id)) return;
    final File f = file(a, id); final Context c = a.getApplicationContext();
    if (!f.isFile()) { try { last = new JSONObject().put("gone", true); } catch (Exception e) {} return; }
    busy = true; progress = 100;
    new Thread(() -> {
      PackageInstaller pi = c.getPackageManager().getPackageInstaller(); int s = -1;
      try {
        PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        p.setAppPackageName(packages(id)[0]);
        s = pi.createSession(p);
        try (PackageInstaller.Session w = pi.openSession(s)) {
          try (InputStream in = new FileInputStream(f); OutputStream o = w.openWrite("app", 0, f.length())) {
            byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n); w.fsync(o);
          }
          int fl = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
          w.commit(PendingIntent.getBroadcast(c, s, new Intent(c, UpdateReceiver.class).setAction(DONE).putExtra("app", id), fl).getIntentSender());
        }
        // Въпросът на Android може да бъде затворен без отговор → бутонът да не остане заключен.
        ui.postDelayed(() -> { if (busy) end(new JSONObject()); }, 180000);
      } catch (Throwable e) { if (s >= 0) try { pi.abandonSession(s); } catch (Throwable x) {} end(new JSONObject()); }
    }).start();
  }
  /** Отговорът на Android (от UpdateReceiver). */
  static void result(Context c, Intent i) {
    int st = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE); String id = String.valueOf(i.getStringExtra("app"));
    if (st == PackageInstaller.STATUS_PENDING_USER_ACTION) {
      Intent ask = i.getParcelableExtra(Intent.EXTRA_INTENT);
      try { c.startActivity(ask.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Throwable e) { end(new JSONObject()); }
      return;
    }
    boolean ok = st == PackageInstaller.STATUS_SUCCESS;
    if (ok) file(c, id).delete();
    try { end(ok ? new JSONObject().put("ok", true).put("have", true) : new JSONObject()); } catch (Exception e) {}
  }
}
