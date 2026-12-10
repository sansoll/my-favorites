package io.github.sansoll.myfavorites;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.util.Arrays;

public class AutoCheckTest {
    private static final String B = "com.example.bubble";

    @Test
    public void 규칙_읽기는_모양이_맞을_때만() {
        assertEquals(Arrays.asList(B + "|", B + "|가수 A"), AutoCheck.parseRules("[\"" + B + "|\",\"" + B + "|가수 A\",\"" + B + "|\"]"));
        assertNull(AutoCheck.parseRules("[\"no bar\"]"));
        assertNull(AutoCheck.parseRules("[\"bad pkg|x\"]"));
        assertNull(AutoCheck.parseRules("[1]"));
        assertNull(AutoCheck.parseRules("not json"));
        assertNull(AutoCheck.parseRules(null));
    }

    @Test
    public void 제목_글자로_나눔_공백과_대소문자_무시() {
        assertTrue(AutoCheck.matches(B + "|", B, (String) null));
        assertTrue(AutoCheck.matches(B + "|가수 A", B, "가수A", null));
        assertTrue(AutoCheck.matches(B + "|abc", B, null, "  ABC 님 "));
        assertFalse(AutoCheck.matches(B + "|가수 A", B, "가수 B"));
        assertFalse(AutoCheck.matches(B + "|", "com.other.app", "가수 A"));
    }

    @Test
    public void 세고_오래된_것과_없는_규칙은_지우고_소식을_만듦() throws Exception {
        AutoCheck a = AutoCheck.load("[\"" + B + "|가수 A\"]", "{}", "[]");
        assertEquals(1, a.onPosted(B, "버블", "2026-12-10", 1L, "가수 A"));
        assertEquals(1, a.onPosted(B, "버블", "2026-12-10", 2L, "가수 A"));
        assertEquals(0, a.onPosted(B, "버블", "2026-12-10", 3L, "가수 B"));
        assertEquals(0, a.onPosted("com.example.w", "위버스", "2026-12-10", 4L, "x"));
        a.counts.put("old|", new JSONObject().put("2026-12-09", 1));
        a.counts.getJSONObject(B + "|가수 A").put("2026-11-01", 5);
        a.prune("2026-11-27");

        JSONObject f = new JSONObject(a.feed(true));
        assertTrue(f.getBoolean("access"));
        JSONArray c = f.getJSONArray("counts");
        assertEquals(1, c.length());
        assertEquals(2, c.getJSONObject(0).getInt("n"));
        assertEquals("2026-12-10", c.getJSONObject(0).getString("d"));
        JSONArray s = f.getJSONArray("seen");
        assertEquals("위버스", s.getJSONObject(0).getString("l"));
        assertEquals(B, s.getJSONObject(1).getString("p"));
        assertEquals(2, s.length());
        assertFalse(f.toString().contains("가수 B"));
    }

    @Test
    public void 앱_목록은_40개까지() {
        AutoCheck a = AutoCheck.load("[]", "{}", "[]");
        for (int i = 0; i < 50; i++) a.remember("com.app.a" + i, "앱" + i, i);
        assertEquals(AutoCheck.MAX_SEEN, a.seen.length());
        assertEquals("com.app.a49", a.seen.optJSONObject(0).optString("p"));
    }

    private static final String HOME = "https://sansoll.github.io/my-favorites/";

    @Test
    public void 소식은_우리_웹앱_주소의_샵_뒤에만() {
        assertEquals(HOME + "#/?af=%7B%7D", AutoCheck.launchUrl(HOME, HOME, "{}"));
        assertEquals(HOME + "#/check?af=%7B%7D", AutoCheck.launchUrl(HOME + "#/check", HOME, "{}"));
        assertEquals(HOME + "?x=1#/check?y=2&af=%7B%7D", AutoCheck.launchUrl(HOME + "?x=1#/check?y=2", HOME, "{}"));
        // 다른 앱이 다른 사이트로 열게 시켜도 소식은 우리 주소에만
        assertEquals(HOME + "#/?af=%7B%7D", AutoCheck.launchUrl("https://evil.example/my-favorites/", HOME, "{}"));
        assertEquals(HOME + "#/?af=%7B%7D", AutoCheck.launchUrl("https://sansoll.github.io/other/", HOME, "{}"));
        assertEquals(HOME + "#/?af=%7B%7D", AutoCheck.launchUrl("http://sansoll.github.io/my-favorites/", HOME, "{}"));
        assertEquals(HOME + "#/?af=%7B%7D", AutoCheck.launchUrl("https://x@sansoll.github.io/my-favorites/", HOME, "{}"));
        assertEquals(HOME + "#/?af=%7B%7D", AutoCheck.launchUrl("https://sansoll.github.io:8443/my-favorites/", HOME, "{}"));
        assertEquals(HOME + "#/?af=%7B%7D", AutoCheck.launchUrl(null, HOME, "{}"));
        assertEquals(HOME + "#/?af=%7B%7D", AutoCheck.launchUrl("not a url", HOME, "{}"));
        // 미리 넣어 둔 af보다 뒤에 붙음(웹은 마지막 것을 읽음)
        assertTrue(AutoCheck.launchUrl(HOME + "#/?af=fake", HOME, "{}").endsWith("af=fake&af=%7B%7D"));
    }
}
