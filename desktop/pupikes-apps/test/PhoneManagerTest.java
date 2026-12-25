// Version: 1.0252
// Телефонният Pupikes-Manager в симулатор: истинският екран, истинската чанта с програми, без телефон.
package com.pupikes.manager;

import static org.junit.Assert.*;
import android.content.Intent;
import android.content.pm.*;
import android.net.Uri;
import android.os.Looper;
import com.daigroup.pupikesmanager.MainActivity;
import java.io.InputStream;
import org.json.*;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class PhoneManagerTest {
  MainActivity a; PhoneManager m;
  void idle() throws Exception { for (int i = 0; i < 25; i++) { Shadows.shadowOf(Looper.getMainLooper()).idle(); Thread.sleep(40); } }
  JSONObject app(String id) throws Exception { JSONArray l = new JSONObject(m.list()).getJSONArray("apps"); for (int i = 0; i < l.length(); i++) if (l.getJSONObject(i).getString("id").equals(id)) return l.getJSONObject(i); return null; }
  PackageInstaller pi() { return a.getPackageManager().getPackageInstaller(); }
  void answer(String id, int st, Intent ask) { new PhoneManager.Receiver().onReceive(a, new Intent().putExtra("app", id).putExtra(PackageInstaller.EXTRA_STATUS, st).putExtra(Intent.EXTRA_INTENT, ask)); }

  @Before public void up() {
    PackageInfo w = new PackageInfo(); w.packageName = "com.google.android.webview"; w.versionName = "120.0"; org.robolectric.shadows.ShadowWebView.setCurrentWebViewPackage(w);
    ActivityController<MainActivity> k = Robolectric.buildActivity(MainActivity.class).create().start().resume(); a = k.get(); m = PhoneManager.now;
    assertNotNull("екранът не тръгна", m);
  }
  @Test public void showsWhatWorksHere() throws Exception {
    assertEquals(9, new JSONObject(m.list()).getJSONArray("apps").length());
    for (String id : new String[]{ "pupikes-club-client-office", "pupikes-club-client-home", "pupikes-install-n-learn", "pupikes-organizer", "pupikes-ai" }) assertTrue(id, app(id).getBoolean("pc"));
    for (String id : new String[]{ "pupikes-sendto", "pupikes-desk", "pupikes-authenticator", "pupikes-chat" }) { assertFalse(id, app(id).getBoolean("pc")); assertFalse(app(id).getBoolean("ready")); }
  }
  @Test public void carriedFilesAreRealPrograms() throws Exception {
    JSONArray l; try (InputStream in = a.getAssets().open("apps.json")) { byte[] b = new byte[in.available()]; in.read(b); l = new JSONArray(new String(b, "UTF-8")); }
    int n = 0;
    for (int i = 0; i < l.length(); i++) { JSONObject x = l.getJSONObject(i); if (!x.has("file")) continue; n++;
      java.io.File f = new java.io.File(a.getCacheDir(), i + ".apk"); try (InputStream in = a.getAssets().open("apps/" + x.getString("file"))) { java.nio.file.Files.copy(in, f.toPath(), java.nio.file.StandardCopyOption.REPLACE_EXISTING); }
      assertEquals(x.getJSONArray("pkgs").getString(0), a.getPackageManager().getPackageArchiveInfo(f.getPath(), 0).packageName); }
    assertEquals(4, n);
  }
  @Test public void asksForPermissionFirst() throws Exception {
    Shadows.shadowOf(a.getPackageManager()).setCanRequestPackageInstalls(false);
    m.open("pupikes-sendto"); idle();
    Intent i = Shadows.shadowOf(a).getNextStartedActivity();
    assertEquals(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, i.getAction()); assertEquals("package:" + a.getPackageName(), i.getDataString()); assertEquals(0, pi().getMySessions().size());
    Shadows.shadowOf(a.getPackageManager()).setCanRequestPackageInstalls(true); PhoneManager.back(); idle();
    assertEquals("след разрешението продължава само", 1, pi().getMySessions().size());
  }
  @Test public void queueInstallsEachOnce() throws Exception {      // симулаторът сам отговаря „готово" на всяко инсталиране
    Shadows.shadowOf(a.getPackageManager()).setCanRequestPackageInstalls(true);
    m.add("pupikes-sendto"); m.add("pupikes-desk"); m.add("pupikes-desk"); idle();
    java.util.List<String> l = new java.util.ArrayList<>(); for (PackageInstaller.SessionInfo s : pi().getMySessions()) l.add(s.getAppPackageName());
    assertTrue("следващата тръгва сама " + l, app("pupikes-sendto").getBoolean("asked") && app("pupikes-desk").getBoolean("asked")); assertNull(m.current);
  }
  @Test public void askThenAnswer() throws Exception {
    m.current = "pupikes-sendto"; answer("pupikes-sendto", PackageInstaller.STATUS_PENDING_USER_ACTION, new Intent("ask")); idle();
    assertEquals("ask", Shadows.shadowOf(a).getNextStartedActivity().getAction()); assertEquals("pupikes-sendto", m.current);
    answer("pupikes-desk", PackageInstaller.STATUS_SUCCESS, null); idle(); assertEquals("чужд отговор не бърка реда", "pupikes-sendto", m.current);
    answer("pupikes-sendto", PackageInstaller.STATUS_FAILURE_ABORTED, null); idle();
    assertNull(m.current); assertTrue(app("pupikes-sendto").getBoolean("asked")); assertFalse(app("pupikes-sendto").getBoolean("ready"));
  }
  @Test public void readyProgramIsSeenAndOpened() throws Exception {
    PackageInfo p = new PackageInfo(); p.packageName = "com.pupikes.chat.hw"; p.applicationInfo = new ApplicationInfo(); p.applicationInfo.packageName = p.packageName;   // изданието от другия магазин също се брои
    org.robolectric.shadows.ShadowPackageManager s = Shadows.shadowOf(a.getPackageManager()); s.installPackage(p);
    android.content.ComponentName n = new android.content.ComponentName(p.packageName, "x.Main"); s.addActivityIfNotPresent(n);
    android.content.IntentFilter f = new android.content.IntentFilter(Intent.ACTION_MAIN); f.addCategory(Intent.CATEGORY_LAUNCHER); s.addIntentFilterForActivity(n, f);
    assertTrue(app("pupikes-chat").getBoolean("ready")); m.open("pupikes-chat"); idle();
    assertEquals(n, Shadows.shadowOf(a).getNextStartedActivity().getComponent());
  }
  @Test public void sharedUpdateSetting() {
    a.getSharedPreferences("pupikes_update", 0).edit().putString("mode", "weekly").commit();
    try (android.database.Cursor q = a.getContentResolver().query(Uri.parse("content://com.daigroup.pupikesmanager.updates/mode"), null, null, null, null)) { assertTrue(q.moveToFirst()); assertEquals("weekly", q.getString(0)); }
  }
}
