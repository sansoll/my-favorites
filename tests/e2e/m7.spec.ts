import { expect, test } from '@playwright/test';
import { closePresetDialog } from './helpers';

test('백업 내보내기(사진 포함) → 모든 데이터 지우기 → 불러오기 → 사진까지 그대로 (S7), 보안 정책 위반 없음', async ({ page }) => {
  const violations: string[] = [];
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) violations.push(m.text()); });
  await page.goto('./');
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain("default-src 'self'");
  await closePresetDialog(page);

  await page.getByRole('button', { name: '+ 대상 추가' }).click();
  const add = page.getByRole('dialog', { name: '새 대상' });
  await add.getByRole('textbox', { name: '이름' }).fill('가수 A');
  await add.getByRole('button', { name: '추가' }).click();
  await page.getByRole('list', { name: '대상' }).getByRole('button', { name: /가수 A/ }).click();
  await page.getByRole('button', { name: /^기타/ }).click();
  await page.getByRole('button', { name: /^기타/ }).click();
  for (const k of ['7', '00', '0']) await page.getByRole('button', { name: k, exact: true }).click();
  await page.getByRole('button', { name: '저장' }).click();
  await expect(page.getByRole('status').filter({ hasText: '저장했어요' })).toBeVisible();

  // 사진 하나를 저장소에 바로 넣어 둡니다(사진·글꼴도 넣기 확인용)
  const bytes = [255, 216, 255, 0, 1, 2, 128, 250, 255, 217];
  await page.evaluate(async (b) => {
    const req = indexedDB.open('my-favorites');
    const db: IDBDatabase = await new Promise((res) => { req.onsuccess = () => res(req.result); });
    await new Promise((res) => { const t = db.transaction('blobs', 'readwrite'); t.objectStore('blobs').put({ id: 'p1', kind: 'photo', name: 'p', data: new Blob([new Uint8Array(b)], { type: 'image/jpeg' }), width: 2, height: 2 }); t.oncomplete = res; });
    db.close();
  }, bytes);

  await page.getByRole('link', { name: '설정' }).click();
  await page.getByRole('button', { name: /폰 바꿀 때 데이터 옮기기/ }).click();
  await page.getByRole('dialog', { name: '폰 바꿀 때 데이터 옮기기' }).getByRole('button', { name: '지금 백업 내보내기' }).click();
  const exp = page.getByRole('dialog', { name: '백업 내보내기' });
  await expect(exp.getByRole('switch', { name: '사진·글꼴도 넣기' })).toHaveAttribute('aria-checked', 'true');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    exp.getByRole('button', { name: '이 폰에 저장' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^my-favorites-.*\.json$/);
  const file = await download.path();

  await page.getByRole('button', { name: /모든 데이터 지우기/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: '모두 지우기' }).click();
  await expect(page.getByRole('list', { name: '대상' })).not.toContainText('가수 A');

  await page.getByRole('link', { name: '설정' }).click();
  await page.getByLabel('불러올 파일').setInputFiles(file);
  await page.getByRole('alertdialog', { name: '지금 데이터를 덮어쓸까요?' }).getByRole('button', { name: '덮어쓰기' }).click();
  await expect(page.getByRole('status').filter({ hasText: '불러왔어요' })).toBeVisible();

  await page.getByRole('link', { name: '기록', exact: true }).click();
  await expect(page.getByRole('list', { name: '대상' })).toContainText('가수 A');
  await page.getByRole('link', { name: '내역' }).click();
  await expect(page.getByText('7,000원').first()).toBeVisible();
  // 사진 내용이 바이트 그대로 돌아옴
  const back = await page.evaluate(async () => {
    const req = indexedDB.open('my-favorites');
    const db: IDBDatabase = await new Promise((res) => { req.onsuccess = () => res(req.result); });
    const row = await new Promise<{ data: Blob; width: number }>((res) => { const r = db.transaction('blobs').objectStore('blobs').get('p1'); r.onsuccess = () => res(r.result); });
    db.close();
    return { type: row.data.type, width: row.width, bytes: Array.from(new Uint8Array(await row.data.arrayBuffer())) };
  });
  expect(back).toEqual({ type: 'image/jpeg', width: 2, bytes });
  expect(violations).toEqual([]);
});
