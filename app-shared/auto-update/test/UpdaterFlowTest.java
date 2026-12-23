// Version: 1.0252
// Истинският Android код в симулатор (Robolectric). Пуска се с test/run-android.ps1 върху вече билднато приложение.
package com.pupikes.update;

import static org.junit.Assert.*;
import android.app.Application;
import android.app.job.*;
import android.content.Context;
import android.content.pm.*;
import java.io.File;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.file.*;
import java.security.MessageDigest;
import org.json.JSONObject;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34, application = Application.class)
public class UpdaterFlowTest {
  static final long DAY = 86400000L;
  Context c; ServerSocket srv; byte[] apk; String sha; String version = "9.0001"; int apkHits = 0; long code;

  @Before public void up() throws Exception {
    c = RuntimeEnvironment.getApplication();
    PackageInfo me = c.getPackageManager().getPackageInfo(c.getPackageName(), 0);
    me.versionName = "1.0019"; me.setLongVersionCode(5);
    Shadows.shadowOf(c.getPackageManager()).installPackage(me);
    apk = Files.readAllBytes(Paths.get(System.getProperty("pupikes.apk")));
    code = c.getPackageManager().getPackageArchiveInfo(System.getProperty("pupikes.apk"), 0).getLongVersionCode();
    StringBuilder h = new StringBuilder(); for (byte b : MessageDigest.getInstance("SHA-256").digest(apk)) h.append(String.format("%02x", b));
    sha = h.toString();
    srv = new ServerSocket(0);
    new Thread(() -> { while (!srv.isClosed()) try (Socket s = srv.accept()) { answer(s); } catch (Exception e) {} }).start();
    PupikesUpdater.SITE = "http://127.0.0.1:" + srv.getLocalPort() + "/";
    PupikesUpdater.status = "idle"; PupikesUpdater.visible = 0; PupikesUpdater.hiddenSince = 0;
  }
  void answer(Socket s) throws Exception {
    java.io.BufferedReader in = new java.io.BufferedReader(new java.io.InputStreamReader(s.getInputStream()));
    String p = in.readLine().split(" ")[1], l; while ((l = in.readLine()) != null && !l.isEmpty()) {}
    byte[] b;
    if (p.startsWith("/updates.json")) b = ("{\"android\":{\"" + c.getPackageName() + "\":{\"version\":\"" + version + "\",\"code\":" + code + ",\"file\":\"A-release.apk\",\"size\":" + apk.length + ",\"sha256\":\"" + sha + "\"}}}").getBytes();
    else if (p.startsWith("/promo.json")) b = "{\"apps\":[{\"id\":\"a\",\"price\":\"$2\"}]}".getBytes();
    else { apkHits++; b = apk; }
    s.getOutputStream().write(("HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Length: " + b.length + "\r\n\r\n").getBytes());
    s.getOutputStream().write(b); s.getOutputStream().flush();
  }
  @After public void down() throws Exception { srv.close(); }
  JobInfo job() { return ((JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE)).getPendingJob(UpdateInstaller.JOB); }

  @Test public void firstRunIsDailyAndScheduled() {
    PupikesUpdater.init(c);
    assertEquals("daily", PupikesUpdater.mode(c));
    assertFalse(PupikesUpdater.due(c));
    long wait = job().getMinLatencyMillis(); assertTrue(wait > 0 && wait <= DAY + 3600000L); assertTrue(job().isPersisted());
    PupikesUpdater.prefs(c).edit().putString("mode", "off").apply(); new UpdateInstaller().schedule(c); assertNull(job());
  }
  @Test public void downloadsVerifiesInstalls() {
    PupikesUpdater.init(c);
    PupikesUpdater.prefs(c).edit().putLong("lastCheck", System.currentTimeMillis() - 2 * DAY).apply();
    assertTrue(PupikesUpdater.due(c));
    assertTrue(PupikesUpdater.runCheck(c));
    assertEquals("ready", PupikesUpdater.status); assertFalse(PupikesUpdater.due(c));
    assertTrue(new File(c.getFilesDir(), "pupikes-promo.json").length() > 0);
    assertTrue(UpdateInstaller.unused(c)); PupikesUpdater.visible = 1; assertFalse(UpdateInstaller.unused(c));
    PupikesUpdater.runCheck(c); assertEquals("не тегли втори път", 1, apkHits);
    new UpdateInstaller().install(c);
    assertEquals("installing", PupikesUpdater.status);
    assertEquals(1, c.getPackageManager().getPackageInstaller().getMySessions().size());
  }
  @Test public void sameVersionDoesNothing() {
    version = "1.0019"; PupikesUpdater.init(c); assertTrue(PupikesUpdater.runCheck(c));
    assertEquals("latest", PupikesUpdater.status); assertEquals(0, apkHits);
  }
  @Test public void tamperedFileIsRejected() {
    sha = sha.replace(sha.charAt(0), sha.charAt(0) == 'a' ? 'b' : 'a'); PupikesUpdater.init(c);
    PupikesUpdater.prefs(c).edit().putLong("lastCheck", 1).apply();
    assertFalse(PupikesUpdater.runCheck(c)); assertEquals("error", PupikesUpdater.status);
    assertFalse(PupikesUpdater.prefs(c).contains("readyCode")); assertTrue("ще опита пак", PupikesUpdater.due(c));
    assertEquals(0, PupikesUpdater.dir(c).listFiles().length);
  }
  @Test public void finishedUpdateIsCleaned() {
    PupikesUpdater.prefs(c).edit().putLong("readyCode", 5).putString("readyVersion", "1.0019").apply();
    PupikesUpdater.init(c); assertFalse(PupikesUpdater.prefs(c).contains("readyCode"));
  }
}
