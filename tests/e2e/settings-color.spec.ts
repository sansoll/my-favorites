import { expect, test } from '@playwright/test';
import { closePresetDialog } from './helpers';

const NONE = 'rgba(0, 0, 0, 0)';

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });
    test('아래쪽 탭은 설정 버튼에만 바탕색이 있고, 설정 화면은 바탕색이 없음', async ({ page }) => {
      await page.goto('./');
      await closePresetDialog(page);
      const nav = page.getByRole('navigation', { name: '하단 탭' });
      const settings = nav.getByRole('link', { name: '설정', exact: true });
      const check = async () => {
        await expect(settings).not.toHaveCSS('background-color', NONE);
        for (const name of ['기록', '내역', '통계', '응원법']) await expect(nav.getByRole('link', { name, exact: true })).toHaveCSS('background-color', NONE);
      };
      await check();
      await settings.click();
      await expect(settings).toHaveAttribute('aria-current', 'page');
      await check();
      const group = page.locator('section', { has: page.getByRole('heading', { name: '목록과 꾸미기' }) });
      await expect(group).toHaveCSS('background-color', NONE);
      await expect(page.locator('main > *')).toHaveCSS('background-color', NONE);
    });
  });
}
