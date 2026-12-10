import { freshDb } from '../../test/db';
import type { FavoritesDB } from '../db';
import { getAndroidState, markRulesSent, receiveFeed } from '../android';
import { exportData, LOCAL_KEYS } from '../backup';
import { addCheckItem, applyAutoCounts, autoRules, checkedDates, dayCounts, setCheckAuto, toggleCheck } from './checks';
import { addTarget } from './lists';
import { feedFromLocation, fromOurApp, parseFeed, ruleKey, sameRules, stripFeed } from '../../services/android';

let db: FavoritesDB;
beforeEach(() => { db = freshDb(); });

const BUBBLE = 'com.example.bubble';
const feedUrl = (o: unknown) => `?af=${encodeURIComponent(JSON.stringify(o))}`;

describe('안드로이드 앱이 보내는 소식 읽기', () => {
  it('모양이 맞는 것만 받고, 틀린 것은 버림', () => {
    const f = parseFeed(feedUrl({
      access: true,
      seen: [{ p: BUBBLE, l: '버블' }, { p: 'not a package', l: 'x' }, { p: 'com.x.y' }],
      counts: [{ r: `${BUBBLE}|`, d: '2026-12-09', n: 3 }, { r: 'a', d: '12/09', n: 1 }, { r: 'a', d: '2026-12-09', n: -1 }, { r: 'a', d: '2026-12-09', n: 1.5 }],
      rules: [`${BUBBLE}|`, 5],
    }));
    expect(f).toEqual({ access: true, seen: [{ pkg: BUBBLE, label: '버블' }], counts: [{ rule: `${BUBBLE}|`, date: '2026-12-09', n: 3 }], rules: [`${BUBBLE}|`] });
    expect(parseFeed('?af=not-json')).toBeNull();
    expect(parseFeed('')).toBeNull();
    expect(parseFeed(feedUrl({ access: 'yes' }))).toMatchObject({ access: false, seen: [], counts: [] });
  });

  it('우리 앱(TWA)이 연 경우만 믿음', () => {
    expect(fromOurApp('android-app://io.github.sansoll.myfavorites/')).toBe(true);
    expect(fromOurApp('https://evil.example/')).toBe(false);
    expect(fromOurApp('')).toBe(false);
    expect(fromOurApp('android-app://io.github.sansoll.myfavorites')).toBe(true);
    // 이름이 비슷한 다른 앱은 안 됨
    expect(fromOurApp('android-app://io.github.sansoll.myfavorites.evil/')).toBe(false);
    expect(fromOurApp('android-app://io.github.sansoll.myfavoritesx')).toBe(false);
  });

  it('소식은 # 뒤를 먼저 읽고, 여러 개면 마지막(앱이 붙인 것)을 씀', () => {
    const real = encodeURIComponent(JSON.stringify({ access: true }));
    const fake = encodeURIComponent(JSON.stringify({ access: false }));
    expect(feedFromLocation({ search: '', hash: `#/?af=${real}` })?.access).toBe(true);
    expect(feedFromLocation({ search: '', hash: `#/check?x=1&af=${real}` })?.access).toBe(true);
    // 링크에 미리 넣어 둔 가짜보다 앱이 맨 끝에 붙인 것
    expect(feedFromLocation({ search: '', hash: `#/?af=${fake}&af=${real}` })?.access).toBe(true);
    // 예전 앱(# 앞)
    expect(feedFromLocation({ search: `?af=${fake}&af=${real}`, hash: '#/' })?.access).toBe(true);
    expect(feedFromLocation({ search: '', hash: '#/check' })).toBeNull();
    // Java URLEncoder처럼 공백을 +로 보내도 읽음
    expect(feedFromLocation({ search: '', hash: '#/?af=%7B%22access%22%3A+true%7D' })?.access).toBe(true);
  });

  it('주소에서 소식을 지움(# 앞뒤 모두)', () => {
    window.history.replaceState(null, '', '/my-favorites/?af=1&k=2#/check?af=3&y=4');
    stripFeed();
    expect(window.location.search).toBe('?k=2');
    expect(window.location.hash).toBe('#/check?y=4');
    window.history.replaceState(null, '', '/my-favorites/#/?af=3');
    stripFeed();
    expect(window.location.hash).toBe('#/');
    window.history.replaceState(null, '', '/');
  });

  it('규칙 이름과 비교', () => {
    expect(ruleKey(BUBBLE, ' 가수 A ')).toBe(`${BUBBLE}|가수 A`);
    expect(sameRules(['a', 'b'], ['b', 'a', 'a'])).toBe(true);
    expect(sameRules(['a'], [])).toBe(false);
  });
});

describe('알림으로 자동 체크 (U4-5)', () => {
  it('앱과 보낸 사람을 고르면 규칙이 생기고, 끄면 사라짐', async () => {
    const a = await addTarget(db, '가수 A');
    const b = await addTarget(db, '가수 B');
    const x = await addCheckItem(db, a.id, '버블');
    const y = await addCheckItem(db, b.id, '버블');
    await setCheckAuto(db, x.id, { app: BUBBLE, label: '버블', who: ' 가수 A ' });
    await setCheckAuto(db, y.id, { app: BUBBLE, label: '버블', who: '' });
    expect((await db.checkItems.get(x.id))).toMatchObject({ notifyApp: BUBBLE, notifyLabel: '버블', notifyWho: '가수 A' });
    expect((await autoRules(db)).sort()).toEqual([`${BUBBLE}|`, `${BUBBLE}|가수 A`]);
    await setCheckAuto(db, y.id, null);
    expect(await db.checkItems.get(y.id)).not.toHaveProperty('notifyApp');
    expect(await autoRules(db)).toEqual([`${BUBBLE}|가수 A`]);
  });

  it('횟수 채우기: 새 날은 자동 체크, 직접 체크한 날은 횟수만, 지운 날은 그대로, 다시 받아도 더하지 않음, 미래는 버림', async () => {
    const a = await addTarget(db, '가수 A');
    const x = await addCheckItem(db, a.id, '버블');
    await setCheckAuto(db, x.id, { app: BUBBLE, label: '버블', who: '가수 A' });
    const r = `${BUBBLE}|가수 A`;
    const T = '2026-12-10';
    await toggleCheck(db, x.id, '2026-12-08', T); // 직접 체크
    const counts = [
      { rule: r, date: '2026-12-07', n: 2 },
      { rule: r, date: '2026-12-08', n: 4 },
      { rule: r, date: '2026-12-09', n: 1 },
      { rule: r, date: '2026-12-11', n: 9 },
      { rule: `${BUBBLE}|`, date: '2026-12-06', n: 5 },
    ];
    expect(await applyAutoCounts(db, counts, T)).toBe(2);
    expect([...(await checkedDates(db, x.id))].sort()).toEqual(['2026-12-07', '2026-12-08', '2026-12-09']);
    expect(Object.fromEntries(await dayCounts(db, x.id))).toEqual({ '2026-12-07': 2, '2026-12-08': 4, '2026-12-09': 1 });
    expect((await db.checkDays.where('date').equals('2026-12-08').first())?.source).toBe('manual');

    await toggleCheck(db, x.id, '2026-12-09', T); // 자동으로 들어온 날을 지움
    expect(await applyAutoCounts(db, [{ rule: r, date: '2026-12-09', n: 3 }, { rule: r, date: '2026-12-07', n: 3 }], T)).toBe(0);
    expect((await checkedDates(db, x.id)).has('2026-12-09')).toBe(false);
    expect((await dayCounts(db, x.id)).get('2026-12-07')).toBe(3);
    expect(await applyAutoCounts(db, [{ rule: r, date: '2026-12-07', n: 2 }], T)).toBe(0);
    expect((await dayCounts(db, x.id)).get('2026-12-07')).toBe(3);
  });

  it('앱 소식을 받으면 상태를 남기고 달력에 채움, 백업에는 상태를 넣지 않음', async () => {
    const a = await addTarget(db, '가수 A');
    const x = await addCheckItem(db, a.id, '버블');
    await setCheckAuto(db, x.id, { app: BUBBLE, label: '버블', who: '' });
    expect(await getAndroidState(db)).toBeNull();
    const day = new Date(Date.now() - 86_400_000);
    const d = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
    await receiveFeed(db, { access: true, seen: [{ pkg: BUBBLE, label: '버블' }], counts: [{ rule: `${BUBBLE}|`, date: d, n: 2 }], rules: [] }, 5);
    expect(await getAndroidState(db)).toEqual({ access: true, seen: [{ pkg: BUBBLE, label: '버블' }], rules: [], at: 5 });
    expect((await checkedDates(db, x.id)).has(d)).toBe(true);
    await markRulesSent(db, [`${BUBBLE}|`]);
    expect((await getAndroidState(db))?.rules).toEqual([`${BUBBLE}|`]);
    expect(LOCAL_KEYS).toContain('androidApp');
    const out = await exportData(db);
    expect(JSON.stringify(out)).not.toContain('"androidApp"');
  });
});
