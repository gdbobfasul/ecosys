// Version: 1.0252
// Резултатът от инсталирането + подреждане на следващата проверка след обновяване на приложението.
package com.pupikes.update;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;

public class UpdateReceiver extends BroadcastReceiver {
  @Override public void onReceive(Context c, Intent i) {
    try {
      if (AppGet.DONE.equals(i.getAction())) { AppGet.result(c, i); return; }
      if (!UpdateInstaller.DONE.equals(i.getAction())) { PupikesUpdater.init(c); return; }
      int st = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
      if (st == PackageInstaller.STATUS_SUCCESS) { PupikesUpdater.clearReady(c); return; }
      PupikesUpdater.status = "ready";
      if (st == PackageInstaller.STATUS_PENDING_USER_ACTION) {
        Intent ask = i.getParcelableExtra(Intent.EXTRA_INTENT);
        // Въпросът се показва само ако човекът е в приложението; иначе остава за следващото отваряне.
        if (ask != null && PupikesUpdater.visible > 0) c.startActivity(ask.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
      } else if (st == PackageInstaller.STATUS_FAILURE_INVALID || st == PackageInstaller.STATUS_FAILURE_CONFLICT
          || st == PackageInstaller.STATUS_FAILURE_INCOMPATIBLE) {
        PupikesUpdater.clearReady(c);          // файлът не става → не го предлагаме отново
        PupikesUpdater.status = "error";
      }
    } catch (Throwable t) {}
  }
}
