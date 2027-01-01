import { expect, test, type Page } from '@playwright/test';
import { closePresetDialog } from './helpers';

/** 화면에 실제로 칠해진 배경색. 강제 다크는 getComputedStyle에 안 나와서 스크린샷으로 봅니다. */
async function paintedBg(page: Page): Promise<number[]> {
  const shot = (await page.screenshot()).toString('base64');
  const blank = await page.context().newPage();
  const rgb = await blank.evaluate(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    return [...ctx.getImageData(3, Math.floor(img.height / 2), 1, 1).data].slice(0, 3);
  }, `data:image/png;base64,${shot}`);
  await blank.close();
  return rgb;
}

test('폰의 강제 다크가 켜져 있어도 고른 라이트·다크 모드 색 그대로', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setAutoDarkModeOverride', { enabled: true });
  await page.goto('./');
  await closePresetDialog(page);
  await page.goto('./#/settings/theme');
  await page.getByRole('radio', { name: /라이트 모드/ }).click();
  await page.getByRole('button', { name: /테마로 적용/ }).click();
  await expect(page.getByRole('button', { name: '지금 쓰는 테마예요' })).toBeVisible();
  await expect.poll(() => paintedBg(page)).toEqual([255, 255, 255]);
  await page.reload();
  await expect(page.getByRole('radio', { name: /라이트 모드.*사용 중/ })).toBeVisible();
  await expect.poll(() => paintedBg(page)).toEqual([255, 255, 255]);

  await page.getByRole('radio', { name: /다크 모드/ }).click();
  await expect.poll(() => paintedBg(page)).toEqual([18, 18, 22]);
});

test('테마를 고르기 전에는 앱을 켜 둔 채 폰 다크 모드가 바뀌어도 따라감', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('./');
  await closePresetDialog(page);
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await expect.poll(bg).toBe('rgb(255, 255, 255)');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(bg).toBe('rgb(18, 18, 22)');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect.poll(bg).toBe('rgb(255, 255, 255)');
});
