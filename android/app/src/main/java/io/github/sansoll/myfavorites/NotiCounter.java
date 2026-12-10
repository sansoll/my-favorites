package io.github.sansoll.myfavorites;

import android.app.Notification;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import java.util.HashMap;
import java.util.Map;

/**
 * 고른 앱의 알림 횟수를 셉니다(체크 달력 자동 체크).
 * 알림 제목과 내용은 저장하지 않고, 규칙에 맞는지 볼 때만 씁니다.
 */
public class NotiCounter extends NotificationListenerService {
    /** 같은 알림이 내용 그대로 다시 올라오면(진행 표시 갱신 등) 한 번만 셉니다. */
    private final Map<String, Long> lastWhen = new HashMap<>();

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || getPackageName().equals(sbn.getPackageName())) return;
        Notification n = sbn.getNotification();
        if (n == null || sbn.isOngoing() || (n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;

        Long prev = lastWhen.put(sbn.getKey(), n.when);
        if (prev != null && prev == n.when) return;
        if (lastWhen.size() > 500) lastWhen.clear();

        Bundle x = n.extras;
        String title = x == null ? null : str(x.getCharSequence(Notification.EXTRA_TITLE));
        String convo = x == null ? null : str(x.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE));
        String sub = x == null ? null : str(x.getCharSequence(Notification.EXTRA_SUB_TEXT));

        AutoCheck a = Prefs.load(this);
        a.onPosted(sbn.getPackageName(), label(sbn.getPackageName()), Prefs.today(System.currentTimeMillis()), System.currentTimeMillis(), title, convo, sub);
        Prefs.save(this, a);
    }

    private String label(String pkg) {
        try {
            PackageManager pm = getPackageManager();
            ApplicationInfo ai = pm.getApplicationInfo(pkg, 0);
            CharSequence l = pm.getApplicationLabel(ai);
            return l == null ? pkg : l.toString();
        } catch (PackageManager.NameNotFoundException e) {
            return pkg;
        }
    }

    private static String str(CharSequence s) {
        return s == null ? null : s.toString();
    }
}
