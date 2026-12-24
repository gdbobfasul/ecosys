// Version: 1.0252
// Бутоните с парола и общата настройка от Pupikes-Manager, в симулатор върху проекта на SendTo (run-android.ps1 -App private\pupikes-sendto -Private).
package com.pupikes.update;

import static org.junit.Assert.*;
import android.content.Context;
import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.pm.PackageInfo;
import android.content.pm.ProviderInfo;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.util.Base64;
import java.io.*;
import java.net.*;
import java.nio.file.*;
import java.security.MessageDigest;
import org.json.JSONObject;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class AppGetTest {
  static final byte[] APK = read(System.getProperty("pupikes.manager"));
  static byte[] read(String f) { try { return Files.readAllBytes(Paths.get(f)); } catch (Exception e) { throw new RuntimeException(e); } }
  Context c; ServerSocket srv; String sha; int files = 0; boolean there = true;

  @Before public void up() throws Exception {
    c = RuntimeEnvironment.getApplication();
    StringBuilder h = new StringBuilder(); for (byte b : MessageDigest.getInstance("SHA-256").digest(APK)) h.append(String.format("%02x", b)); sha = h.toString();
    srv = new ServerSocket(0);
    new Thread(() -> { while (!srv.isClosed()) try { Socket s = srv.accept(); new Thread(() -> { try (Socket x = s) { answer(x); } catch (Exception e) {} }).start(); } catch (Exception e) {} }).start();
    PupikesUpdater.SITE = "http://127.0.0.1:" + srv.getLocalPort() + "/";
  }
  @After public void down() throws Exception { srv.close(); }
  void answer(Socket s) throws Exception {
    BufferedReader in = new BufferedReader(new InputStreamReader(s.getInputStream())); String p = in.readLine().split(" ")[1], l, a = "";
    while ((l = in.readLine()) != null && !l.isEmpty()) if (l.startsWith("Authorization: ")) a = l.substring(15);
    String st = "200 OK"; byte[] b;
    if (p.startsWith("/updates.json")) b = ("{\"android\":{\"" + PupikesUpdater.MANAGER + "\":{\"sha256\":\"" + sha + "\",\"size\":" + APK.length + "}}}").getBytes();
    else if (!a.equals("Basic " + Base64.encodeToString("manager:test-pass-1".getBytes(), Base64.NO_WRAP))) { st = "401 No"; b = new byte[0]; }
    else if (!there || !p.equals("/get/pupikes-manager-apk")) { st = "404 No"; b = new byte[0]; }
    else { files++; b = APK; }
    s.getOutputStream().write(("HTTP/1.1 " + st + "\r\nConnection: close\r\nContent-Length: " + b.length + "\r\n\r\n").getBytes()); s.getOutputStream().write(b); s.getOutputStream().flush();
  }

  @Test public void wrongPasswordGetsNothing() {
    JSONObject r = AppGet.download(c, "pupikes-manager", "грешна");
    assertEquals("pass", r.optString("error")); assertEquals(0, files); assertFalse(AppGet.file(c, "pupikes-manager").exists());
  }
  @Test public void rightPasswordGetsTheFile() throws Exception {
    JSONObject r = AppGet.download(c, "pupikes-manager", "test-pass-1");
    assertTrue(r.toString(), r.optBoolean("ok")); assertArrayEquals(APK, Files.readAllBytes(AppGet.file(c, "pupikes-manager").toPath()));
  }
  @Test public void damagedFileIsRejected() {
    sha = sha.replace(sha.charAt(0), sha.charAt(0) == 'a' ? 'b' : 'a');
    assertEquals("net", AppGet.download(c, "pupikes-manager", "test-pass-1").optString("error")); assertFalse(AppGet.file(c, "pupikes-manager").exists());
  }
  @Test public void notUploadedYet() { there = false; assertEquals("none", AppGet.download(c, "pupikes-manager", "test-pass-1").optString("error")); }
  @Test public void offersPerProgram() {
    assertArrayEquals(new String[]{ "pupikes-manager", "pupikes-tools" }, AppGet.offers("com.daigroup.pupikessendto"));
    assertArrayEquals(new String[]{ "pupikes-tools" }, AppGet.offers(PupikesUpdater.MANAGER));
    assertArrayEquals(new String[]{ "pupikes-manager" }, AppGet.offers("com.pupikes.servicestoolkit.rustore"));
    assertEquals(0, AppGet.offers("com.pupikes.chat.hw").length);
    assertNull(AppGet.installed(c, "pupikes-tools"));
    PackageInfo p = new PackageInfo(); p.packageName = "com.pupikes.servicestoolkit.hw"; Shadows.shadowOf(c.getPackageManager()).installPackage(p);
    assertEquals("com.pupikes.servicestoolkit.hw", AppGet.installed(c, "pupikes-tools"));
  }

  public static class Mode extends ContentProvider {
    static String mode = "weekly";
    @Override public boolean onCreate() { return true; }
    @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) { MatrixCursor m = new MatrixCursor(new String[]{ "mode" }); m.addRow(new Object[]{ mode }); return m; }
    @Override public String getType(Uri u) { return null; }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
  }
  @Test public void managerSettingRules() {
    PupikesUpdater.prefs(c).edit().putString("mode", "monthly").apply();
    assertNull(PupikesUpdater.managedMode(c)); assertEquals("monthly", PupikesUpdater.mode(c));
    ProviderInfo i = new ProviderInfo(); i.packageName = PupikesUpdater.MANAGER; i.name = Mode.class.getName(); i.authority = PupikesUpdater.MANAGER + ".updates";
    Shadows.shadowOf(c.getPackageManager()).addOrUpdateProvider(i); Robolectric.buildContentProvider(Mode.class).create(i);
    android.os.SystemClock.sleep(11000);
    assertEquals("weekly", PupikesUpdater.mode(c));
    Mode.mode = "off"; android.os.SystemClock.sleep(11000);
    assertEquals("off", PupikesUpdater.mode(c)); assertFalse(PupikesUpdater.due(c));
    new UpdateInstaller().schedule(c);   // пак ще погледне утре, за да усети, ако го включат
    assertEquals(86400000L, ((android.app.job.JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE)).getPendingJob(UpdateInstaller.JOB).getMinLatencyMillis());
  }
}
