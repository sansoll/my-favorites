import { expect, test } from '@playwright/test';
import { closePresetDialog } from './helpers';

test('설정 › 프리셋: 이름 바꾸기 → 지우기(취소·확인) → 앱을 다시 열어도 유지', async ({ page }) => {
  await page.goto('./');
  await closePresetDialog(page, true);
  await page.getByRole('link', { name: '설정', exact: true }).click();
  await page.getByRole('link', { name: /^프리셋/ }).click();
  await expect(page.getByRole('tab', { name: '가수용' })).toHaveAttribute('aria-selected', 'true');

  await page.getByRole('button', { name: '이름 바꾸기' }).tap();
  const sheet = page.getByRole('dialog', { name: '프리셋 이름 바꾸기' });
  await expect(sheet.getByLabel('이름')).toHaveValue('가수용');
  await sheet.getByLabel('이름').fill('배우용');
  await sheet.getByRole('button', { name: '바꾸기' }).tap();
  await expect(sheet.getByRole('alert')).toHaveText('같은 이름이 이미 있어요.');
  await sheet.getByLabel('이름').fill('아이돌용');
  await sheet.getByRole('button', { name: '바꾸기' }).tap();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('tab', { name: '아이돌용' })).toHaveAttribute('aria-selected', 'true');

  await page.getByRole('button', { name: '프리셋 지우기' }).tap();
  const ask = page.getByRole('alertdialog', { name: '아이돌용 프리셋을 지울까요?' });
  await ask.getByRole('button', { name: '취소' }).tap();
  await expect(page.getByRole('tab', { name: '아이돌용' })).toBeVisible();
  await page.getByRole('button', { name: '프리셋 지우기' }).tap();
  await ask.getByRole('button', { name: '지우기' }).tap();
  await expect(page.getByRole('tab', { name: '아이돌용' })).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('tab')).toHaveText(['배우용']);
  await page.getByRole('button', { name: '프리셋 지우기' }).tap();
  await page.getByRole('alertdialog').getByRole('button', { name: '지우기' }).tap();
  await expect(page.getByText('아직 프리셋이 없어요.')).toBeVisible();
});
