import { issueUrl, lastScreenPath, noteScreen, reportBody, reportTitle, screenName, TITLE_PREFIX, type BugReport } from './bugReport';

const info = { version: '0.1.0', preview: false, userAgent: 'TestUA', screen: '390×844 (창 390×844)', standalone: true, dark: false };

describe('버그 신고 내용', () => {
  it('경로를 화면 이름으로', () => {
    expect(screenName('/')).toBe('기록');
    expect(screenName('/record/a/b/c')).toBe('기록 > 금액 입력');
    expect(screenName('/cheer/x')).toBe('응원법 > 곡');
    expect(screenName('/stats/recap/2026')).toBe('통계 > 결산');
    expect(screenName('/settings/theme')).toBe('설정 > 테마와 꾸미기');
  });

  it('설정 화면은 직전 화면으로 치지 않음', () => {
    noteScreen('/cheer');
    noteScreen('/settings');
    expect(lastScreenPath()).toBe('/cheer');
  });

  it('제목은 첫 줄, 본문에 화면과 기기 정보', () => {
    const r: BugReport = { what: '저장이 안 돼요\n두 번째 줄', screen: '내역', info };
    expect(reportTitle(r)).toBe(`${TITLE_PREFIX} 저장이 안 돼요`);
    const body = reportBody(r);
    expect(body).toContain('두 번째 줄');
    expect(body).toContain('### 어느 화면에서\n내역');
    expect(body).toContain('- 앱 버전: 0.1.0');
    expect(body).toContain('- 홈 화면 앱으로 실행: 예');
    expect(body).toContain('- 브라우저: TestUA');
  });

  it('GitHub 새 이슈 주소에 템플릿·라벨·내용', () => {
    const u = new URL(issueUrl({ what: '앱이 멈춰요', screen: '통계', info }));
    expect(u.origin + u.pathname).toBe('https://github.com/sansoll/my-favorites/issues/new');
    expect(u.searchParams.get('template')).toBe('bug-report.md');
    expect(u.searchParams.get('labels')).toBe('bug');
    expect(u.searchParams.get('title')).toBe('[버그 신고] 앱이 멈춰요');
    expect(u.searchParams.get('body')).toContain('앱이 멈춰요');
  });
});
