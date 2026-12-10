package io.github.sansoll.myfavorites;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;

import java.util.List;

/**
 * 웹 앱이 누른 `intent://autocheck/...` 주소를 받는 보이지 않는 화면.
 * - /rules?r=[...]  자동 체크 규칙 저장
 * - /access         안드로이드 「알림 접근」 설정 열기 → 돌아오면 웹 앱을 다시 열어 바뀐 상태를 알림
 */
public class BridgeActivity extends Activity {
    private boolean waitingForSettings;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        Uri u = getIntent() == null ? null : getIntent().getData();
        String path = u == null ? "" : String.valueOf(u.getPath());
        if (path.equals("/rules")) {
            List<String> rules = AutoCheck.parseRules(u.getQueryParameter("r"));
            if (rules != null) {
                AutoCheck a = Prefs.load(this);
                a.rules.clear();
                a.rules.addAll(rules);
                Prefs.save(this, a);
            }
            finish();
        } else if (path.equals("/access")) {
            waitingForSettings = true;
            Intent i;
            if (Build.VERSION.SDK_INT >= 30) {
                i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                    .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, new ComponentName(this, NotiCounter.class).flattenToString());
            } else {
                i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
            }
            try {
                startActivity(i);
            } catch (Exception e) {
                startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS));
            }
        } else {
            finish();
        }
    }

    @Override
    protected void onRestart() {
        super.onRestart();
        if (waitingForSettings) {
            waitingForSettings = false;
            startActivity(new Intent(this, LauncherActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            finish();
        }
    }
}
