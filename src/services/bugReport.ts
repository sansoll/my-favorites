/**
 * 버그 신고. 서버가 없으므로 GitHub 이슈 작성 화면을 내용이 채워진 채로 열어 줍니다.
 * 비밀 키는 쓰지 않습니다. GitHub 계정이 없는 사람은 내용을 복사해 개발자에게 보낼 수 있습니다.
 */
export const REPO_URL = 'https://github.com/sansoll/my-favorites';
/** 이슈 제목 앞에 붙는 말. 매일 확인 작업이 이 말로 신고를 찾습니다. */
export const TITLE_PREFIX = '[버그 신고]';

const SCREENS: [RegExp, string][] = [
  [/^\/record\/[^/]+\/[^/]+\/[^/]+/, '기록 > 금액 입력'],
  [/^\/record\//, '기록 > 목록 고르기'],
  [/^\/check/, '체크 달력'],
  [/^\/history/, '내역'],
  [/^\/records\//, '내역 > 기록 상세'],
  [/^\/stats\/places/, '통계 > 다녀온 곳'],
  [/^\/stats\/recap/, '통계 > 결산'],
  [/^\/stats/, '통계'],
  [/^\/tutorial/, '튜토리얼'],
  [/^\/cheer\//, '응원법 > 곡'],
  [/^\/cheer/, '응원법'],
  [/^\/settings\/presets/, '설정 > 프리셋'],
  [/^\/settings\/recurring/, '설정 > 정기 결제'],
  [/^\/settings\/theme/, '설정 > 테마와 꾸미기'],
  [/^\/settings/, '설정'],
];

/** 경로를 사람이 읽는 화면 이름으로 바꿉니다. */
export function screenName(path: string): string {
  for (const [re, name] of SCREENS) if (re.test(path)) return name;
  return '기록';
}

/** 설정 화면에 오기 직전에 보던 화면. Layout이 경로가 바뀔 때마다 적어 둡니다. */
let lastScreen = '/';
export function noteScreen(path: string): void {
  if (!path.startsWith('/settings')) lastScreen = path;
}
export function lastScreenPath(): string { return lastScreen; }

export interface DeviceInfo { version: string; preview: boolean; userAgent: string; screen: string; standalone: boolean; dark: boolean }

export function deviceInfo(): DeviceInfo {
  const mm = (q: string) => typeof window.matchMedia === 'function' && window.matchMedia(q).matches;
  return {
    version: __APP_VERSION__,
    preview: __PREVIEW__,
    userAgent: navigator.userAgent,
    screen: `${window.screen?.width ?? 0}×${window.screen?.height ?? 0} (창 ${window.innerWidth}×${window.innerHeight})`,
    standalone: mm('(display-mode: standalone)'),
    dark: document.documentElement.style.getPropertyValue('color-scheme') === 'dark',
  };
}

export interface BugReport { what: string; screen: string; info: DeviceInfo }

export function reportTitle(r: BugReport): string {
  const first = r.what.trim().split('\n')[0].slice(0, 40);
  return `${TITLE_PREFIX} ${first || r.screen}`;
}

export function reportBody(r: BugReport): string {
  const i = r.info;
  return [
    '### 무슨 일이 있었나요?',
    r.what.trim() || '(적지 않음)',
    '',
    '### 어느 화면에서',
    r.screen,
    '',
    '### 기기 정보 (자동으로 채움)',
    `- 앱 버전: ${i.version}${i.preview ? ' (미리보기)' : ''}`,
    `- 홈 화면 앱으로 실행: ${i.standalone ? '예' : '아니요'}`,
    `- 다크 모드: ${i.dark ? '예' : '아니요'}`,
    `- 화면 크기: ${i.screen}`,
    `- 브라우저: ${i.userAgent}`,
  ].join('\n');
}

/** GitHub 새 이슈 화면 주소. 템플릿이 bug 라벨을 붙입니다. */
export function issueUrl(r: BugReport): string {
  const q = new URLSearchParams({ template: 'bug-report.md', title: reportTitle(r), body: reportBody(r), labels: 'bug' });
  return `${REPO_URL}/issues/new?${q.toString()}`;
}

/** 테스트에서 바꿔 끼웁니다. */
export type UrlOpener = (url: string) => void;
const defaultOpener: UrlOpener = (url) => { window.open(url, '_blank', 'noopener'); };
let opener: UrlOpener = defaultOpener;
export function openUrl(url: string): void { opener(url); }
export function setUrlOpener(o: UrlOpener | null): void { opener = o ?? defaultOpener; }

export type TextCopier = (text: string) => Promise<boolean>;
const defaultCopier: TextCopier = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand?.('copy') ?? false;
    ta.remove();
    return ok;
  }
};
let copier: TextCopier = defaultCopier;
export function copyText(text: string): Promise<boolean> { return copier(text); }
export function setTextCopier(c: TextCopier | null): void { copier = c ?? defaultCopier; }
