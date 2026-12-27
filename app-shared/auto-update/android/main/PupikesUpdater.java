// Version: 1.0253
// Автоматичен ъпдейт — обща част за ВСИЧКИ Android приложения (вкарва се от deploy-scripts/inject-updater.mjs).
//   • издание за pupikes.app: има клас UpdateInstaller → сам тегли, проверява и инсталира;
//   • издание за магазин: няма го → само проверява и отваря страницата си в магазина.
// Екранът е update-ui.js (вкарва се във всяка заредена страница); говори с този клас през window.PupikesUpdater.
package com.pupikes.update;

import android.app.Activity;
import android.app.Application;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONObject;

public class PupikesUpdater {
  /** Частта, която я има само в изданието за pupikes.app. */
  public interface Backend {
    void schedule(Context c);
    /** Тегли и проверява. Връща версията, ако е готова за инсталиране. Хвърля при грешка. */
    void download(Context c, JSONObject entry) throws Exception;
    void install(Context c);
  }

  static String SITE = "https://pupikes.app/";
  static final Object LOCK = new Object();
  // Състояние за екрана (в рамките на процеса); „готов файл" се пази и в prefs.
  static volatile String status = "idle";     // idle | checking | downloading | latest | ready | store | installing | error
  static volatile int progress = 0;
  static volatile String latest = "";
  static volatile int visible = 0;            // видими екрани на приложението
  static volatile long hiddenSince = 0;
  static volatile boolean running = false;
  private static boolean hooked = false;

  private final Context ctx;
  private final Activity activity;

  private PupikesUpdater(Activity a) { activity = a; ctx = a.getApplicationContext(); }

  static SharedPreferences prefs(Context c) { return c.getSharedPreferences("pupikes_update", Context.MODE_PRIVATE); }
  static final String MANAGER = "com.daigroup.pupikesmanager";
  private static volatile String managed = null;
  private static volatile long managedAt = 0;
  /** Докато Pupikes-Manager е на телефона, честотата се избира само в него и важи за всички. null = няма го. */
  static String managedMode(Context c) {
    if (MANAGER.equals(c.getPackageName()) || backend() == null) return null;
    long now = android.os.SystemClock.elapsedRealtime();
    if (managedAt != 0 && now - managedAt < 10000) return managed;
    String m = null;
    try {
      android.content.pm.ProviderInfo p = c.getPackageManager().resolveContentProvider(MANAGER + ".updates", 0);
      if (p != null && MANAGER.equals(p.packageName))
        try (android.database.Cursor q = c.getContentResolver().query(Uri.parse("content://" + MANAGER + ".updates/mode"), null, null, null, null)) {
          if (q != null && q.moveToFirst()) m = UpdateSchedule.clean(q.getString(0));
        }
    } catch (Throwable e) {}
    managed = m; managedAt = now;
    return m;
  }
  /** Настройката, която важи в момента. */
  public static String mode(Context c) {
    String m = managedMode(c);
    return m != null ? m : UpdateSchedule.clean(prefs(c).getString("mode", "half"));
  }

  static Backend backend() {
    try { return (Backend) Class.forName("com.pupikes.update.UpdateInstaller").getDeclaredConstructor().newInstance(); }
    catch (Throwable e) { return null; }
  }

  static PackageInfo self(Context c) {
    try { return c.getPackageManager().getPackageInfo(c.getPackageName(), 0); }
    catch (Exception e) { PackageInfo p = new PackageInfo(); p.versionName = "0"; return p; }
  }
  @SuppressWarnings("deprecation")
  static long code(PackageInfo p) { return android.os.Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode; }

  /** Вика се от MainActivity.onCreate. Никога не бива да събори приложението. */
  public static void attach(final BridgeActivity a) {
    try {
      final PupikesUpdater u = new PupikesUpdater(a);
      hookLifecycle(a.getApplication());
      init(u.ctx);
      a.getBridge().getWebView().addJavascriptInterface(u, "PupikesUpdater");
      final String ui = asset(a, "pupikes-update.js");
      a.getBridge().addWebViewListener(new WebViewListener() {
        @Override public void onPageLoaded(WebView w) { try { w.evaluateJavascript(ui, null); } catch (Throwable e) {} }
      });
    } catch (Throwable e) {}
    // бутоните „Изтегли Pupikes-Manager/Tools" — само в изданието за pupikes.app
    try { Class.forName("com.pupikes.update.AppGet").getMethod("attach", BridgeActivity.class).invoke(null, a); } catch (Throwable e) {}
  }

  /** Първо пускане: броим от сега. След инсталиран ъпдейт: чистим остатъците. */
  static void init(Context c) {
    restore(c);
    Backend b = backend();
    if (b != null) b.schedule(c);
  }
  static void restore(Context c) {
    SharedPreferences p = prefs(c);
    if (!p.contains("lastCheck")) p.edit().putLong("lastCheck", System.currentTimeMillis()).apply();
    if (p.contains("readyCode")) {
      if (p.getLong("readyCode", 0) <= code(self(c))) { clearReady(c); }
      else { latest = p.getString("readyVersion", ""); status = "ready"; }
    }
  }

  static void clearReady(Context c) {
    prefs(c).edit().remove("readyCode").remove("readyVersion").remove("readyFile").remove("needsTap").apply();
    try { java.io.File[] fs = dir(c).listFiles(); if (fs != null) for (java.io.File f : fs) f.delete(); } catch (Exception e) {}
    if ("ready".equals(status) || "installing".equals(status)) status = "idle";
  }
  static java.io.File dir(Context c) { java.io.File d = new java.io.File(c.getFilesDir(), "pupikes-update"); d.mkdirs(); return d; }

  private static void hookLifecycle(Application app) {
    if (hooked) return;
    hooked = true;
    app.registerActivityLifecycleCallbacks(new Application.ActivityLifecycleCallbacks() {
      public void onActivityStarted(Activity a) { visible++; checkIfDue(a.getApplicationContext()); }
      public void onActivityStopped(Activity a) { visible = Math.max(0, visible - 1); if (visible == 0) hiddenSince = System.currentTimeMillis(); }
      public void onActivityCreated(Activity a, Bundle b) {}
      public void onActivityResumed(Activity a) {}
      public void onActivityPaused(Activity a) {}
      public void onActivitySaveInstanceState(Activity a, Bundle b) {}
      public void onActivityDestroyed(Activity a) {}
    });
  }

  static boolean due(Context c) {
    return UpdateSchedule.isDue(mode(c), prefs(c).getLong("lastCheck", 0), System.currentTimeMillis(), TimeZone.getDefault());
  }
  static void checkIfDue(final Context c) {
    if (running || "ready".equals(status) || !due(c)) return;
    new Thread(() -> runCheck(c)).start();
  }

  /** Проверка (и теглене в изданието за сайта). Връща false само при грешка — тогава опитваме пак. */
  static boolean runCheck(Context c) {
    synchronized (LOCK) { if (running) return true; running = true; }
    try {
      status = "checking"; progress = 0;
      savePromo(c);
      String pkg = c.getPackageName(), have = self(c).versionName;
      Backend b = backend();
      if (b == null) {
        latest = storeVersion(pkg);
        status = !latest.isEmpty() && UpdateSchedule.isNewer(latest, have) ? "store" : "latest";
      } else {
        JSONObject all = new JSONObject(get(SITE + "updates.json?t=" + System.currentTimeMillis())).optJSONObject("android");
        JSONObject e = all == null ? null : all.optJSONObject(pkg);
        if (e == null || !UpdateSchedule.isNewer(e.optString("version"), have) || e.optLong("code") <= code(self(c))) status = "latest";
        else {
          latest = e.optString("version");
          if (!prefs(c).contains("readyCode") || prefs(c).getLong("readyCode", 0) != e.optLong("code")) {
            status = "downloading";
            b.download(c, e);
          }
          status = "ready";
        }
      }
      prefs(c).edit().putLong("lastCheck", System.currentTimeMillis()).apply();
      return true;
    } catch (Throwable t) {
      status = "error";
      return false;
    } finally { running = false; }
  }

  /** Публикуваната версия: RuStore — от страницата на приложението; Huawei — от нашия списък („store" в updates.json). */
  private static String storeVersion(String pkg) throws Exception {
    if (pkg.endsWith(".rustore")) {
      String page;
      try { page = get("https://www.rustore.ru/catalog/app/" + pkg); }
      catch (java.io.FileNotFoundException e) { return ""; }      // още не е публикувано
      Matcher m = Pattern.compile("(?:softwareVersion|versionName)\\\\?\"\\s*:\\s*\\\\?\"([0-9][0-9.]*)").matcher(page);
      return m.find() ? m.group(1) : "";
    }
    JSONObject s = new JSONObject(get(SITE + "updates.json?t=" + System.currentTimeMillis())).optJSONObject("store");
    return s == null ? "" : s.optString(pkg, "");
  }

  /** Списъкът „Още от Pupikes" (лапата) с цените — обновява се веднъж на ден, и без нова версия. */
  private static void savePromo(Context c) {
    long ago = System.currentTimeMillis() - prefs(c).getLong("promoAt", 0);
    if (ago >= 0 && ago < 86400000L) return;                     // голям е (300 KB) → не на всеки половин час
    try {
      String s = get(SITE + "promo.json?t=" + System.currentTimeMillis());
      if (new JSONObject(s).getJSONArray("apps").length() == 0) return;
      java.io.File f = new java.io.File(c.getFilesDir(), "pupikes-promo.json"), t = new java.io.File(f.getPath() + ".tmp");
      try (java.io.FileOutputStream o = new java.io.FileOutputStream(t)) { o.write(s.getBytes("UTF-8")); }
      if (t.renameTo(f)) prefs(c).edit().putLong("promoAt", System.currentTimeMillis()).apply();
    } catch (Exception e) {}
  }

  static HttpURLConnection open(String url) throws Exception {
    HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
    h.setConnectTimeout(20000); h.setReadTimeout(60000); h.setUseCaches(false);
    h.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android) PupikesUpdater");
    return h;
  }
  static String get(String url) throws Exception {
    HttpURLConnection h = open(url);
    try {
      int rc = h.getResponseCode();
      if (rc == 404) throw new java.io.FileNotFoundException(url);
      if (rc != 200) throw new java.io.IOException("HTTP " + rc);
      return read(h.getInputStream(), 4 << 20);
    } finally { h.disconnect(); }
  }
  private static String read(InputStream in, int max) throws Exception {
    try {
      ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] buf = new byte[16384]; int n;
      while ((n = in.read(buf)) > 0) { o.write(buf, 0, n); if (o.size() > max) throw new java.io.IOException("too big"); }
      return o.toString("UTF-8");
    } finally { in.close(); }
  }
  static String asset(Context c, String name) throws Exception { return read(c.getAssets().open(name), 1 << 20); }

  // ── window.PupikesUpdater ──
  @JavascriptInterface public String info() {
    try {
      long now = System.currentTimeMillis();
      return new JSONObject()
        .put("mode", mode(ctx)).put("managed", managedMode(ctx) != null).put("global", MANAGER.equals(ctx.getPackageName())).put("edition", backend() == null ? "store" : "site")
        .put("version", self(ctx).versionName).put("latest", latest)
        .put("status", status).put("progress", progress)
        .put("next", UpdateSchedule.next(mode(ctx), now, TimeZone.getDefault())).toString();
    } catch (Exception e) { return "{}"; }
  }
  @JavascriptInterface public String promo() {
    try { return read(new java.io.FileInputStream(new java.io.File(ctx.getFilesDir(), "pupikes-promo.json")), 4 << 20); }
    catch (Exception e) { return ""; }
  }
  @JavascriptInterface public void setMode(String m) {
    if (managedMode(ctx) != null) return;
    prefs(ctx).edit().putString("mode", UpdateSchedule.clean(m)).apply();
    Backend b = backend();
    if (b != null) b.schedule(ctx);
  }
  /** Проверка по график — екранът я вика периодично, за да хване 3:00 и при отворено приложение. */
  @JavascriptInterface public void tick() { checkIfDue(ctx); }
  @JavascriptInterface public void check() { new Thread(() -> runCheck(ctx)).start(); }
  @JavascriptInterface public void install() {
    Backend b = backend();
    if (b != null) new Thread(() -> b.install(ctx)).start(); else openStore();
  }
  private void openStore() {
    String pkg = ctx.getPackageName();
    String[] urls = pkg.endsWith(".rustore")
      ? new String[]{ "https://www.rustore.ru/catalog/app/" + pkg }
      : new String[]{ "appmarket://details?id=" + pkg, "https://appgallery.huawei.com/" };
    for (String u : urls) {
      try { activity.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(u)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return; }
      catch (Exception e) {}
    }
  }
}
