import { expect, test } from '@playwright/test';
import { closePresetDialog } from './helpers';

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });
    test('설정 탭은 바탕에 강조색이 섞이고, 묶음 카드는 테마 배경색', async ({ page }) => {
      await page.goto('./');
      await closePresetDialog(page);
      await page.getByRole('link', { name: '설정', exact: true }).click();
      const group = page.locator('section', { has: page.getByRole('heading', { name: '목록과 꾸미기' }) });
      await expect(group).toHaveCSS('background-color', colorScheme === 'light' ? 'rgb(255, 255, 255)' : 'rgb(18, 18, 22)');
      const main = page.getByRole('main');
      const [pageBg, cardBg, fills] = await main.evaluate((m) => {
        const el = m.firstElementChild as HTMLElement;
        return [getComputedStyle(el).backgroundColor, getComputedStyle(el.querySelector('section')!).backgroundColor, el.offsetHeight >= m.clientHeight];
      });
      expect(pageBg).not.toBe('rgba(0, 0, 0, 0)');
      expect(pageBg).not.toBe(cardBg);
      expect(fills).toBe(true);
    });
  });
}
