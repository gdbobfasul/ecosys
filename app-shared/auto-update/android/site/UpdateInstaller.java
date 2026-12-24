// Version: 1.0252
// САМО в изданието за pupikes.app (в магазинното този клас ГО НЯМА): тегли APK-то, проверява го и го инсталира.
// Android 12+: приложение може да обнови САМО СЕБЕ СИ без въпрос; по-стар Android пита с един бутон.
package com.pupikes.update;

import android.app.ActivityManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.os.Build;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.security.MessageDigest;
import java.util.List;
import java.util.TimeZone;
import org.json.JSONObject;

public class UpdateInstaller implements PupikesUpdater.Backend {
  static final int JOB = 30303;
  static final String DONE = "com.pupikes.update.INSTALL_STATUS";

  @Override public void schedule(Context c) {
    long now = System.currentTimeMillis(), next = UpdateSchedule.next(PupikesUpdater.mode(c), now, TimeZone.getDefault());
    JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
    // Изключено от Manager → само поглеждаме веднъж дневно дали не е включено пак (без интернет).
    if (next == 0 && PupikesUpdater.managedMode(c) != null) { scheduleAt(c, 86400000L); return; }
    if (next == 0) { js.cancel(JOB); return; }
    // Изтеглено, но приложението още се ползваше → нов опит след час.
    if (PupikesUpdater.prefs(c).contains("readyCode") && !PupikesUpdater.prefs(c).getBoolean("needsTap", false)) next = Math.min(next, now + 3600000L);
    scheduleAt(c, next - now);
  }
  static void scheduleAt(Context c, long delay) {
    ((JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE)).schedule(
      new JobInfo.Builder(JOB, new ComponentName(c, UpdateJob.class))
        .setMinimumLatency(delay).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).build());
  }

  @Override public void download(Context c, JSONObject e) throws Exception {
    String name = e.getString("file"), want = e.getString("sha256").toLowerCase();
    if (!name.matches("[A-Za-z0-9][A-Za-z0-9._-]*\\.apk")) throw new SecurityException("name");
    PupikesUpdater.clearReady(c);
    PupikesUpdater.status = "downloading";
    File part = new File(PupikesUpdater.dir(c), "update.part"), out = new File(PupikesUpdater.dir(c), "update.apk");
    HttpURLConnection h = PupikesUpdater.open(PupikesUpdater.SITE + name + "?v=" + want.substring(0, 12));
    MessageDigest md = MessageDigest.getInstance("SHA-256");
    try {
      try { h.setRequestProperty("Authorization", "Basic " + PupikesUpdater.asset(c, "pupikes-update-auth.txt").trim()); } catch (Exception x) {}
      if (h.getResponseCode() != 200) throw new java.io.IOException("HTTP " + h.getResponseCode());
      long size = Math.max(1, e.optLong("size", 1)), done = 0;
      try (InputStream in = h.getInputStream(); FileOutputStream o = new FileOutputStream(part)) {
        byte[] b = new byte[65536]; int n;
        while ((n = in.read(b)) > 0) {
          o.write(b, 0, n); md.update(b, 0, n); done += n;
          if (done > size + 1024) throw new java.io.IOException("size");
          PupikesUpdater.progress = (int) Math.min(100, done * 100 / size);
        }
      }
    } finally { h.disconnect(); }
    StringBuilder hex = new StringBuilder();
    for (byte b : md.digest()) hex.append(String.format(java.util.Locale.ROOT, "%02x", b));
    PackageInfo p = hex.toString().equals(want) && part.renameTo(out)
      ? c.getPackageManager().getPackageArchiveInfo(out.getPath(), 0) : null;
    // Само същото приложение и само по-нова версия; подписа го проверява самият Android при инсталиране.
    if (p == null || !c.getPackageName().equals(p.packageName) || PupikesUpdater.code(p) <= PupikesUpdater.code(PupikesUpdater.self(c))) {
      part.delete(); out.delete();
      throw new SecurityException("bad apk");
    }
    PupikesUpdater.prefs(c).edit().putString("readyFile", out.getPath()).putString("readyVersion", p.versionName)
      .putLong("readyCode", PupikesUpdater.code(p)).apply();
  }

  /** Може ли да инсталираме, без да прекъснем човека: приложението не е отворено и не работи на заден план. */
  static boolean unused(Context c) {
    if (PupikesUpdater.visible > 0) return false;
    if (PupikesUpdater.hiddenSince > 0 && System.currentTimeMillis() - PupikesUpdater.hiddenSince < 1800000L) return false;
    try {
      List<ActivityManager.RunningServiceInfo> l =
        ((ActivityManager) c.getSystemService(Context.ACTIVITY_SERVICE)).getRunningServices(100);
      for (ActivityManager.RunningServiceInfo s : l)
        if (s.foreground && c.getPackageName().equals(s.service.getPackageName())) return false;
    } catch (Exception e) {}
    return true;
  }

  @Override public void install(Context c) {
    SharedPreferences sp = PupikesUpdater.prefs(c);
    File f = new File(sp.getString("readyFile", ""));
    if (!f.isFile()) { PupikesUpdater.clearReady(c); PupikesUpdater.status = "error"; return; }
    PackageInstaller pi = c.getPackageManager().getPackageInstaller();
    int id = -1;
    try {
      PupikesUpdater.status = "installing";
      for (PackageInstaller.SessionInfo old : pi.getMySessions()) try { pi.abandonSession(old.getSessionId()); } catch (Exception x) {}
      PackageInstaller.SessionParams sp2 = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
      sp2.setAppPackageName(c.getPackageName());
      if (Build.VERSION.SDK_INT >= 31) sp2.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
      id = pi.createSession(sp2);
      try (PackageInstaller.Session s = pi.openSession(id)) {
        try (InputStream in = new FileInputStream(f); OutputStream o = s.openWrite("app", 0, f.length())) {
          byte[] b = new byte[65536]; int n;
          while ((n = in.read(b)) > 0) o.write(b, 0, n);
          s.fsync(o);
        }
        int fl = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
        s.commit(PendingIntent.getBroadcast(c, id, new Intent(c, UpdateReceiver.class).setAction(DONE), fl).getIntentSender());
      }
    } catch (Exception e) {
      if (id >= 0) try { pi.abandonSession(id); } catch (Exception x) {}
      PupikesUpdater.status = "ready";
    }
  }
}
