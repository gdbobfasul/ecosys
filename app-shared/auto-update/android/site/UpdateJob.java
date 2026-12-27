// Version: 1.0251
// Фоновата проверка по график (само изданието за pupikes.app). Android може да я забави с малко, за да пести батерия.
package com.pupikes.update;

import android.app.job.JobParameters;
import android.app.job.JobService;

public class UpdateJob extends JobService {
  @Override public boolean onStartJob(final JobParameters p) {
    new Thread(() -> {
      boolean ok = true;
      try {
        PupikesUpdater.restore(this);
        if (PupikesUpdater.due(this)) ok = PupikesUpdater.runCheck(this);
        if (PupikesUpdater.prefs(this).contains("readyCode") && !PupikesUpdater.prefs(this).getBoolean("needsTap", false) && UpdateInstaller.unused(this)) new UpdateInstaller().install(this);
      } catch (Throwable t) { ok = false; }
      // Няма връзка → нов опит след половин час; иначе следващият планиран час.
      // Първо приключваме тази задача — новата е със същия номер и иначе би я прекъснала.
      jobFinished(p, false);
      if (ok) new UpdateInstaller().schedule(this); else UpdateInstaller.scheduleAt(this, 1800000L);
    }).start();
    return true;
  }
  // Системата ни спря (няма мрежа) → пусни пак.
  @Override public boolean onStopJob(JobParameters p) { return true; }
}
