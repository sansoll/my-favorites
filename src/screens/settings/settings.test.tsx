import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { routes } from '../../app/App';
import { ToastProvider } from '../../components/Toast';
import type { FavoritesDB } from '../../data/db';
import { exportText } from '../../data/backup';
import { addTarget, ensureInitialData, listCategories, listTargets } from '../../data/repo/lists';
import { markBasePresetsAsked } from '../../data/repo/presets';
import { saveRecord } from '../../data/repo/records';
import { setFileSaver, setFileSharer } from '../../services/file';
import { savePhoto } from '../../data/repo/checks';
import { setReportSender, setTextCopier } from '../../services/bugReport';
import { freshDb } from '../../test/db';
import { setDriveApi, type DriveApi } from '../../services/drive';
import { forgetToken } from '../../data/driveSync';

let db: FavoritesDB;
let saved: { name: string; text: string }[];
beforeEach(async () => {
  db = freshDb();
  await ensureInitialData(db);
  await markBasePresetsAsked(db);
  saved = [];
  setFileSaver((name, text) => { saved.push({ name, text }); });
});
afterEach(() => { setFileSaver(null); setFileSharer(null); });

function renderApp(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<ToastProvider><RouterProvider router={router} /></ToastProvider>);
  return router;
}

async function seedOne(name = '가수 A', memo = '') {
  const a = await addTarget(db, name);
  const c = (await listCategories(db, a.id))[0];
  await saveRecord(db, { targetId: a.id, categoryId: c.id, paid: 5000, memo });
  return a;
}

describe('설정 화면 (U7-5)', () => {
  it('각 메뉴 이동: 프리셋, 정기 결제', async () => {
    const router = renderApp('/settings');
    await userEvent.click(await screen.findByRole('link', { name: /프리셋/ }));
    expect(router.state.location.pathname).toBe('/settings/presets');
    router.navigate('/settings');
    await userEvent.click(await screen.findByRole('link', { name: /정기 결제/ }));
    expect(router.state.location.pathname).toBe('/settings/recurring');
  });

  it('백업 내보내기 창 → 이 폰에 저장 → 마지막 내보낸 시각 표시 (공유 못 하는 기기)', async () => {
    await seedOne();
    renderApp('/settings');
    expect(await screen.findByRole('button', { name: /백업 내보내기.*아직 안 함/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /백업 내보내기/ }));
    const dlg = screen.getByRole('dialog', { name: '백업 내보내기' });
    expect(within(dlg).queryByRole('button', { name: /보내기 \(/ })).not.toBeInTheDocument();
    expect(within(dlg).queryByRole('switch')).not.toBeInTheDocument();
    await userEvent.click(within(dlg).getByRole('button', { name: '이 폰에 저장' }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0].name).toMatch(/^my-favorites-\d{4}-\d{2}-\d{2}\.json$/);
    expect(JSON.parse(saved[0].text).data.records).toHaveLength(1);
    expect(await screen.findByRole('button', { name: /백업 내보내기.*마지막/ })).toBeInTheDocument();
  });

  it('백업 보내기: 사진·글꼴 넣기(기본 켜짐)로 공유 창에 보냄, 끄면 사진 빠짐, 공유 못 하면 저장', async () => {
    await seedOne();
    await savePhoto(db, new Blob(['abc'], { type: 'image/jpeg' }), 10, 10);
    const shared: { name: string; text: string }[] = [];
    let result: 'shared' | 'unsupported' = 'shared';
    setFileSharer(async (name, text) => { shared.push({ name, text }); return result; }, () => true);
    renderApp('/settings');
    await userEvent.click(await screen.findByRole('button', { name: /백업 내보내기/ }));
    let dlg = screen.getByRole('dialog', { name: '백업 내보내기' });
    const sw = await within(dlg).findByRole('switch', { name: '사진·글꼴도 넣기' });
    expect(sw).toHaveAttribute('aria-checked', 'true');
    expect(dlg).toHaveTextContent('1개');
    await userEvent.click(within(dlg).getByRole('button', { name: '보내기 (카카오톡·드라이브 등)' }));
    expect(await screen.findByText('백업 파일을 보냈어요')).toBeInTheDocument();
    expect(JSON.parse(shared[0].text).files).toHaveLength(1);

    await userEvent.click(screen.getByRole('button', { name: /백업 내보내기/ }));
    dlg = screen.getByRole('dialog', { name: '백업 내보내기' });
    await userEvent.click(within(dlg).getByRole('switch', { name: '사진·글꼴도 넣기' }));
    result = 'unsupported';
    await userEvent.click(within(dlg).getByRole('button', { name: '보내기 (카카오톡·드라이브 등)' }));
    expect(await screen.findByText('보내기를 쓸 수 없어 다운로드 폴더에 저장했어요')).toBeInTheDocument();
    expect(JSON.parse(shared[1].text)).not.toHaveProperty('files');
    expect(saved).toHaveLength(1);
  });

  it('폰 바꿀 때 데이터 옮기기 안내 → 백업 내보내기로 이어짐', async () => {
    renderApp('/settings');
    await userEvent.click(await screen.findByRole('button', { name: /폰 바꿀 때 데이터 옮기기/ }));
    const dlg = screen.getByRole('dialog', { name: '폰 바꿀 때 데이터 옮기기' });
    expect(dlg).toHaveTextContent('백업 불러오기');
    expect(dlg).toHaveTextContent('Play 스토어 앱');
    await userEvent.click(within(dlg).getByRole('button', { name: '지금 백업 내보내기' }));
    expect(screen.getByRole('dialog', { name: '백업 내보내기' })).toBeInTheDocument();
  });

  it('불러오기: 파일 고르기 → 덮어쓰기 확인 → 바뀜, 취소하면 그대로', async () => {
    await seedOne('가수 B');
    const text = await exportText(db);
    await seedOne('가수 C');
    renderApp('/settings');
    const input = await screen.findByLabelText('불러올 파일');

    await userEvent.upload(input, new File([text], 'b.json', { type: 'application/json' }));
    let dlg = await screen.findByRole('alertdialog', { name: '지금 데이터를 덮어쓸까요?' });
    expect(dlg).toHaveTextContent('기록 1건');
    await userEvent.click(within(dlg).getByRole('button', { name: '취소' }));
    expect((await listTargets(db)).map((t) => t.name)).toContain('가수 C');

    await userEvent.upload(input, new File([text], 'b.json', { type: 'application/json' }));
    dlg = await screen.findByRole('alertdialog', { name: '지금 데이터를 덮어쓸까요?' });
    await userEvent.click(within(dlg).getByRole('button', { name: '덮어쓰기' }));
    expect(await screen.findByText('불러왔어요. 기록 1건')).toBeInTheDocument();
    expect((await listTargets(db)).map((t) => t.name)).not.toContain('가수 C');
  });

  it('불러오기: 잘못된 파일이면 알리고 데이터는 그대로', async () => {
    await seedOne();
    renderApp('/settings');
    await userEvent.upload(await screen.findByLabelText('불러올 파일'), new File(['{"app":"x"}'], 'x.json', { type: 'application/json' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('이 앱에서 내보낸 파일이 아니에요');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(await db.records.count()).toBe(1);
  });

  it('모든 데이터 지우기: 확인 문구 → 지우면 기타만 남고 첫 화면으로', async () => {
    await seedOne();
    const router = renderApp('/settings');
    await userEvent.click(await screen.findByRole('button', { name: /모든 데이터 지우기/ }));
    const dlg = screen.getByRole('alertdialog', { name: '모든 데이터를 지울까요?' });
    expect(dlg).toHaveTextContent('백업 파일이 없으면 되돌릴 수 없어요');
    await userEvent.click(within(dlg).getByRole('button', { name: '모두 지우기' }));
    expect(await screen.findByText('모든 데이터를 지웠어요')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    expect((await listTargets(db)).map((t) => t.name)).toEqual(['기타']);
    expect(await db.records.count()).toBe(0);
  });

  it('앱 정보 창: 버전과 밖으로 나가는 데이터 안내', async () => {
    renderApp('/settings');
    await userEvent.click(await screen.findByRole('button', { name: /앱 정보/ }));
    const dlg = screen.getByRole('dialog', { name: '앱 정보' });
    expect(dlg).toHaveTextContent(__APP_VERSION__);
    expect(dlg).toHaveTextContent('검색어');
    expect(dlg).toHaveTextContent('비공개');
    // 처리방침은 새 창이 아니라 앱 안 창에서 열리고(안드로이드 앱이 꺼지지 않게), 닫으면 앱 정보로 돌아감
    expect(within(dlg).queryByRole('link', { name: /개인정보 처리방침/ })).toBeNull();
    await userEvent.click(within(dlg).getByRole('button', { name: /개인정보 처리방침/ }));
    const policy = screen.getByRole('dialog', { name: '개인정보 처리방침' });
    expect(within(policy).getByTitle('개인정보 처리방침 내용')).toHaveAttribute('src', expect.stringMatching(/privacy\.html$/));
    await userEvent.click(within(policy).getByRole('button', { name: '닫기' }));
    expect(screen.getByRole('dialog', { name: '앱 정보' })).toBeInTheDocument();
    expect(screen.getByText('구글 드라이브 자동 백업').closest('[aria-disabled]')).toHaveAttribute('aria-disabled', 'true');
  });

  it('의견 보내기: 직전 화면이 채워지고, 계정 없이 앱에서 바로 보냄 / 실패하면 알림 / 내용 복사 / 제안도 보냄', async () => {
    const sent: { title: string; body: string }[] = [];
    const copied: string[] = [];
    let result: 'sent' | 'failed' = 'failed';
    setReportSender(async (title, body) => { sent.push({ title, body }); return result; });
    setTextCopier(async (t) => { copied.push(t); return true; });
    try {
      const router = renderApp('/cheer');
      await screen.findByRole('heading', { name: '응원법' });
      await router.navigate('/settings');
      await userEvent.click(await screen.findByRole('button', { name: /의견 보내기/ }));
      const dlg = screen.getByRole('dialog', { name: '의견 보내기' });
      expect(within(dlg).getByRole('radio', { name: '오류' })).toHaveAttribute('aria-checked', 'true');
      expect(within(dlg).getByRole('textbox', { name: '어느 화면에서' })).toHaveValue('응원법');
      const send = within(dlg).getByRole('button', { name: '보내기' });
      expect(send).toBeDisabled();
      await userEvent.type(within(dlg).getByRole('textbox', { name: '어떤 문제가 있었나요?' }), '곡이 안 열려요');
      await userEvent.click(within(dlg).getByRole('button', { name: '내용 복사하기' }));
      await waitFor(() => expect(copied).toHaveLength(1));
      expect(copied[0]).toContain('[오류] 곡이 안 열려요');
      expect(copied[0]).toContain('### 어느 화면에서\n응원법');

      await userEvent.click(send);
      expect(await within(dlg).findByRole('alert')).toHaveTextContent('보내지 못했어요');
      expect(within(dlg).getByRole('textbox', { name: '어떤 문제가 있었나요?' })).toHaveValue('곡이 안 열려요');

      result = 'sent';
      await userEvent.click(within(dlg).getByRole('button', { name: '보내기' }));
      expect(await screen.findByText('보냈어요. 알려 주셔서 고마워요')).toBeInTheDocument();
      expect(sent).toHaveLength(2);
      expect(sent[1].title).toBe('[오류] 곡이 안 열려요');
      expect(sent[1].body).toContain('- 앱 버전:');
      await waitFor(() => expect(screen.queryByRole('dialog', { name: '의견 보내기' })).toBeNull());

      // 제안: 화면 칸은 안 보이고, 질문이 바뀜
      await userEvent.click(screen.getByRole('button', { name: /의견 보내기/ }));
      const dlg2 = screen.getByRole('dialog', { name: '의견 보내기' });
      await userEvent.click(within(dlg2).getByRole('radio', { name: '제안' }));
      expect(within(dlg2).queryByRole('textbox', { name: '어느 화면에서' })).toBeNull();
      await userEvent.type(within(dlg2).getByRole('textbox', { name: '어떤 게 있으면 좋겠어요?' }), '곡 순서 바꾸기');
      await userEvent.click(within(dlg2).getByRole('button', { name: '보내기' }));
      await waitFor(() => expect(sent).toHaveLength(3));
      expect(sent[2].title).toBe('[제안] 곡 순서 바꾸기');
    } finally {
      setReportSender(null);
      setTextCopier(null);
    }
  });

});

describe('보안: 글은 글자로만 (U7-4)', () => {
  it('이름·메모에 HTML을 넣어도 글자로 보이고 실행되지 않음', async () => {
    const evil = '<img src=x onerror="window.__xss=1"><script>window.__xss=1</script>';
    await seedOne(evil, evil);
    renderApp('/history');
    expect((await screen.findAllByText(evil, { exact: false })).length).toBeGreaterThan(0);
    expect(document.querySelector('img[src="x"]')).toBeNull();
    expect(document.querySelector('main script, #root script')).toBeNull();
    expect((window as unknown as { __xss?: number }).__xss).toBeUndefined();
  });
});

describe('설정 › 데이터 › 구글 드라이브', () => {
  function fake(file: string | null = null) {
    const s = { file, uploads: 0 };
    const api: DriveApi = {
      available: () => true,
      authorize: async () => ({ token: 't', expiresIn: 3600 }),
      find: async () => (s.file ? { id: 'f1', modifiedTime: '2026-11-30T12:00:00Z', size: 1 } : null),
      upload: async (_t, text) => { s.uploads++; s.file = text; return { id: 'f1', modifiedTime: '2026-12-01T00:00:00Z', size: 1 }; },
      download: async () => s.file!,
      revoke: async () => undefined,
    };
    setDriveApi(api);
    return s;
  }
  afterEach(() => { setDriveApi(null); forgetToken(); });

  it('클라이언트 ID가 없으면 준비 중으로 보임', async () => {
    setDriveApi({ ...(await import('../../services/drive')).googleDrive, available: () => false });
    renderApp('/settings');
    expect(await screen.findByText('준비 중')).toBeInTheDocument();
  });

  it('따로 묶지 않고 데이터 묶음 안에 보임', async () => {
    fake();
    renderApp('/settings');
    const group = (await screen.findByRole('heading', { name: '데이터' })).closest('section')!;
    expect(await within(group).findByRole('button', { name: /구글 드라이브 자동 백업/ })).toBeInTheDocument();
    expect(within(group).getByRole('button', { name: /백업 내보내기/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '구글 드라이브' })).not.toBeInTheDocument();
  });

  it('연결 → 드라이브가 비어 있으면 바로 백업, 지금 백업·자동 백업 스위치가 보임', async () => {
    await seedOne();
    const s = fake();
    renderApp('/settings');
    await userEvent.click(await screen.findByRole('button', { name: /구글 드라이브 자동 백업/ }));
    expect(await screen.findByText('연결했어요. 구글 드라이브에 백업했어요')).toBeInTheDocument();
    expect(s.uploads).toBe(1);
    expect(await screen.findByRole('button', { name: /지금 백업.*마지막/ })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: '구글 드라이브 자동 백업' })).toHaveAttribute('aria-checked', 'true');
  });

  it('새 폰: 드라이브에 백업이 있으면 불러올지 묻고, 불러오면 데이터가 바뀜', async () => {
    await seedOne('가수 B');
    const text = await exportText(db);
    await seedOne('가수 C');
    fake(text);
    renderApp('/settings');
    await userEvent.click(await screen.findByRole('button', { name: /구글 드라이브 자동 백업/ }));
    const dlg = await screen.findByRole('alertdialog', { name: '구글 드라이브에 백업이 있어요' });
    await userEvent.click(within(dlg).getByRole('button', { name: '불러오기' }));
    expect(await screen.findByText('불러왔어요. 기록 1건')).toBeInTheDocument();
    expect((await listTargets(db)).map((t) => t.name)).not.toContain('가수 C');
  });

  it('새 폰에서 나중에를 고르면 드라이브 백업을 덮어쓰지 않게 자동 백업을 끔', async () => {
    const s = fake('{"app":"my-favorites"}');
    renderApp('/settings');
    await userEvent.click(await screen.findByRole('button', { name: /구글 드라이브 자동 백업/ }));
    const dlg = await screen.findByRole('alertdialog', { name: '구글 드라이브에 백업이 있어요' });
    await userEvent.click(within(dlg).getByRole('button', { name: '나중에' }));
    // 스위치가 먼저 보이고 저장한 값이 조금 늦게 반영될 수 있어 기다립니다(CI에서 가끔 실패하던 곳).
    await waitFor(() => expect(screen.getByRole('switch', { name: '구글 드라이브 자동 백업' })).toHaveAttribute('aria-checked', 'false'));
    expect(s.uploads).toBe(0);
  });
});
