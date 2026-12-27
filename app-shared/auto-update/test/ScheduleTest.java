// Version: 1.0252
import com.pupikes.update.UpdateSchedule;
import java.util.Calendar;
import java.util.TimeZone;

public class ScheduleTest {
  static TimeZone tz = TimeZone.getTimeZone("Europe/Sofia");
  static int bad = 0, n = 0;
  static long at(int y, int mo, int d, int h, int mi) { Calendar c = Calendar.getInstance(tz); c.clear(); c.set(y, mo - 1, d, h, mi); return c.getTimeInMillis(); }
  static void eq(String what, Object a, Object b) { n++; if (!a.equals(b)) { bad++; System.out.println("ГРЕШКА " + what + ": " + a + " != " + b); } }
  public static void main(String[] x) {
    // 23.12.2026 е сряда
    eq("daily след 3", UpdateSchedule.lastDue("daily", at(2026,12,23,9,0), tz), at(2026,12,23,3,0));
    eq("daily преди 3", UpdateSchedule.lastDue("daily", at(2026,12,23,2,59), tz), at(2026,12,22,3,0));
    eq("daily точно 3", UpdateSchedule.lastDue("daily", at(2026,12,23,3,0), tz), at(2026,12,23,3,0));
    eq("weekly", UpdateSchedule.lastDue("weekly", at(2026,12,23,9,0), tz), at(2026,12,19,3,0));
    eq("weekly събота 2:00", UpdateSchedule.lastDue("weekly", at(2026,12,26,2,0), tz), at(2026,12,19,3,0));
    eq("weekly събота 4:00", UpdateSchedule.lastDue("weekly", at(2026,12,26,4,0), tz), at(2026,12,26,3,0));
    eq("monthly", UpdateSchedule.lastDue("monthly", at(2026,12,23,9,0), tz), at(2026,12,1,3,0));
    eq("monthly 1-ви преди 3", UpdateSchedule.lastDue("monthly", at(2027,1,1,2,0), tz), at(2026,12,1,3,0));
    eq("monthly от 31-во", UpdateSchedule.next("monthly", at(2027,1,31,9,0), tz), at(2027,2,1,3,0));
    eq("next daily", UpdateSchedule.next("daily", at(2026,12,31,9,0), tz), at(2027,1,1,3,0));
    eq("next weekly", UpdateSchedule.next("weekly", at(2026,12,26,3,0), tz), at(2027,1,2,3,0));
    // лятно часово време: 28.03.2027 3:00 → часовникът скача на 4:00; не бива да зацикли или да пропусне деня
    eq("DST напред", UpdateSchedule.lastDue("daily", at(2027,3,29,9,0), tz), at(2027,3,29,3,0));
    eq("DST ден", UpdateSchedule.isDue("daily", at(2027,3,27,9,0), at(2027,3,28,12,0), tz), true);
    eq("DST назад", UpdateSchedule.lastDue("daily", at(2027,11,1,9,0), tz), at(2027,11,1,3,0));
    eq("проверено днес", UpdateSchedule.isDue("daily", at(2026,12,23,3,1), at(2026,12,23,20,0), tz), false);
    eq("пропуснато снощи", UpdateSchedule.isDue("daily", at(2026,12,22,20,0), at(2026,12,23,8,0), tz), true);
    eq("изключено", UpdateSchedule.isDue("off", 0, at(2026,12,23,8,0), tz), false);
    eq("по подразбиране", UpdateSchedule.clean(null), "half");
    eq("daily остава", UpdateSchedule.clean("daily"), "daily");
    eq("половин час 31 мин", UpdateSchedule.isDue("half", at(2026,12,23,9,0), at(2026,12,23,9,31), tz), true);
    eq("половин час 29 мин", UpdateSchedule.isDue("half", at(2026,12,23,9,0), at(2026,12,23,9,29), tz), false);
    eq("половин час следващ", UpdateSchedule.next("half", at(2026,12,23,9,0), tz), at(2026,12,23,9,30));
    eq("версии 1", UpdateSchedule.isNewer("1.0251", "1.0019"), true);
    eq("версии 2", UpdateSchedule.isNewer("1.0.10", "1.0.9"), true);
    eq("версии 3", UpdateSchedule.isNewer("1.0251", "1.0251"), false);
    eq("версии 4", UpdateSchedule.isNewer("", "1.0"), false);
    System.out.println(n - bad + "/" + n + " верни");
    if (bad > 0) System.exit(1);
  }
}
