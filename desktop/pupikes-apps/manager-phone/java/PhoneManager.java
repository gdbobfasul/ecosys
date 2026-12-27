// Version: 1.0253
// Pupikes-Manager на телефона: слага програмите, които носи в себе си (assets/apps), и ги отваря. Нищо не се тегли.
// Android винаги пита човека за всяко инсталиране — тихо инсталиране като на компютъра на телефон няма.
package com.pupikes.manager;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import com.getcapacitor.BridgeActivity;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayDeque;
import org.json.JSONArray;
import org.json.JSONObject;

public class PhoneManager {
  static final String STATUS = "com.pupikes.manager.INSTALL_STATUS";
  static PhoneManager now;                       // отвореният екран (получателят на резултата говори с него)
  private final BridgeActivity a;
  private final JSONArray apps;
  private final Handler ui = new Handler(Looper.getMainLooper());
  private final ArrayDeque<String> line = new ArrayDeque<>();   // чакащи инсталиране, една по една
  String current = null;                          // коя се инсталира сега
  private String afterAllow = null;
  private int session = -1;
  private boolean asking = false;
  private final Runnable giveUp = () -> { if (current != null) finish(current, "install"); };

  private PhoneManager(BridgeActivity a, JSONArray apps) { this.a = a; this.apps = apps; }

  public static void attach(BridgeActivity a) {
    try {
      java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream(); byte[] b = new byte[8192]; int n;
      try (InputStream in = a.getAssets().open("apps.json")) { while ((n = in.read(b)) > 0) o.write(b, 0, n); }
      now = new PhoneManager(a, new JSONArray(o.toString("UTF-8")));
      a.getBridge().getWebView().addJavascriptInterface(now, "PhoneManager");
    } catch (Throwable e) { android.util.Log.e("PhoneManager", "attach", e); }
  }

  private JSONObject app(String id) {
    for (int i = 0; i < apps.length(); i++) if (apps.optJSONObject(i).optString("id").equals(id)) return apps.optJSONObject(i);
    return null;
  }
  /** Инсталираният пакет: изданието от чантата или това от другия магазин. */
  private String installed(JSONObject x) {
    JSONArray p = x.optJSONArray("pkgs");
    for (int i = 0; p != null && i < p.length(); i++)
      try { a.getPackageManager().getPackageInfo(p.optString(i), 0); return p.optString(i); } catch (PackageManager.NameNotFoundException e) {}
    return null;
  }
  /** Версията на бутона: инсталираната; няма ли → тази в чантата (за програмите само за компютър — празно). */
  private String version(JSONObject x) {
    String p = installed(x);
    try { if (p != null) return String.valueOf(a.getPackageManager().getPackageInfo(p, 0).versionName); } catch (PackageManager.NameNotFoundException e) {}
    return x.optString("version", "");
  }
  private boolean allowed() { return Build.VERSION.SDK_INT < 26 || a.getPackageManager().canRequestPackageInstalls(); }
  private SharedPreferences prefs() { return a.getSharedPreferences("manager", Context.MODE_PRIVATE); }

  @JavascriptInterface public String list() {
    try {
      JSONArray out = new JSONArray();
      for (int i = 0; i < apps.length(); i++) {
        JSONObject x = apps.getJSONObject(i);
        out.put(new JSONObject().put("id", x.get("id")).put("name", x.get("name")).put("icon", x.get("icon"))
          .put("pc", !x.has("file")).put("version", version(x)).put("ready", installed(x) != null).put("asked", prefs().getBoolean("asked:" + x.get("id"), false)));
      }
      return new JSONObject().put("version", a.getPackageManager().getPackageInfo(a.getPackageName(), 0).versionName).put("allowed", allowed()).put("lang", java.util.Locale.getDefault().getLanguage()).put("apps", out).toString();
    } catch (Exception e) { return "{\"apps\":[]}"; }
  }
  /** Екранът на Android „Разреши инсталиране от това приложение". Отговорът идва с „allow". */
  @JavascriptInterface public void allow() { ui.post(() -> { afterAllow = ""; openAllow(); }); }

  @JavascriptInterface public void open(String id) {
    ui.post(() -> {
      JSONObject x = app(id); if (x == null || !x.has("file")) return;
      String pkg = installed(x);
      if (pkg == null) { install(id); return; }
      Intent i = a.getPackageManager().getLaunchIntentForPackage(pkg);
      try { a.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); tell(id, "opened", null); }
      catch (Throwable e) { tell(id, "error", "launch"); }
    });
  }
  @JavascriptInterface public void add(String id) { ui.post(() -> install(id)); }

  private void install(String id) {
    if (id.equals(current) || line.contains(id)) return;
    if (!allowed()) { afterAllow = id; openAllow(); return; }
    line.add(id); tell(id, "wait", null); next();
  }
  private void openAllow() {
    if (allowed()) { resumed(); return; }
    try { a.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + a.getPackageName()))); }
    catch (Throwable e) { try { a.startActivity(new Intent(Settings.ACTION_SECURITY_SETTINGS)); } catch (Throwable x) {} }
  }

  private void next() {
    if (current != null) return;
    final String id = line.poll(); if (id == null) return;
    final JSONObject x = app(id); current = id;
    if (installed(x) != null) { finish(id, null); return; }
    tell(id, "install", null);
    new Thread(() -> {
      PackageInstaller pi = a.getPackageManager().getPackageInstaller(); int s = -1;
      try {
        for (PackageInstaller.SessionInfo old : pi.getMySessions())
          if (!a.getPackageName().equals(old.getAppPackageName())) try { pi.abandonSession(old.getSessionId()); } catch (Exception e) {}
        PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        p.setAppPackageName(x.optJSONArray("pkgs").optString(0));
        s = pi.createSession(p); session = s;
        try (PackageInstaller.Session w = pi.openSession(s)) {
          try (InputStream in = a.getAssets().open("apps/" + x.optString("file")); OutputStream o = w.openWrite("app", 0, -1)) {
            byte[] b = new byte[65536]; int n;
            while ((n = in.read(b)) > 0) o.write(b, 0, n);
            w.fsync(o);
          }
          int f = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
          w.commit(PendingIntent.getBroadcast(a, s, new Intent(a, Receiver.class).setAction(STATUS).putExtra("app", id), f).getIntentSender());
        }
      } catch (Throwable e) {
        if (s >= 0) try { pi.abandonSession(s); } catch (Throwable y) {}
        ui.post(() -> { if (id.equals(current)) finish(id, "install"); });
      }
    }).start();
  }
  private void finish(String id, String error) {
    ui.removeCallbacks(giveUp); asking = false; session = -1; current = null;
    prefs().edit().putBoolean("asked:" + id, true).apply();     // отказаното не се предлага само при всяко пускане; бутонът остава
    tell(id, error == null ? "done" : "error", error);
    next();
  }

  public static void back() { if (now != null) now.resumed(); }
  /** Връщане в Manager: от екрана за разрешението, от въпроса на Android или от друга програма. */
  public void resumed() {
    ui.post(() -> {
      if (afterAllow != null) {
        String id = afterAllow; afterAllow = null; boolean ok = allowed();
        tell("", ok ? "allowed" : "denied", null);
        if (!id.isEmpty()) { if (ok) install(id); else tell(id, "error", "perm"); }
      } else tell("", "refresh", null);
      // Въпросът е затворен без отговор (бутон „Начало") → Android не казва нищо; не чакаме вечно.
      if (asking) { ui.removeCallbacks(giveUp); ui.postDelayed(giveUp, 45000); }
    });
  }

  void result(String id, int st, Intent ask) {
    if (!id.equals(current)) return;
    if (st == PackageInstaller.STATUS_PENDING_USER_ACTION && ask != null) {
      asking = true;
      try { a.startActivity(ask); } catch (Throwable e) { finish(id, "install"); }
    } else finish(id, st == PackageInstaller.STATUS_SUCCESS ? null : "install");
  }
  private void tell(String id, String step, String error) {
    try {
      String j = new JSONObject().put("id", id).put("step", step).put("error", error == null ? JSONObject.NULL : error).toString();
      a.getBridge().getWebView().evaluateJavascript("window.phoneState&&phoneState(" + j + ")", null);
    } catch (Throwable e) {}
  }

  public static class Receiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
      final PhoneManager m = now; if (m == null) return;
      final int st = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
      final Intent ask = i.getParcelableExtra(Intent.EXTRA_INTENT);
      final String id = String.valueOf(i.getStringExtra("app"));
      m.ui.post(() -> m.result(id, st, ask));
    }
  }
}
