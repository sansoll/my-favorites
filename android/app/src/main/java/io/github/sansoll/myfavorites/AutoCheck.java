package io.github.sansoll.myfavorites;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * 알림 자동 체크의 계산(안드로이드 기능 없이 테스트할 수 있게 따로 둠).
 *
 * 저장하는 것: 규칙(앱|제목 글자), 규칙별 날짜별 알림 횟수(최근 14일), 최근 알림을 보낸 앱의 패키지와 이름(최대 40개).
 * 알림 제목과 내용은 저장하지 않습니다. 제목은 규칙의 글자가 들었는지 볼 때만 씁니다.
 */
final class AutoCheck {
    static final int KEEP_DAYS = 14;
    static final int MAX_SEEN = 40;
    static final int MAX_RULES = 200;
    private static final Pattern PKG = Pattern.compile("^[A-Za-z][\\w]*(\\.[A-Za-z_][\\w]*)+$");

    final List<String> rules = new ArrayList<>();
    /** { 규칙: { "YYYY-MM-DD": 횟수 } } */
    JSONObject counts = new JSONObject();
    /** [ { p: 패키지, l: 이름, t: 마지막 시각 } ] 최근 순 */
    JSONArray seen = new JSONArray();

    // ───────── 저장·불러오기 ─────────

    static AutoCheck load(String rulesJson, String countsJson, String seenJson) {
        AutoCheck a = new AutoCheck();
        List<String> r = parseRules(rulesJson);
        if (r != null) a.rules.addAll(r);
        try { if (countsJson != null) a.counts = new JSONObject(countsJson); } catch (JSONException ignored) { }
        try { if (seenJson != null) a.seen = new JSONArray(seenJson); } catch (JSONException ignored) { }
        return a;
    }

    String rulesJson() { return new JSONArray(rules).toString(); }

    /** 웹 앱이 보낸 규칙 목록. 모양이 틀리면 null(아무것도 바꾸지 않음). */
    static List<String> parseRules(String json) {
        if (json == null || json.length() > 70_000) return null;
        try {
            JSONArray arr = new JSONArray(json);
            if (arr.length() > MAX_RULES) return null;
            List<String> out = new ArrayList<>();
            for (int i = 0; i < arr.length(); i++) {
                Object o = arr.get(i);
                if (!(o instanceof String)) return null;
                String s = (String) o;
                int bar = s.indexOf('|');
                if (s.length() > 300 || bar < 0 || !PKG.matcher(s.substring(0, bar)).matches()) return null;
                if (!out.contains(s)) out.add(s);
            }
            return out;
        } catch (JSONException e) {
            return null;
        }
    }

    // ───────── 알림이 왔을 때 ─────────

    static String norm(String s) {
        return s == null ? "" : s.replaceAll("\\s+", "").toLowerCase(Locale.ROOT);
    }

    /** 규칙 `앱|글자`가 이 알림에 맞는지. 글자가 비면 그 앱 알림 전부. 제목들 중 하나에 글자가 들면 맞음. */
    static boolean matches(String rule, String pkg, String... titles) {
        int bar = rule.indexOf('|');
        if (bar < 0 || !rule.substring(0, bar).equals(pkg)) return false;
        String who = norm(rule.substring(bar + 1));
        if (who.isEmpty()) return true;
        for (String t : titles) if (norm(t).contains(who)) return true;
        return false;
    }

    /** 알림 하나를 셉니다. 맞은 규칙 수를 돌려줍니다. */
    int onPosted(String pkg, String label, String date, long now, String... titles) {
        remember(pkg, label, now);
        int hit = 0;
        for (String r : rules) {
            if (!matches(r, pkg, titles)) continue;
            try {
                JSONObject byDate = counts.optJSONObject(r);
                if (byDate == null) { byDate = new JSONObject(); counts.put(r, byDate); }
                byDate.put(date, byDate.optInt(date, 0) + 1);
                hit++;
            } catch (JSONException ignored) { }
        }
        return hit;
    }

    /** 앱 고르기 목록을 위해 패키지와 이름만 남깁니다(최근 순, 40개까지). */
    void remember(String pkg, String label, long now) {
        JSONArray next = new JSONArray();
        try {
            next.put(new JSONObject().put("p", pkg).put("l", label == null || label.isEmpty() ? pkg : label).put("t", now));
            for (int i = 0; i < seen.length() && next.length() < MAX_SEEN; i++) {
                JSONObject o = seen.optJSONObject(i);
                if (o != null && !pkg.equals(o.optString("p"))) next.put(o);
            }
        } catch (JSONException ignored) { }
        seen = next;
    }

    /** cutoff(YYYY-MM-DD)보다 오래된 횟수와 없는 규칙의 횟수를 지웁니다. */
    void prune(String cutoff) {
        JSONObject next = new JSONObject();
        Iterator<String> it = counts.keys();
        while (it.hasNext()) {
            String r = it.next();
            if (!rules.contains(r)) continue;
            JSONObject byDate = counts.optJSONObject(r);
            if (byDate == null) continue;
            JSONObject kept = new JSONObject();
            Iterator<String> ds = byDate.keys();
            while (ds.hasNext()) {
                String d = ds.next();
                if (d.compareTo(cutoff) >= 0) {
                    try { kept.put(d, byDate.optInt(d)); } catch (JSONException ignored) { }
                }
            }
            if (kept.length() > 0) {
                try { next.put(r, kept); } catch (JSONException ignored) { }
            }
        }
        counts = next;
    }

    // ───────── 웹 앱에 넘길 소식 ─────────

    /**
     * 웹 앱을 열 주소. 소식은 `#/?af=…`(주소의 # 뒤)에 붙여 서버로 보내지 않습니다.
     * 다른 앱이 이 화면을 다른 사이트 주소로 열게 시켜도 소식은 우리 웹 앱 주소(home)에만 붙입니다.
     * 소식은 맨 끝에 붙고 웹 앱은 마지막 `af`를 읽으므로, 주소에 미리 넣어 둔 가짜 `af`는 쓰이지 않습니다.
     */
    static String launchUrl(String launching, String home, String feed) {
        String u = isOurs(launching, home) ? launching : home;
        int hash = u.indexOf('#');
        String head = hash < 0 ? u : u.substring(0, hash);
        String frag = hash < 0 ? "" : u.substring(hash + 1);
        if (frag.isEmpty()) frag = "/";
        String enc;
        try {
            enc = java.net.URLEncoder.encode(feed, "UTF-8");
        } catch (java.io.UnsupportedEncodingException e) {
            return home;
        }
        return head + "#" + frag + (frag.contains("?") ? "&" : "?") + "af=" + enc;
    }

    /** https이고, 같은 호스트(포트·사용자 정보 없음)이며, 웹 앱 경로 아래인 주소만. */
    static boolean isOurs(String url, String home) {
        if (url == null || home == null) return false;
        try {
            java.net.URI a = new java.net.URI(url);
            java.net.URI h = new java.net.URI(home);
            return "https".equalsIgnoreCase(a.getScheme())
                && a.getRawUserInfo() == null
                && a.getPort() == -1
                && h.getHost() != null && h.getHost().equalsIgnoreCase(a.getHost())
                && a.getRawPath() != null && a.getRawPath().startsWith(h.getRawPath());
        } catch (java.net.URISyntaxException e) {
            return false;
        }
    }

    /** 웹 앱 주소 뒤 `?af=`에 붙일 JSON. 모양은 웹의 services/android.ts parseFeed와 같아야 합니다. */
    String feed(boolean access) {
        try {
            JSONArray s = new JSONArray();
            for (int i = 0; i < seen.length(); i++) {
                JSONObject o = seen.optJSONObject(i);
                if (o != null) s.put(new JSONObject().put("p", o.optString("p")).put("l", o.optString("l")));
            }
            JSONArray c = new JSONArray();
            Iterator<String> it = counts.keys();
            while (it.hasNext()) {
                String r = it.next();
                JSONObject byDate = counts.optJSONObject(r);
                if (byDate == null) continue;
                Iterator<String> ds = byDate.keys();
                while (ds.hasNext()) {
                    String d = ds.next();
                    c.put(new JSONObject().put("r", r).put("d", d).put("n", byDate.optInt(d)));
                }
            }
            return new JSONObject()
                .put("access", access)
                .put("seen", s)
                .put("counts", c)
                .put("rules", new JSONArray(rules))
                .toString();
        } catch (JSONException e) {
            return "{}";
        }
    }
}
