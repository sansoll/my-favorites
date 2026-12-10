package io.github.sansoll.myfavorites;

import android.net.Uri;

/** 웹 앱(TWA)을 엽니다. 알림 자동 체크 소식을 주소 뒤 `?af=`로 붙여서 웹 앱이 달력에 채우게 합니다. */
public class LauncherActivity extends com.google.androidbrowserhelper.trusted.LauncherActivity {
    @Override
    protected Uri getLaunchingUrl() {
        Uri base = super.getLaunchingUrl();
        AutoCheck a = Prefs.load(this);
        a.prune(Prefs.day(-AutoCheck.KEEP_DAYS + 1));
        return base.buildUpon().appendQueryParameter("af", a.feed(Prefs.hasAccess(this))).build();
    }
}
