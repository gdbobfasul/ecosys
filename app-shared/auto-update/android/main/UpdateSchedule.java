// Version: 1.0253
// Кога се проверява за нова версия: на всеки половин час (по подразбиране), или всеки ден / събота / 1-во число в 3:00 МЕСТНО време.
// Пропуснат час (спрян телефон) → при първото пускане след него. Чиста Java (без Android) → тества се с JDK.
// Същото правило е в desktop/pupikes-updater.cjs — сменяш ли едното, смени и другото.
package com.pupikes.update;

import java.util.Calendar;
import java.util.TimeZone;

public final class UpdateSchedule {
  public static final int HOUR = 3;
  public static final long HALF = 30 * 60000L;
  private UpdateSchedule() {}

  public static String clean(String mode) {
    return "off".equals(mode) || "daily".equals(mode) || "weekly".equals(mode) || "monthly".equals(mode) ? mode : "half";
  }

  private static Calendar at3(long now, TimeZone tz) {
    Calendar c = Calendar.getInstance(tz);
    c.setTimeInMillis(now);
    c.set(Calendar.HOUR_OF_DAY, HOUR);
    c.set(Calendar.MINUTE, 0);
    c.set(Calendar.SECOND, 0);
    c.set(Calendar.MILLISECOND, 0);
    return c;
  }

  /** Последният планиран момент, който вече е минал (0 = изключено). */
  public static long lastDue(String mode, long now, TimeZone tz) {
    mode = clean(mode);
    if ("off".equals(mode)) return 0;
    if ("half".equals(mode)) return now - HALF;
    Calendar c = at3(now, tz);
    if ("monthly".equals(mode)) {
      c.set(Calendar.DAY_OF_MONTH, 1);
      if (c.getTimeInMillis() > now) { c.add(Calendar.MONTH, -1); c.set(Calendar.HOUR_OF_DAY, HOUR); }
      return c.getTimeInMillis();
    }
    while (c.getTimeInMillis() > now || ("weekly".equals(mode) && c.get(Calendar.DAY_OF_WEEK) != Calendar.SATURDAY)) {
      c.add(Calendar.DAY_OF_MONTH, -1);
      c.set(Calendar.HOUR_OF_DAY, HOUR);
    }
    return c.getTimeInMillis();
  }

  /** Следващият планиран момент (0 = изключено). */
  public static long next(String mode, long now, TimeZone tz) {
    mode = clean(mode);
    if ("off".equals(mode)) return 0;
    if ("half".equals(mode)) return now + HALF;
    Calendar c = at3(now, tz);
    if ("monthly".equals(mode)) {
      c.set(Calendar.DAY_OF_MONTH, 1);
      if (c.getTimeInMillis() <= now) { c.add(Calendar.MONTH, 1); c.set(Calendar.HOUR_OF_DAY, HOUR); }
      return c.getTimeInMillis();
    }
    while (c.getTimeInMillis() <= now || ("weekly".equals(mode) && c.get(Calendar.DAY_OF_WEEK) != Calendar.SATURDAY)) {
      c.add(Calendar.DAY_OF_MONTH, 1);
      c.set(Calendar.HOUR_OF_DAY, HOUR);
    }
    return c.getTimeInMillis();
  }

  public static boolean isDue(String mode, long lastCheck, long now, TimeZone tz) {
    long d = lastDue(mode, now, tz);
    // Часовникът е върнат назад (lastCheck в бъдещето) → не чакаме, проверяваме.
    return d > 0 && (lastCheck < d || lastCheck > now + 86400000L);
  }

  /** a по-нова ли е от b („1.0251" > „1.0019", „1.0.10" > „1.0.9"). */
  public static boolean isNewer(String a, String b) {
    String[] x = String.valueOf(a).split("\\."), y = String.valueOf(b).split("\\.");
    for (int i = 0; i < Math.max(x.length, y.length); i++) {
      long p = num(x, i), q = num(y, i);
      if (p != q) return p > q;
    }
    return false;
  }

  private static long num(String[] s, int i) {
    if (i >= s.length) return 0;
    String d = s[i].replaceAll("[^0-9].*$", "");
    try { return d.isEmpty() ? 0 : Long.parseLong(d); } catch (NumberFormatException e) { return 0; }
  }
}
