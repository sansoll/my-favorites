import { expect, test, type Page } from '@playwright/test';
import { closePresetDialog } from './helpers';

/** 실제 손가락처럼 끕니다. touch-action까지 따르도록 CDP로 터치를 보냅니다. */
async function swipe(page: Page, x: number, fromY: number, toY: number) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y === undefined ? [] : [{ x, y }] });
  await send('touchStart', fromY);
  for (let i = 1; i <= 12; i++) {
    await send('touchMove', fromY + ((toY - fromY) * i) / 12);
    await page.waitForTimeout(16);
  }
  await send('touchEnd');
  await cdp.detach();
}

test('긴 창: 손가락으로 내려 맨 아래 버튼을 누를 수 있고, 끌어내려 닫기도 됨', async ({ page }) => {
  await page.goto('./');
  await closePresetDialog(page);
  await page.getByRole('link', { name: '설정' }).click();
  const row = page.getByRole('button', { name: /폰 바꿀 때 데이터 옮기기/ });
  const dlg = page.getByRole('dialog', { name: '폰 바꿀 때 데이터 옮기기' });
  const last = dlg.getByRole('button', { name: '지금 백업 내보내기' });
  const text = dlg.getByText('데이터는 이 폰에만 있어서');

  await row.click();
  await expect(last).not.toBeInViewport({ ratio: 1 });
  await swipe(page, 160, 550, 150);
  await swipe(page, 160, 550, 150);
  await expect(last).toBeInViewport({ ratio: 1 });
  await expect(dlg.getByRole('button', { name: '닫기' })).toBeInViewport({ ratio: 1 });

  // 내려간 상태에서 아래로 끌면 닫히지 않고 다시 위로 올라감
  await swipe(page, 160, 250, 600);
  await swipe(page, 160, 250, 600);
  await expect(dlg).toBeVisible();
  await expect(text).toBeInViewport({ ratio: 1 });

  // 맨 위에서 내용을 끌어내리면 닫힘
  await swipe(page, 160, 250, 450);
  await expect(dlg).toBeHidden();

  // 제목을 끌어내려도 닫힘
  await row.click();
  const title = (await dlg.getByRole('heading', { level: 2 }).boundingBox())!;
  await swipe(page, title.x + 20, title.y + 10, title.y + 210);
  await expect(dlg).toBeHidden();

  // 버튼이 실제로 눌림
  await row.click();
  await swipe(page, 160, 550, 150);
  await swipe(page, 160, 550, 150);
  await expect(last).toBeInViewport({ ratio: 1 });
  const b = (await last.boundingBox())!;
  await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
  await expect(page.getByRole('dialog', { name: '백업 내보내기' })).toBeVisible();
});
