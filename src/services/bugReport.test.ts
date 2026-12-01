import { lastScreenPath, noteScreen, reportBody, reportTitle, screenName, type BugReport } from './bugReport';

const info = { version: '0.1.0', preview: false, userAgent: 'TestUA', screen: '390×844 (창 390×844)', standalone: true, dark: false };

describe('의견 보내기 내용', () => {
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
    const r: BugReport = { kind: 'bug', what: '저장이 안 돼요\n두 번째 줄', screen: '내역', info };
    expect(reportTitle(r)).toBe('[오류] 저장이 안 돼요');
    const body = reportBody(r);
    expect(body).toContain('### 종류\n오류');
    expect(body).toContain('### 어떤 문제가 있었나요?\n저장이 안 돼요');
    expect(body).toContain('두 번째 줄');
    expect(body).toContain('### 어느 화면에서\n내역');
    expect(body).toContain('- 앱 버전: 0.1.0');
    expect(body).toContain('- 홈 화면 앱으로 실행: 예');
    expect(body).toContain('- 브라우저: TestUA');
  });

  it('제안·기타: 제목 앞 말과 질문이 종류에 맞게', () => {
    const idea: BugReport = { kind: 'idea', what: '달력에 스티커 붙이기', screen: '체크 달력', info };
    expect(reportTitle(idea)).toBe('[제안] 달력에 스티커 붙이기');
    expect(reportBody(idea)).toContain('### 어떤 게 있으면 좋겠어요?\n달력에 스티커 붙이기');
    expect(reportBody(idea)).toContain('### 보내기 전에 보던 화면\n체크 달력');
    expect(reportTitle({ ...idea, kind: 'etc', what: '고마워요' })).toBe('[기타] 고마워요');
  });

  it('보안: @이름·#번호는 GitHub에서 사람을 부르거나 이슈를 잇지 않게 끊고, 너무 긴 글은 자름', () => {
    const r: BugReport = { kind: 'bug', what: '@octocat 보세요 #12 ' + 'ㄱ'.repeat(5000), screen: '기록', info };
    const body = reportBody(r);
    expect(body).not.toMatch(/@octocat|#12/);
    expect(body).toContain('@\u200boctocat');
    expect(body.length).toBeLessThan(3600);
    expect(reportTitle(r)).not.toMatch(/@octocat/);
  });
});
