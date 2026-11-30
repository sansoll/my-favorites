import { expect, test } from '@playwright/test';
import { closePresetDialog } from './helpers';

test('설정 > 버그 신고 → 직전 화면·기기 정보가 담긴 GitHub 새 이슈 창이 열림', async ({ page }) => {
  // 실제 GitHub로 나가지 않도록 창 열기를 가로챕니다.
  await page.addInitScript(() => {
    (window as unknown as { __opened: string[] }).__opened = [];
    window.open = ((u: string) => { (window as unknown as { __opened: string[] }).__opened.push(String(u)); return null; }) as typeof window.open;
  });
  await page.goto('./');
  await closePresetDialog(page);
  await page.getByRole('link', { name: '통계' }).click();
  await page.getByRole('link', { name: '설정' }).click();
  await page.getByRole('button', { name: /버그 신고/ }).click();
  const dlg = page.getByRole('dialog', { name: '버그 신고' });
  await expect(dlg.getByRole('textbox', { name: '어느 화면에서' })).toHaveValue('통계');
  await dlg.getByRole('textbox', { name: '어떤 문제가 있었나요?' }).fill('막대가 안 보여요');
  await dlg.getByRole('button', { name: 'GitHub에 올리기' }).click();
  const opened = await page.evaluate(() => (window as unknown as { __opened: string[] }).__opened);
  expect(opened).toHaveLength(1);
  const u = new URL(opened[0]);
  expect(u.href).toContain('https://github.com/sansoll/my-favorites/issues/new');
  expect(u.searchParams.get('title')).toBe('[버그 신고] 막대가 안 보여요');
  const body = u.searchParams.get('body') ?? '';
  expect(body).toContain('### 어느 화면에서\n통계');
  expect(body).toMatch(/- 앱 버전: \d+\.\d+\.\d+/);
  expect(body).toContain('홈 화면 앱으로 실행: 아니요');
});
