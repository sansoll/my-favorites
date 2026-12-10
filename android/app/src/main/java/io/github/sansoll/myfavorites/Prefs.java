package io.github.sansoll.myfavorites;

import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.provider.Settings;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;

/** AutoCheck를 SharedPreferences에 저장합니다. 알림 서비스와 화면이 같이 쓰므로 synchronized. */
final class Prefs {
    private static final String FILE = "autocheck";

    private Prefs() { }

    static synchronized AutoCheck load(Context c) {
        SharedPreferences p = c.getSharedPreferences(FILE, Context.MODE_PRIVATE);
        return AutoCheck.load(p.getString("rules", "[]"), p.getString("counts", "{}"), p.getString("seen", "[]"));
    }

    static synchronized void save(Context c, AutoCheck a) {
        a.prune(day(-AutoCheck.KEEP_DAYS + 1));
        c.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit()
            .putString("rules", a.rulesJson())
            .putString("counts", a.counts.toString())
            .putString("seen", a.seen.toString())
            .apply();
    }

    /** 오늘에서 offset일 떨어진 날(폰 시간대). */
    static String day(int offset) {
        Calendar cal = Calendar.getInstance();
        cal.add(Calendar.DATE, offset);
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(cal.getTime());
    }

    static String today(long when) {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date(when));
    }

    /** 사용자가 안드로이드 설정 › 알림 접근에서 이 앱을 켰는지. */
    static boolean hasAccess(Context c) {
        String flat = Settings.Secure.getString(c.getContentResolver(), "enabled_notification_listeners");
        if (flat == null) return false;
        ComponentName me = new ComponentName(c, NotiCounter.class);
        for (String s : flat.split(":")) {
            ComponentName cn = ComponentName.unflattenFromString(s);
            if (me.equals(cn)) return true;
        }
        return false;
    }
}
