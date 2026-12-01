import { expect, test } from '@playwright/test';
import { closePresetDialog } from './helpers';

test('설정 > 버그 신고 → 계정 없이 앱에서 바로 보냄(직전 화면·기기 정보 포함), 보안 정책에 막히지 않음', async ({ page }) => {
  // 실제 중계로 보내지 않도록 가로채서 받은 내용을 확인합니다.
  const got: { title: string; body: string }[] = [];
  await page.route('https://script.google.com/**', async (route) => {
    got.push(JSON.parse(route.request().postData() ?? '{}'));
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"ok":true,"number":1}' });
  });
  const cspErrors: string[] = [];
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) cspErrors.push(m.text()); });

  await page.goto('./');
  await closePresetDialog(page);
  await page.getByRole('link', { name: '통계' }).click();
  await page.getByRole('link', { name: '설정' }).click();
  await page.getByRole('button', { name: /버그 신고/ }).click();
  const dlg = page.getByRole('dialog', { name: '버그 신고' });
  await expect(dlg.getByRole('textbox', { name: '어느 화면에서' })).toHaveValue('통계');
  await dlg.getByRole('textbox', { name: '어떤 문제가 있었나요?' }).fill('막대가 안 보여요');
  await dlg.getByRole('button', { name: '보내기' }).click();
  await expect(page.getByRole('status').filter({ hasText: '보냈어요. 알려 주셔서 고마워요' })).toBeVisible();
  await expect(dlg).toBeHidden();

  expect(got).toHaveLength(1);
  expect(got[0].title).toBe('[버그 신고] 막대가 안 보여요');
  expect(got[0].body).toContain('### 어느 화면에서\n통계');
  expect(got[0].body).toMatch(/- 앱 버전: \d+\.\d+\.\d+/);
  expect(got[0].body).toContain('홈 화면 앱으로 실행: 아니요');
  expect(cspErrors).toEqual([]);
});

test('개인정보 처리방침: 앱 정보에서 열리고, 서비스 워커가 앱 화면으로 바꾸지 않음', async ({ page, context }) => {
  await page.goto('./');
  await closePresetDialog(page);
  await page.getByRole('link', { name: '설정' }).click();
  await page.getByRole('button', { name: /앱 정보/ }).click();
  const [policy] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('dialog', { name: '앱 정보' }).getByRole('link', { name: /개인정보 처리방침/ }).click(),
  ]);
  await policy.waitForLoadState();
  await expect(policy).toHaveURL(/\/my-favorites\/privacy\.html$/);
  await expect(policy.getByRole('heading', { name: '개인정보 처리방침', level: 1 })).toBeVisible();
  await expect(policy.locator('body')).toContainText('비공개');
  await expect(policy.locator('body')).toContainText('모든 데이터 지우기');
  // 앱을 한 번 연 뒤(서비스 워커 설치 후) 바로 열어도 처리방침이 나옴
  await page.goto('./privacy.html?from=store');
  await expect(page.getByRole('heading', { name: '개인정보 처리방침', level: 1 })).toBeVisible();
});
