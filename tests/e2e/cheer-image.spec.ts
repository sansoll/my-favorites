import { expect, test, type Page } from '@playwright/test';
import { closePresetDialog } from './helpers';

// 이미지의 가사는 테스트용으로 지어낸 글입니다.
const fixture = (n: string) => `tests/e2e/fixtures/${n}.png`;

async function openNewSong(page: Page) {
  await page.goto('./');
  await closePresetDialog(page);
  await page.getByRole('button', { name: '+ 대상 추가' }).click();
  const add = page.getByRole('dialog', { name: '새 대상' });
  await add.getByRole('textbox', { name: '이름' }).fill('가수 A');
  await add.getByRole('button', { name: '추가' }).click();
  await page.getByRole('link', { name: '응원법' }).click();
  await page.getByRole('button', { name: '+ 곡 추가' }).click();
  return page.getByRole('dialog', { name: '곡 추가' });
}

test('응원법 이미지 → 색으로 떼창 찾기 → 색마다 종류 고르기 → 글자 고치기 → 저장 (U8-8)', async ({ page }) => {
  test.setTimeout(90_000);
  const outside: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith('http://localhost:4173/') && !/^(blob|data):/.test(r.url())) outside.push(r.url()); });
  const dlg = await openNewSong(page);
  await dlg.getByRole('textbox', { name: '제목' }).fill('곡 1');
  await dlg.locator('input[type=file]').setInputFiles(fixture('cheer-colored'));
  const review = dlg.getByRole('region', { name: '이미지에서 읽은 응원법' });
  await expect(review).toBeVisible({ timeout: 60_000 });

  // 분홍은 떼창 그대로, 파랑은 추가 응원으로
  await expect(review.getByRole('radiogroup', { name: /찾은 색/ })).toHaveCount(2);
  await expect(review.getByRole('button', { name: '함께, 떼창' })).toBeVisible();
  await expect(review.getByRole('button', { name: '우리, 일반 가사' })).toBeVisible();
  await review.getByRole('radiogroup', { name: '찾은 색 2' }).getByRole('radio', { name: '추가 응원' }).click();
  await review.getByRole('button', { name: '우리, 일반 가사' }).click();
  await review.getByRole('textbox', { name: '고칠 단어' }).fill('너희');
  await review.getByRole('button', { name: '적용' }).click();
  if (process.env.SHOT) { await page.getByRole('status').waitFor({ state: 'detached' }).catch(() => undefined); await review.getByText('찾은 색을').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOT}-review.png` }); }
  await dlg.getByRole('button', { name: '저장하고 응원법 표시하기' }).click();
  await page.getByRole('button', { name: '완료' }).click();

  const lyrics = page.getByLabel('가사', { exact: true });
  await expect(lyrics.locator('mark').filter({ hasText: '함께' })).toHaveCount(1);
  await expect(lyrics.locator('mark').filter({ hasText: '너희' })).toHaveCount(0);
  await expect(lyrics.getByText('너희', { exact: true })).toBeVisible();
  await expect(lyrics.getByText('「 하나! 둘! 셋! 넷! 」')).toBeVisible();
  await expect(lyrics.getByText('「가수에이!」')).toBeVisible();
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-song.png` });
  // 이미지와 글자 읽기 파일은 다른 사이트와 주고받지 않음
  expect(outside).toEqual([]);
});

test('하이라이트 이미지, 그리고 한 번 쓴 뒤에는 인터넷이 없어도 읽힘', async ({ page, context }) => {
  test.setTimeout(120_000);
  const dlg = await openNewSong(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.waitForFunction(() => !!navigator.serviceWorker.controller || (location.reload(), false)).catch(() => undefined);
  const again = page.getByRole('button', { name: '+ 곡 추가' });
  if (!(await dlg.isVisible())) await again.click();
  await dlg.locator('input[type=file]').setInputFiles(fixture('cheer-highlight'));
  const review = dlg.getByRole('region', { name: '이미지에서 읽은 응원법' });
  await expect(review).toBeVisible({ timeout: 60_000 });
  await expect(review.getByRole('button', { name: '달려갈래, 떼창' })).toBeVisible();
  await expect(review.getByRole('button', { name: '손을, 일반 가사' })).toBeVisible();
  await review.getByRole('button', { name: '이미지 빼기' }).click();
  await context.setOffline(true);
  await dlg.locator('input[type=file]').setInputFiles(fixture('cheer-colored'));
  await expect(review.getByRole('button', { name: '함께, 떼창' })).toBeVisible({ timeout: 60_000 });
});

test.describe('글자 읽기 파일을 받지 못할 때', () => {
  test.use({ serviceWorkers: 'block' });
  for (const [what, url] of [['글자 자료', '**/ocr/**/kor.traineddata.gz'], ['프로그램', '**/ocr/**/tesseract-core*'], ['작업자', '**/ocr/**/worker.min.js']] as const) {
    test(`${what}: 못 받으면 멈춰 있지 않고 알려 줌`, async ({ page }) => {
      await page.route(url, (r) => r.abort());
      const dlg = await openNewSong(page);
      await dlg.locator('input[type=file]').setInputFiles(fixture('cheer-colored'));
      await expect(dlg.getByRole('alert')).toContainText('인터넷에 연결하고', { timeout: 20_000 });
      await expect(dlg.getByLabel('응원법 이미지로 채우기')).toBeAttached();
    });
  }
});
