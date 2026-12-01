/**
 * 의견 보내기(오류·제안·기타). 앱 안에서 계정 없이 바로 보냅니다.
 * 받는 곳은 구글 Apps Script 중계(웹 앱)로, 받은 신고를 비공개 저장소 sansoll/my-favorites-reports의 GitHub 이슈로 올립니다.
 * 신고에는 사용자가 적은 글과 기기 정보가 들어가므로 공개 저장소로 올리면 안 됩니다(개인정보 처리방침 public/privacy.html).
 * GitHub 토큰은 중계 쪽 스크립트 속성에만 있고 앱에는 중계 주소만 들어갑니다.
 * 코드: 프로젝트 파일 docs/버그신고-중계-코드.gs
 */
/** 구글 Apps Script 웹 앱 주소(사용자 구글 계정의 「내가 좋아하는 것들 - 버그 신고 중계」, 의견 보내기도 이 중계로 받음). */
export const RELAY_URL: string = 'https://script.google.com/macros/s/AKfycbzqKYAp5QdFsyVSbL7_plIQtyMaCQ0gUtU5Pw2-sb78xhVF52FsMENBcgLgcsAdT78t/exec';
/** 의견 종류. 이슈 제목 앞에 [오류]·[제안]·[기타]로 붙습니다. */
export const FEEDBACK_KINDS = [
  { key: 'bug', name: '오류', ask: '어떤 문제가 있었나요?', hint: '무엇을 하다가, 어떻게 됐는지 적어 주세요' },
  { key: 'idea', name: '제안', ask: '어떤 게 있으면 좋겠어요?', hint: '이런 기능이 있으면 좋겠다, 이건 이렇게 바뀌면 좋겠다 같은 것도 좋아요' },
  { key: 'etc', name: '기타', ask: '하고 싶은 말', hint: '궁금한 점이나 하고 싶은 말을 적어 주세요' },
] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number]['key'];
/** 한 번에 보낼 수 있는 글자 수(중계는 본문 6000자까지 받음) */
export const MAX_WHAT = 3000;

/** GitHub에서 다른 사람을 부르거나(@이름) 다른 이슈를 잇지(#번호) 않게 사이에 보이지 않는 글자를 넣습니다. */
export function noMention(t: string): string {
  return t.replace(/([@#])(?=[\w-])/g, '$1\u200b');
}

export function kindOf(k: FeedbackKind) { return FEEDBACK_KINDS.find((x) => x.key === k)!; }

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

export interface BugReport { kind: FeedbackKind; what: string; screen: string; info: DeviceInfo }

export function reportTitle(r: BugReport): string {
  const first = noMention(r.what.trim().split('\n')[0].slice(0, 40));
  return `[${kindOf(r.kind).name}] ${first || r.screen}`;
}

export function reportBody(r: BugReport): string {
  const i = r.info;
  return [
    '### 종류',
    kindOf(r.kind).name,
    '',
    `### ${kindOf(r.kind).ask}`,
    noMention(r.what.trim().slice(0, MAX_WHAT)) || '(적지 않음)',
    '',
    r.kind === 'bug' ? '### 어느 화면에서' : '### 보내기 전에 보던 화면',
    noMention(r.screen.slice(0, 100)),
    '',
    '### 기기 정보 (자동으로 채움)',
    `- 앱 버전: ${i.version}${i.preview ? ' (미리보기)' : ''}`,
    `- 홈 화면 앱으로 실행: ${i.standalone ? '예' : '아니요'}`,
    `- 다크 모드: ${i.dark ? '예' : '아니요'}`,
    `- 화면 크기: ${i.screen}`,
    `- 브라우저: ${i.userAgent}`,
  ].join('\n');
}

export type SendResult = 'sent' | 'failed';
/** 신고를 중계로 보냅니다. text/plain으로 보내서 브라우저의 사전 확인 요청 없이 갑니다. 테스트에서는 바꿔 끼웁니다. */
export type ReportSender = (title: string, body: string) => Promise<SendResult>;
const defaultSender: ReportSender = async (title, body) => {
  if (!RELAY_URL) return 'failed';
  try {
    const res = await fetch(RELAY_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ title, body }) });
    if (!res.ok) return 'failed';
    const data = (await res.json()) as { ok?: boolean };
    return data.ok ? 'sent' : 'failed';
  } catch {
    return 'failed';
  }
};
let sender: ReportSender = defaultSender;
export function sendReport(r: BugReport): Promise<SendResult> { return sender(reportTitle(r), reportBody(r)); }
/** 테스트에서 바꿔 끼웁니다. */
export function setReportSender(x: ReportSender | null): void { sender = x ?? defaultSender; }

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
