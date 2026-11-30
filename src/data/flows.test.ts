/**
 * 통합 흐름 S1~S8을 저장소 단위로 이어서 확인합니다(PLAN "통합 테스트").
 * 같은 흐름은 tests/e2e/flows.spec.ts에서 실제 화면으로도 돌립니다.
 */
import { checkCounts } from '../domain/check';
import { nextTargetColor, TARGET_COLORS } from '../domain/colors';
import { groupHistory } from '../domain/history';
import { computeStats, computeVisits } from '../domain/stats';
import { monthTotals, net } from '../domain/totals';
import { recordPath, type Lookups } from '../hooks/useLookups';
import { freshDb } from '../test/db';
import { FavoritesDB, setDb } from './db';
import { addCheckItem, checkedDates, checkedOn, toggleCheck } from './repo/checks';
import { deleteCategory, updateRecord, type RecordEdit } from './repo/edit';
import { addTarget, ensureInitialData, listCategories, listDetails } from './repo/lists';
import { namePlace } from './repo/places';
import { createBasePresets, listPresets } from './repo/presets';
import { saveRecord } from './repo/records';
import { addRecurring, generateRecurring } from './repo/recurring';
import type { SpendRecord } from './types';

let db: FavoritesDB;
beforeEach(async () => { db = freshDb(); await ensureInitialData(db); });

async function lookups(): Promise<Lookups> {
  const [t, c, d] = await Promise.all([db.targets.toArray(), db.categories.toArray(), db.details.toArray()]);
  return { targets: new Map(t.map((x) => [x.id, x])), categories: new Map(c.map((x) => [x.id, x])), details: new Map(d.map((x) => [x.id, x])) };
}

/** 가수용 프리셋으로 대상을 만들고 `행사 › 콘서트`, `멤버십 › 버블`을 돌려줍니다. */
async function singer(name = '가수 A') {
  if (!(await listPresets(db)).length) await createBasePresets(db, ['가수용']);
  const t = await addTarget(db, name, (await listPresets(db))[0]);
  const cats = await listCategories(db, t.id);
  const event = cats.find((c) => c.name === '행사')!;
  const member = cats.find((c) => c.name === '멤버십')!;
  const concert = (await listDetails(db, event.id)).find((d) => d.name === '콘서트')!;
  const bubble = (await listDetails(db, member.id)).find((d) => d.name === '버블')!;
  return { t, cats, event, concert, member, bubble, catEtc: cats.find((c) => c.isEtc)! };
}

/** 첫 화면(이번 달), 내역(이번 달), 통계(이번 달) 세 곳의 금액 */
async function threeTotals(month: string, todayStr: string) {
  const recs = await db.records.toArray();
  const l = await lookups();
  const home = monthTotals(recs, month).total;
  const history = groupHistory(recs, { targetId: null, period: 'thisMonth' }, todayStr).flatMap((g) => g.records).reduce((a, r) => a + net(r), 0);
  const [y, m] = month.split('-').map(Number);
  const stats = computeStats(recs, l, { mode: 'month', y, m }).total;
  return { home, history, stats };
}

const editOf = (r: SpendRecord, p: Partial<RecordEdit>): RecordEdit => ({
  date: r.date, targetId: r.targetId, categoryId: r.categoryId, detailId: r.detailId, paid: r.paid, refund: r.refund, memo: r.memo, etcText: r.etcText, placeId: r.placeId, ...p,
});

describe('통합 흐름 (단위로 이어 붙이기)', () => {
  it('S1 프리셋 대상 → 기록 저장 → 첫 화면·내역·통계 금액이 모두 같음', async () => {
    const { t, event, concert } = await singer();
    await saveRecord(db, { targetId: t.id, categoryId: event.id, detailId: concert.id, paid: 154000, date: '2026-11-13' });
    await saveRecord(db, { targetId: t.id, categoryId: event.id, paid: 20000, date: '2026-11-20' });
    await saveRecord(db, { targetId: t.id, categoryId: event.id, paid: 99000, date: '2026-10-31' }); // 다른 달
    expect(await threeTotals('2026-11', '2026-11-25')).toEqual({ home: 174000, history: 174000, stats: 174000 });
    const s = computeStats(await db.records.toArray(), await lookups(), { mode: 'month', y: 2026, m: 11 });
    expect(s.targets[0]).toMatchObject({ name: '가수 A', amount: 174000, rank: 1 });
  });

  it('S2 기록 수정으로 환불 → 세 곳 모두 줄고, 전액 환불이면 0원이지만 기록은 남음', async () => {
    const { t, event, concert } = await singer();
    const r = await saveRecord(db, { targetId: t.id, categoryId: event.id, detailId: concert.id, paid: 154000, date: '2026-11-13' });
    await updateRecord(db, r.id, editOf(r, { refund: 54000 }));
    expect(await threeTotals('2026-11', '2026-11-25')).toEqual({ home: 100000, history: 100000, stats: 100000 });
    await updateRecord(db, r.id, editOf(r, { refund: 154000 }));
    expect(await threeTotals('2026-11', '2026-11-25')).toEqual({ home: 0, history: 0, stats: 0 });
    expect(await db.records.count()).toBe(1);
  });

  it('S3 분류 삭제 → 기록이 기타 › 기타, 내역에 이전 이름, 금액은 그대로', async () => {
    const { t, event, concert, catEtc } = await singer();
    const r = await saveRecord(db, { targetId: t.id, categoryId: event.id, detailId: concert.id, paid: 154000, date: '2026-11-13' });
    const before = await threeTotals('2026-11', '2026-11-25');
    await deleteCategory(db, event.id);
    const moved = (await db.records.get(r.id))!;
    expect(moved.categoryId).toBe(catEtc.id);
    expect(recordPath(await lookups(), moved)).toBe('기타 › 행사 > 콘서트');
    expect(await threeTotals('2026-11', '2026-11-25')).toEqual(before);
  });

  it('S4 정기 결제 등록(다음 달부터) → 다음 달에 열면 한 건, 두 번 열어도 한 건', async () => {
    const { t, member, bubble } = await singer();
    await addRecurring(db, { targetId: t.id, categoryId: member.id, detailId: bubble.id, amount: 4500, day: 20 }, 'nextMonth', '2026-11-15');
    expect(await db.records.count()).toBe(0);
    await generateRecurring(db, '2026-11-30'); // 같은 달에 다시 열기
    expect(await db.records.count()).toBe(0);
    await generateRecurring(db, '2026-12-01'); // 다음 달 첫 실행: 결제일 전이면 예정 기록
    await generateRecurring(db, '2026-12-21');
    const recs = await db.records.toArray();
    expect(recs.map((r) => [r.date, r.paid, r.detailId])).toEqual([['2026-12-20', 4500, bubble.id]]);
    expect(monthTotals(recs, '2026-12').total).toBe(4500);
  });

  it('S5 체크 항목 → 오늘 체크 → 달력·집계 반영 → 해제하면 0', async () => {
    const { t } = await singer();
    const x = await addCheckItem(db, t.id, '버블');
    expect(await toggleCheck(db, x.id, '2026-11-30', '2026-11-30')).toBe(true);
    expect((await checkedOn(db, [x.id], '2026-11-30')).has(x.id)).toBe(true);
    expect(checkCounts(await checkedDates(db, x.id), '2026-11')).toEqual({ month: 1, prevMonth: 0, year: 1 });
    expect(await toggleCheck(db, x.id, '2026-11-30', '2026-11-30')).toBe(false);
    expect((await checkedOn(db, [x.id], '2026-11-30')).has(x.id)).toBe(false);
    expect(checkCounts(await checkedDates(db, x.id), '2026-11')).toEqual({ month: 0, prevMonth: 0, year: 0 });
  });

  it('S6 기록에 장소 → 1번, 같은 날 다른 기록에 같은 장소 → 여전히 1번, 다른 날이면 2번', async () => {
    const { t, event, concert } = await singer();
    const p = await namePlace(db, '우리 동네 카페');
    const visits = async () => computeVisits(await db.records.toArray(), new Map((await db.places.toArray()).map((x) => [x.id, x])), 2026, 'count');
    await saveRecord(db, { targetId: t.id, categoryId: event.id, detailId: concert.id, paid: 5000, date: '2026-11-13', placeId: p.id });
    expect((await visits()).map((v) => [v.place.name, v.count])).toEqual([['우리 동네 카페', 1]]);
    await saveRecord(db, { targetId: t.id, categoryId: event.id, paid: 3000, date: '2026-11-13', placeId: p.id });
    expect((await visits())[0]).toMatchObject({ count: 1, spend: 8000 });
    // 같은 이름으로 다시 남겨도 같은 장소로 묶임
    expect((await namePlace(db, '우리 동네 카페')).id).toBe(p.id);
    await saveRecord(db, { targetId: t.id, categoryId: event.id, paid: 1000, date: '2026-11-14', placeId: p.id });
    expect((await visits())[0]).toMatchObject({ count: 2, spend: 9000 });
  });

  it('S8 기록·체크를 저장하고 앱을 다시 열어도(저장소를 닫았다 열기) 남아 있음', async () => {
    const { t, event } = await singer();
    await saveRecord(db, { targetId: t.id, categoryId: event.id, paid: 5000, date: '2026-11-30' });
    const x = await addCheckItem(db, t.id, '버블');
    await toggleCheck(db, x.id, '2026-11-30', '2026-11-30');
    const name = db.name;
    db.close();
    const again = new FavoritesDB(name);
    setDb(again);
    expect((await again.records.toArray()).map((r) => r.paid)).toEqual([5000]);
    expect([...(await checkedDates(again, x.id))]).toEqual(['2026-11-30']);
    again.close();
  });
});

describe('대상 색 (U1-1 보조)', () => {
  it('안 쓴 색을 차례로 고르고, 다 쓰면 돌아가며 씀', () => {
    expect(nextTargetColor([])).toBe(TARGET_COLORS[0]);
    expect(nextTargetColor([TARGET_COLORS[0], TARGET_COLORS[2]])).toBe(TARGET_COLORS[1]);
    expect(nextTargetColor([...TARGET_COLORS])).toBe(TARGET_COLORS[0]);
    expect(nextTargetColor([...TARGET_COLORS, TARGET_COLORS[0]])).toBe(TARGET_COLORS[1]);
  });
});
