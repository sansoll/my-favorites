import { expect, test, type Page } from '@playwright/test';
import { closePresetDialog } from './helpers';

/** 가짜 구글: 로그인 스크립트와 드라이브 API를 브라우저 안에서 흉내 냄(실제 구글에는 접속하지 않음) */
async function fakeGoogle(page: Page, store: { text: string | null; uploads: string[] }) {
  await page.route('https://accounts.google.com/gsi/client', (r) => r.fulfill({
    contentType: 'text/javascript',
    body: `window.google = { accounts: { oauth2: {
      initTokenClient: (c) => ({ requestAccessToken: () => setTimeout(() => c.callback({ access_token: 'tok', expires_in: 3600 }), 10) }),
      revoke: (t, done) => done && done(),
    } } };`,
  }));
  await page.route('https://www.googleapis.com/**', async (r) => {
    const url = new URL(r.request().url());
    expect(r.request().headers().authorization).toBe('Bearer tok');
    if (url.pathname === '/drive/v3/files' && r.request().method() === 'GET') {
      expect(url.searchParams.get('spaces')).toBe('appDataFolder');
      return r.fulfill({ json: { files: store.text ? [{ id: 'f1', modifiedTime: '2026-11-30T12:00:00Z', size: String(store.text.length) }] : [] } });
    }
    if (url.pathname === '/drive/v3/files/f1' && url.searchParams.get('alt') === 'media') return r.fulfill({ body: store.text ?? '' });
    if (url.pathname.startsWith('/upload/drive/v3/files')) {
      const body = r.request().postData() ?? '';
      const json = body.slice(body.indexOf('{"app"'), body.lastIndexOf('}') + 1);
      store.text = json;
      store.uploads.push(body);
      return r.fulfill({ json: { id: 'f1', modifiedTime: '2026-12-01T00:00:00Z', size: String(json.length) } });
    }
    return r.fulfill({ status: 404, body: '' });
  });
}

test('구글 드라이브: 연결 → 백업(사진 포함) → 새 폰에서 연결하면 불러오기 → 그대로, 보안 정책 위반 없음', async ({ browser }) => {
  const store = { text: null as string | null, uploads: [] as string[] };
  const violations: string[] = [];

  // 지금 폰
  const ctx1 = await browser.newContext();
  const p1 = await ctx1.newPage();
  p1.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) violations.push(m.text()); });
  await fakeGoogle(p1, store);
  await p1.goto('./');
  await closePresetDialog(p1);
  await p1.getByRole('button', { name: '+ 대상 추가' }).click();
  const add = p1.getByRole('dialog', { name: '새 대상' });
  await add.getByRole('textbox', { name: '이름' }).fill('가수 D');
  await add.getByRole('button', { name: '추가' }).click();
  await p1.getByRole('link', { name: '설정' }).click();
  await p1.getByRole('button', { name: /구글 드라이브 자동 백업/ }).click();
  await expect(p1.getByRole('status').filter({ hasText: '연결했어요. 구글 드라이브에 백업했어요' })).toBeVisible();
  expect(store.uploads[0]).toContain('"parents":["appDataFolder"]');
  expect(JSON.parse(store.text!).data.targets.map((t: { name: string }) => t.name)).toContain('가수 D');
  await expect(p1.getByRole('button', { name: /지금 백업.*마지막/ })).toBeVisible();
  await ctx1.close();

  // 새 폰(빈 저장소)
  const ctx2 = await browser.newContext();
  const p2 = await ctx2.newPage();
  p2.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) violations.push(m.text()); });
  await fakeGoogle(p2, store);
  await p2.goto('./');
  await closePresetDialog(p2);
  await p2.getByRole('link', { name: '설정' }).click();
  await p2.getByRole('button', { name: /구글 드라이브 자동 백업/ }).click();
  await p2.getByRole('alertdialog', { name: '구글 드라이브에 백업이 있어요' }).getByRole('button', { name: '불러오기' }).click();
  await expect(p2.getByRole('status').filter({ hasText: '불러왔어요' })).toBeVisible();
  await p2.getByRole('link', { name: '기록', exact: true }).click();
  await expect(p2.getByRole('list', { name: '대상' })).toContainText('가수 D');
  expect(store.uploads).toHaveLength(1); // 새 폰은 불러오기만 하고 덮어쓰지 않음
  await ctx2.close();
  expect(violations).toEqual([]);
});
