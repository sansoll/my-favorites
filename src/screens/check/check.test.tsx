import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { routes } from '../../app/App';
import { ToastProvider } from '../../components/Toast';
import type { FavoritesDB } from '../../data/db';
import { addCheckItem, checkedDates, setCheckAuto, setCover, toggleCheck } from '../../data/repo/checks';
import { setSetting } from '../../data/settings';
import { androidLink } from '../../services/android';
import { addTarget } from '../../data/repo/lists';
import { markBasePresetsAsked } from '../../data/repo/presets';
import { monthOf, parseDateStr, today } from '../../domain/date';
import { freshDb } from '../../test/db';

let db: FavoritesDB;
beforeEach(async () => { db = freshDb(); await markBasePresetsAsked(db); });

function renderApp(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<ToastProvider><RouterProvider router={router} /></ToastProvider>);
  return router;
}

describe('기록 탭 오늘 체크 (U4-3)', () => {
  it('칩을 누르면 오늘 체크·해제하고 알림', async () => {
    const a = await addTarget(db, '가수 A');
    const x = await addCheckItem(db, a.id, '버블');
    renderApp('/');
    const chip = await screen.findByRole('button', { name: /가수 A · 버블/ });
    expect(chip).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(chip);
    expect(await screen.findByRole('status')).toHaveTextContent('가수 A · 버블 오늘 체크했어요 ✓');
    await waitFor(() => expect(screen.getByRole('button', { name: /가수 A · 버블/ })).toHaveAttribute('aria-pressed', 'true'));
    expect((await checkedDates(db, x.id)).has(today())).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: /가수 A · 버블/ }));
    await waitFor(async () => expect((await checkedDates(db, x.id)).size).toBe(0));
  });

  it('꺼진 항목은 안 보이고, 항목이 없으면 만들기 안내', async () => {
    await addTarget(db, '가수 A');
    renderApp('/');
    expect(await screen.findByRole('link', { name: '체크 항목 만들기' })).toHaveAttribute('href', '/check');
  });
});

describe('체크 달력 (U4-3)', () => {
  it('날짜를 누르면 체크, 미래 날짜는 못 누르고 다음 달로 안 넘어감', async () => {
    const a = await addTarget(db, '가수 A');
    const x = await addCheckItem(db, a.id, '버블');
    renderApp('/check');
    const { m, d } = parseDateStr(today());
    const btn = await screen.findByRole('button', { name: new RegExp(`^${m}월 ${d}일 오늘`) });
    await userEvent.click(btn);
    expect(await screen.findByRole('status')).toHaveTextContent(`${m}월 ${d}일 체크했어요 ✓`);
    await waitFor(async () => expect((await checkedDates(db, x.id)).has(today())).toBe(true));
    expect(await screen.findByText('1일 체크했어요')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다음 달' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: '이전 달' }));
    expect(screen.getByRole('button', { name: '다음 달' })).toBeEnabled();
    expect(screen.getByText('0일 체크했어요')).toBeInTheDocument();
    expect(screen.getByText('지난달 0일')).toBeInTheDocument();
  });

  it('미래 날짜 칸은 꺼져 있음', async () => {
    const a = await addTarget(db, '가수 A');
    await addCheckItem(db, a.id, '버블');
    renderApp('/check');
    await screen.findByRole('button', { name: '항목 관리' });
    const ym = monthOf(today());
    const last = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)), 0).getDate();
    const { m, d } = parseDateStr(today());
    if (d < last) expect(await screen.findByRole('button', { name: `${m}월 ${d + 1}일` })).toBeDisabled();
  });

  it('항목 관리: 새 항목 만들기, 중복 거부, 켜기·끄기', async () => {
    const a = await addTarget(db, '가수 A');
    await addTarget(db, '그룹 C');
    await addCheckItem(db, a.id, '버블');
    renderApp('/check');
    await userEvent.click(await screen.findByRole('button', { name: '항목 관리' }));
    const sheet = await screen.findByRole('dialog', { name: '체크 항목' });
    await userEvent.click(await within(sheet).findByRole('radio', { name: /그룹 C/ }));
    await userEvent.type(within(sheet).getByRole('textbox', { name: '체크 항목 이름' }), '연재');
    await userEvent.click(within(sheet).getByRole('button', { name: '추가' }));
    expect(await screen.findByRole('status')).toHaveTextContent('그룹 C · 연재 항목을 만들었어요');
    await userEvent.click(within(sheet).getByRole('radio', { name: /가수 A/ }));
    await userEvent.type(within(sheet).getByRole('textbox', { name: '체크 항목 이름' }), ' 버 블');
    await userEvent.click(within(sheet).getByRole('button', { name: '추가' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('이미 있는 항목이에요.');
    await userEvent.click(within(sheet).getByRole('switch', { name: '가수 A · 버블 체크' }));
    await userEvent.click(within(sheet).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByRole('tab', { name: /가수 A · 버블/ })).toBeNull());
    expect(screen.getByRole('tab', { name: /그룹 C · 연재/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('항목 관리: 이름을 바꿔도 체크한 날은 그대로, 지우면 확인 뒤 그 항목만 지움', async () => {
    const a = await addTarget(db, '가수 A');
    const x = await addCheckItem(db, a.id, '버블');
    const y = await addCheckItem(db, a.id, '라이브');
    await toggleCheck(db, x.id, today());
    await toggleCheck(db, y.id, today());
    renderApp('/check');
    await userEvent.click(await screen.findByRole('button', { name: '항목 관리' }));
    await userEvent.click(await screen.findByRole('button', { name: '가수 A · 버블 메뉴' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: '가수 A · 버블' })).getByRole('button', { name: '이름 바꾸기' }));
    const sheet = await screen.findByRole('dialog', { name: '체크 항목 이름 바꾸기' });
    const box = within(sheet).getByRole('textbox', { name: '이름' });
    await userEvent.clear(box);
    await userEvent.type(box, '라이브');
    await userEvent.click(within(sheet).getByRole('button', { name: '바꾸기' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('같은 이름이 이미 있어요.');
    await userEvent.clear(box);
    await userEvent.type(box, '위버스');
    await userEvent.click(within(sheet).getByRole('button', { name: '바꾸기' }));
    await waitFor(async () => expect((await db.checkItems.get(x.id))!.name).toBe('위버스'));
    expect((await checkedDates(db, x.id)).size).toBe(1);

    await userEvent.click(await screen.findByRole('button', { name: '가수 A · 위버스 메뉴' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: '가수 A · 위버스' })).getByRole('button', { name: '지우기' }));
    const ask = await screen.findByRole('alertdialog', { name: '가수 A · 위버스 항목을 지울까요?' });
    expect(ask).toHaveTextContent('체크한 1일도 함께 지워지고');
    await userEvent.click(within(ask).getByRole('button', { name: '지우기' }));
    await waitFor(async () => expect((await db.checkItems.toArray()).map((i) => i.name)).toEqual(['라이브']));
    expect((await db.checkDays.toArray()).map((d) => d.itemId)).toEqual([y.id]);
  });

  it('표지: 없으면 넣기 버튼, 고르면 적용 범위대로 저장하고 창문 보기 켜고 끄기', async () => {
    const a = await addTarget(db, '가수 A');
    const x = await addCheckItem(db, a.id, '버블');
    await db.blobs.add({ id: 'p1', kind: 'photo', name: 'a', data: new Blob(['x']), width: 800, height: 520 });
    renderApp('/check');
    await userEvent.click(await screen.findByRole('button', { name: '+ 달력 표지 사진 넣기' }));
    const sheet = await screen.findByRole('dialog', { name: '가수 A · 버블 달력 표지' });
    const { m } = parseDateStr(today());
    await userEvent.click(within(sheet).getByRole('radio', { name: `${m}월만` }));
    await userEvent.click(within(sheet).getByRole('button', { name: '넣은 사진' }));
    await waitFor(async () => expect((await db.checkItems.get(x.id))!.cover?.months[monthOf(today())]).toBe('p1'));
    expect((await db.checkItems.get(x.id))!.cover?.all).toBeNull();
    await userEvent.click(within(sheet).getByRole('switch', { name: '사진 창문으로 보기' }));
    await waitFor(async () => expect((await db.checkItems.get(x.id))!.cover?.bg).toBe(false));
    await setCover(db, x.id, null, 'all', monthOf(today()));
  });
});

describe('알림으로 자동 체크 화면 (U4-5)', () => {
  const BUBBLE = 'com.example.bubble';
  let opened: string[];
  beforeEach(() => { opened = []; vi.spyOn(androidLink, 'open').mockImplementation((u) => { opened.push(u); }); });
  afterEach(() => vi.restoreAllMocks());

  it('웹 앱에서는 안드로이드 앱 안내만', async () => {
    const a = await addTarget(db, '가수 A');
    await addCheckItem(db, a.id, '버블');
    renderApp('/check');
    expect(await screen.findByText(/Play 스토어에서 받은 안드로이드 앱에서는/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '자동 체크 켜기' })).not.toBeInTheDocument();
  });

  it('알림 접근이 꺼져 있으면 동의 안내 → 설정 열기, 앱·제목 글자 고르고 저장하면 앱에 규칙을 보냄', async () => {
    const a = await addTarget(db, '가수 A');
    const x = await addCheckItem(db, a.id, '버블');
    await setSetting(db, 'androidApp', { access: false, seen: [{ pkg: BUBBLE, label: '버블' }, { pkg: 'com.example.w', label: '위버스' }], rules: [], at: 1 });
    renderApp('/check');
    await userEvent.click(await screen.findByRole('button', { name: '자동 체크 켜기' }));
    const sheet = await screen.findByRole('dialog', { name: '알림으로 자동 체크' });
    expect(within(sheet).getByRole('note', { name: '알림 접근 안내' })).toHaveTextContent('알림 내용은 저장하지 않고 폰 밖으로 보내지 않아요');
    await userEvent.click(within(sheet).getByRole('button', { name: '동의하고 알림 접근 설정 열기' }));
    expect(opened[0]).toBe('intent://autocheck/access#Intent;scheme=myfavorites;package=io.github.sansoll.myfavorites;end');

    await userEvent.click(within(sheet).getByRole('radio', { name: '버블' }));
    await userEvent.type(within(sheet).getByRole('textbox', { name: '알림 제목에 든 글자' }), '가수 A');
    await userEvent.click(within(sheet).getByRole('button', { name: '저장' }));
    expect(await screen.findByRole('status')).toHaveTextContent('가수 A · 버블 자동 체크를 켰어요');
    expect(await db.checkItems.get(x.id)).toMatchObject({ notifyApp: BUBBLE, notifyWho: '가수 A' });
    const url = new URL(opened[1].replace('intent://', 'https://x/').split('#')[0]);
    expect(JSON.parse(url.searchParams.get('r')!)).toEqual([`${BUBBLE}|가수 A`]);
    expect(await screen.findByText(/버블 알림 중 제목에 「가수 A」이\(가\) 든 것이 오면 체크해요/)).toBeInTheDocument();
    expect(screen.queryByText(/아직 앱에 저장되지 않았어요/)).not.toBeInTheDocument();
  });

  it('백업을 불러와 앱에 규칙이 없으면 다시 저장 안내, 자동으로 센 날은 횟수 표시', async () => {
    const a = await addTarget(db, '가수 A');
    const x = await addCheckItem(db, a.id, '버블');
    await setCheckAuto(db, x.id, { app: BUBBLE, label: '버블', who: '' });
    await db.checkDays.add({ id: 'd1', itemId: x.id, date: today(), count: 3, source: 'auto' });
    await setSetting(db, 'androidApp', { access: true, seen: [], rules: [], at: 1 });
    renderApp('/check');
    expect(await screen.findByText(/오늘 3번 왔어요/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /오늘 체크함 알림 3번/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '지금 저장' }));
    expect(opened).toHaveLength(1);
    await waitFor(() => expect(screen.queryByText(/아직 앱에 저장되지 않았어요/)).not.toBeInTheDocument());
  });
});

describe('앱을 열 때 안드로이드 앱 소식 받기 (U4-5)', () => {
  const BUBBLE = 'com.example.bubble';
  const feed = (d: string) => `?af=${encodeURIComponent(JSON.stringify({ access: true, seen: [{ p: BUBBLE, l: '버블' }], counts: [{ r: `${BUBBLE}|`, d, n: 2 }], rules: [`${BUBBLE}|`] }))}`;
  afterEach(() => { window.history.replaceState(null, '', '/'); vi.restoreAllMocks(); });

  it('우리 앱이 열면 달력에 채우고 주소에서 지움, 다른 곳에서 온 주소는 무시', async () => {
    const a = await addTarget(db, '가수 A');
    const x = await addCheckItem(db, a.id, '버블');
    await setCheckAuto(db, x.id, { app: BUBBLE, label: '버블', who: '' });
    const d = today();

    window.history.replaceState(null, '', `/${feed(d)}`);
    vi.spyOn(document, 'referrer', 'get').mockReturnValue('https://evil.example/');
    const { unmount } = render(<ToastProvider><RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/'] })} /></ToastProvider>);
    await screen.findByRole('heading', { level: 1, name: '기록' });
    await new Promise((r) => setTimeout(r, 50));
    expect((await checkedDates(db, x.id)).size).toBe(0);
    unmount();

    vi.spyOn(document, 'referrer', 'get').mockReturnValue('android-app://io.github.sansoll.myfavorites/');
    renderApp('/');
    await waitFor(async () => expect((await checkedDates(db, x.id)).has(d)).toBe(true));
    expect(window.location.search).toBe('');
  });

  it('새 앱은 소식을 # 뒤에 붙임: 읽고 지움', async () => {
    const a = await addTarget(db, '가수 A');
    const x = await addCheckItem(db, a.id, '버블');
    await setCheckAuto(db, x.id, { app: BUBBLE, label: '버블', who: '' });
    const d = today();
    window.history.replaceState(null, '', `/#/${feed(d)}`);
    vi.spyOn(document, 'referrer', 'get').mockReturnValue('android-app://io.github.sansoll.myfavorites');
    renderApp('/');
    await waitFor(async () => expect((await checkedDates(db, x.id)).has(d)).toBe(true));
    expect(window.location.hash).toBe('#/');
  });
});
