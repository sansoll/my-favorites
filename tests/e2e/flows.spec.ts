import { expect, test, type Page } from '@playwright/test';
import { closePresetDialog } from './helpers';

/**
 * PLAN "통합 테스트" S1~S6, S8을 실제 화면으로 처음부터 끝까지 돌립니다.
 * (S7·S9~S12는 m7·m8·m9·m10에 있습니다.)
 */

async function addSinger(page: Page, name = '가수 A') {
  await page.getByRole('button', { name: '+ 대상 추가' }).click();
  const sheet = page.getByRole('dialog', { name: '새 대상' });
  await sheet.getByRole('textbox', { name: '이름' }).fill(name);
  await sheet.getByRole('radio', { name: '가수용' }).click();
  await sheet.getByRole('button', { name: '추가' }).click();
  await expect(sheet).toBeHidden();
}

/** 기록 화면에서 대상 → 분류 → 세부 → 금액 → (장소) → 저장 */
async function record(page: Page, o: { cat: string; det: string; keys: string[]; place?: string }) {
  await page.getByRole('list', { name: '대상' }).getByRole('button', { name: /가수 A/ }).click();
  await page.getByRole('button', { name: new RegExp(`^${o.cat}`) }).click();
  await page.getByRole('button', { name: new RegExp(`^${o.det}`) }).click();
  for (const k of o.keys) await page.getByRole('button', { name: k, exact: true }).click();
  if (o.place) {
    await page.getByRole('button', { name: /^장소/ }).click();
    const sheet = page.getByRole('dialog', { name: '어디였나요?' });
    await sheet.getByRole('tab', { name: '해외' }).click();
    await sheet.getByRole('textbox', { name: '장소 검색어' }).fill(o.place);
    await sheet.getByRole('button', { name: /이름만 남기기/ }).click();
  }
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: '저장했어요' })).toBeVisible();
}

const homeTotal = (page: Page) => page.getByRole('link', { name: /이번 달 지출/ });

async function expectStatsTotal(page: Page, won: string) {
  await page.getByRole('link', { name: '통계' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '통계' })).toBeVisible();
  await expect(page.getByText('이번 달 총액').locator('..')).toContainText(won);
}

async function recordCount(page: Page) {
  return page.evaluate(async () => {
    const req = indexedDB.open('my-favorites');
    const db: IDBDatabase = await new Promise((res) => { req.onsuccess = () => res(req.result); });
    const n = await new Promise<number>((res) => { const r = db.transaction('records').objectStore('records').count(); r.onsuccess = () => res(r.result); });
    db.close();
    return n;
  });
}

test('S1 첫 실행 → 대상 추가(프리셋) → 기록 저장 → 첫 화면·내역·통계 금액이 모두 맞음', async ({ page }) => {
  await page.goto('./');
  await closePresetDialog(page, true);
  await addSinger(page);
  await record(page, { cat: '행사', det: '콘서트', keys: ['1', '5', '4', '00', '0'] });
  await record(page, { cat: '상품', det: '굿즈', keys: ['2', '0', '00', '0'] });

  await expect(homeTotal(page)).toContainText('174,000원');
  await page.getByRole('link', { name: '내역' }).click();
  await expect(page.getByRole('link', { name: /행사 › 콘서트/ })).toContainText('154,000원');
  await expect(page.getByRole('link', { name: /상품 › 굿즈/ })).toContainText('20,000원');
  await expectStatsTotal(page, '174,000원');
  await expect(page.getByRole('region', { name: '대상 랭킹' })).toContainText('174,000원');
});

test('S2 기록 수정으로 환불 → 첫 화면·내역·통계가 줄어듦', async ({ page }) => {
  await page.goto('./');
  await closePresetDialog(page, true);
  await addSinger(page);
  await record(page, { cat: '행사', det: '콘서트', keys: ['1', '5', '4', '00', '0'] });

  await page.getByRole('link', { name: '내역' }).click();
  await page.getByRole('link', { name: /행사 › 콘서트/ }).click();
  await page.getByRole('button', { name: '수정' }).click();
  await page.getByRole('textbox', { name: '환불 금액' }).fill('54000');
  await expect(page.getByText('집계 금액').locator('..')).toContainText('100,000원');
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: '저장했어요' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '기록 상세' })).toBeVisible();

  await page.getByRole('link', { name: '뒤로' }).click();
  const row = page.getByRole('link', { name: /행사 › 콘서트/ });
  await expect(row).toContainText('100,000원');
  await expect(row).toContainText('환불 54,000원');
  await page.getByRole('link', { name: '기록' }).click();
  await expect(homeTotal(page)).toContainText('100,000원');
  await expectStatsTotal(page, '100,000원');

  // 환불이 결제보다 크면 저장할 수 없음
  await page.getByRole('link', { name: '내역' }).click();
  await page.getByRole('link', { name: /행사 › 콘서트/ }).click();
  await page.getByRole('button', { name: '수정' }).click();
  await page.getByRole('textbox', { name: '환불 금액' }).fill('200000');
  await expect(page.getByRole('alert')).toContainText('환불 금액은 결제 금액보다 클 수 없어요');
  await expect(page.getByRole('button', { name: '저장', exact: true })).toBeDisabled();
});

test('S3 분류 삭제 → 기록이 기타 › 기타로, 내역에 이전 이름, 금액은 그대로', async ({ page }) => {
  await page.goto('./');
  await closePresetDialog(page, true);
  await addSinger(page);
  await record(page, { cat: '행사', det: '콘서트', keys: ['1', '5', '4', '00', '0'] });

  await page.getByRole('list', { name: '대상' }).getByRole('button', { name: /가수 A/ }).click();
  await page.getByRole('button', { name: '편집' }).click();
  await page.getByRole('button', { name: '행사 메뉴' }).click();
  await page.getByRole('button', { name: '행사 삭제' }).click();
  const confirm = page.getByRole('alertdialog', { name: /행사를 삭제할까요/ });
  await expect(confirm).toContainText('기록 1건은 가수 A › 기타 › 기타로 옮겨지고');
  await confirm.getByRole('button', { name: '삭제' }).click();
  await expect(page.getByRole('status').filter({ hasText: '행사를 삭제했어요' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^행사/ })).toHaveCount(0);

  await page.getByRole('link', { name: '내역' }).click();
  const row = page.getByRole('link', { name: /기타 › 행사 > 콘서트/ });
  await expect(row).toContainText('154,000원');
  await row.click();
  await expect(page.getByText('기타 내용').locator('..')).toContainText('행사 > 콘서트');
  await page.getByRole('link', { name: '뒤로' }).click();
  await page.getByRole('link', { name: '기록' }).click();
  await expect(homeTotal(page)).toContainText('154,000원');
});

test('S4 정기 결제 등록 → 다음 달이 된 것처럼 열기 → 기록 생성, 두 번 열어도 한 건', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-15T10:00:00'));
  await page.goto('./');
  await closePresetDialog(page, true);
  await addSinger(page);

  await page.getByRole('link', { name: '설정' }).click();
  await page.getByRole('link', { name: /정기 결제/ }).click();
  await page.getByRole('button', { name: '+ 정기 결제 추가' }).click();
  const sheet = page.getByRole('dialog', { name: '정기 결제 추가' });
  await sheet.getByRole('radio', { name: '가수 A' }).click();
  await sheet.getByRole('radio', { name: '멤버십' }).click();
  await sheet.getByRole('radio', { name: '버블' }).click();
  await sheet.getByRole('textbox', { name: '금액' }).fill('4500');
  await sheet.getByRole('combobox', { name: '결제일' }).selectOption('20');
  await sheet.getByRole('button', { name: '저장' }).click();
  await page.getByRole('dialog', { name: '이번 달은 어떻게 할까요?' }).getByRole('button', { name: /다음 달부터/ }).click();
  await expect(page.getByRole('list', { name: '정기 결제' })).toContainText('매달 20일');
  expect(await recordCount(page)).toBe(0);

  // 다음 달 결제일 다음 날 앱을 엶
  await page.clock.setFixedTime(new Date('2026-12-21T10:00:00'));
  await page.goto('./');
  await expect(homeTotal(page)).toContainText('4,500원');
  await page.getByRole('link', { name: '내역' }).click();
  await expect(page.getByRole('heading', { level: 2, name: '12월 20일' })).toBeVisible();
  await expect(page.getByRole('link', { name: /멤버십 › 버블/ })).toContainText('4,500원');

  await page.reload();
  await page.reload();
  await expect(page.getByRole('link', { name: /멤버십 › 버블/ })).toHaveCount(1);
  expect(await recordCount(page)).toBe(1);
});

test('S5 체크 항목 만들기 → 오늘 체크 → 달력·집계 반영 → 해제', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-30T10:00:00'));
  await page.goto('./');
  await closePresetDialog(page, true);
  await addSinger(page);

  await page.getByRole('link', { name: '체크 항목 만들기' }).click();
  await page.getByRole('button', { name: '항목 관리' }).click();
  const sheet = page.getByRole('dialog', { name: '체크 항목' });
  await sheet.getByRole('textbox', { name: '체크 항목 이름' }).fill('버블');
  await sheet.getByRole('button', { name: '추가' }).click();
  await sheet.getByRole('button', { name: '닫기' }).click();
  await page.getByRole('link', { name: '뒤로' }).click();

  const todayBtn = page.getByRole('button', { name: /가수 A · 버블/ });
  await todayBtn.click();
  await expect(page.getByRole('status')).toContainText('가수 A · 버블 오늘 체크했어요 ✓');

  await page.getByRole('link', { name: '달력' }).click();
  await expect(page.getByText('1일 체크했어요')).toBeVisible();
  await expect(page.getByText('2026년 1일')).toBeVisible();
  const cell = page.getByRole('button', { name: '11월 30일 오늘 체크함' });
  await expect(cell).toBeVisible();

  // 달력에서 해제
  await cell.click();
  await expect(page.getByRole('status').filter({ hasText: '11월 30일 체크를 지웠어요' })).toBeVisible();
  await expect(page.getByText('0일 체크했어요')).toBeVisible();
  await expect(page.getByRole('button', { name: '11월 30일 오늘', exact: true })).toBeVisible();

  // 첫 화면에서도 체크 → 해제가 됨
  await page.getByRole('link', { name: '뒤로' }).click();
  await todayBtn.click();
  await expect(page.getByRole('status').filter({ hasText: '오늘 체크했어요' })).toBeVisible();
  await todayBtn.click();
  await expect(page.getByRole('status').filter({ hasText: '오늘 체크를 지웠어요' })).toBeVisible();
  await page.getByRole('link', { name: '달력' }).click();
  await expect(page.getByText('0일 체크했어요')).toBeVisible();
});

test('S6 기록에 장소 → 다녀온 곳 1번 → 같은 날 다른 기록에 같은 장소 → 여전히 1번', async ({ page }) => {
  await page.goto('./');
  await closePresetDialog(page, true);
  await addSinger(page);
  await record(page, { cat: '행사', det: '콘서트', keys: ['5', '0', '00'], place: '우리 동네 카페' });

  await page.getByRole('link', { name: '통계' }).click();
  await page.getByRole('link', { name: '다녀온 곳' }).click();
  await expect(page.getByRole('button', { name: /우리 동네 카페/ })).toContainText('1번');

  await page.getByRole('link', { name: '기록' }).click();
  await record(page, { cat: '상품', det: '굿즈', keys: ['3', '00', '0'], place: '우리 동네 카페' });
  await page.getByRole('link', { name: '통계' }).click();
  await page.getByRole('link', { name: '다녀온 곳' }).click();
  const place = page.getByRole('button', { name: /우리 동네 카페/ });
  await expect(place).toHaveCount(1);
  await expect(place).toContainText('1번');
  await expect(place).not.toContainText('2번');
  await place.click();
  const list = page.getByRole('list', { name: '우리 동네 카페 기록' });
  await expect(list).toContainText('5,000원');
  await expect(list).toContainText('3,000원');
});

test('S8 인터넷 없이 기록·체크 → 다시 열어도 남아 있음', async ({ page, context }) => {
  await page.goto('./');
  await closePresetDialog(page, true);
  await addSinger(page);
  await page.getByRole('link', { name: '체크 항목 만들기' }).click();
  await page.getByRole('button', { name: '항목 관리' }).click();
  const sheet = page.getByRole('dialog', { name: '체크 항목' });
  await sheet.getByRole('textbox', { name: '체크 항목 이름' }).fill('버블');
  await sheet.getByRole('button', { name: '추가' }).click();
  await sheet.getByRole('button', { name: '닫기' }).click();
  await page.getByRole('link', { name: '뒤로' }).click();

  // 서비스 워커가 준비된 뒤 인터넷을 끊고 다시 엶
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: '기록' })).toBeVisible();

  await record(page, { cat: '행사', det: '콘서트', keys: ['1', '5', '4', '00', '0'] });
  await page.getByRole('button', { name: /가수 A · 버블/ }).click();
  await expect(page.getByRole('status').filter({ hasText: '오늘 체크했어요' })).toBeVisible();

  // 인터넷 없이 다시 열어도 그대로
  await page.reload();
  await expect(homeTotal(page)).toContainText('154,000원');
  await page.getByRole('link', { name: '달력' }).click();
  await expect(page.getByText('1일 체크했어요')).toBeVisible();
  await page.getByRole('link', { name: '내역' }).click();
  await expect(page.getByRole('link', { name: /행사 › 콘서트/ })).toContainText('154,000원');
  await context.setOffline(false);
});

test('사진을 넣으면 촬영 위치(EXIF) 정보는 빼고 저장 (U4-4 · 저장과 내보내기)', async ({ page }) => {
  await page.goto('./');
  await closePresetDialog(page);
  await page.getByRole('button', { name: '+ 대상 추가' }).click();
  const add = page.getByRole('dialog', { name: '새 대상' });
  await add.getByRole('textbox', { name: '이름' }).fill('가수 A');
  await add.getByRole('button', { name: '추가' }).click();
  await page.getByRole('link', { name: '체크 항목 만들기' }).click();
  await page.getByRole('button', { name: '항목 관리' }).click();
  const sheet = page.getByRole('dialog', { name: '체크 항목' });
  await sheet.getByRole('textbox', { name: '체크 항목 이름' }).fill('버블');
  await sheet.getByRole('button', { name: '추가' }).click();
  await sheet.getByRole('button', { name: '닫기' }).click();

  // 위치 정보가 든 JPEG 만들기: 캔버스 JPEG 맨 앞(SOI 뒤)에 EXIF(APP1) 조각을 끼워 넣음
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 40; c.height = 30;
    const x = c.getContext('2d')!;
    x.fillStyle = '#d9487a'; x.fillRect(0, 0, 40, 30);
    return c.toDataURL('image/jpeg').split(',')[1];
  });
  const jpeg = Buffer.from(b64, 'base64');
  const tiff = Buffer.concat([Buffer.from('MM\0*', 'binary'), Buffer.from([0, 0, 0, 8, 0, 0, 0, 0, 0, 0]), Buffer.from('GPS-SECRET-37.5199,127.1268')]);
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'binary'), tiff]);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 0xff]), body]);
  const withGps = Buffer.concat([jpeg.subarray(0, 2), app1, jpeg.subarray(2)]);
  expect(withGps.includes('GPS-SECRET')).toBe(true);

  await page.getByRole('button', { name: '+ 달력 표지 사진 넣기' }).click();
  const cover = page.getByRole('dialog', { name: /달력 표지/ });
  await cover.getByLabel('사진 넣기').setInputFiles({ name: 'gps.jpg', mimeType: 'image/jpeg', buffer: withGps });
  await expect(page.getByRole('status')).toContainText('표지 사진을 넣었어요');

  const saved = await page.evaluate(async () => {
    const req = indexedDB.open('my-favorites');
    const db: IDBDatabase = await new Promise((res) => { req.onsuccess = () => res(req.result); });
    const rows = await new Promise<{ data: Blob }[]>((res) => { const r = db.transaction('blobs').objectStore('blobs').getAll(); r.onsuccess = () => res(r.result); });
    db.close();
    const bytes = new Uint8Array(await rows[0].data.arrayBuffer());
    return { n: rows.length, text: Array.from(bytes, (b) => String.fromCharCode(b)).join('') };
  });
  expect(saved.n).toBe(1);
  expect(saved.text.startsWith('\xff\xd8')).toBe(true);
  expect(saved.text).not.toContain('GPS-SECRET');
  expect(saved.text).not.toContain('Exif');
});
