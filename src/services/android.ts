/**
 * 안드로이드 앱(TWA)과 주고받기.
 *
 * 안드로이드 앱의 알림 읽기 서비스는 화면(웹)에 직접 글을 넣을 수 없어서
 * - 앱 → 화면: 앱을 열 때 주소의 # 뒤에 `#/?af=…`(JSON)를 붙여 알려 줍니다(# 뒤는 서버로 가지 않음).
 *   예전 앱은 `?af=…`(# 앞)에 붙였으므로 그쪽도 읽습니다.
 *   알림 접근 허락 여부, 알림을 보낸 앱 목록(앱 이름만), 규칙별 날짜별 알림 횟수, 앱이 가진 규칙.
 * - 화면 → 앱: 사용자가 버튼을 눌렀을 때 `intent://` 주소로 앱의 작은 화면을 엽니다.
 *   규칙 저장(어느 앱의, 제목에 어떤 글자가 든 알림을 셀지), 알림 접근 설정 열기.
 * 메시지 내용은 앱에서도 저장하지 않습니다. 횟수만 셉니다.
 */
import type { DateStr } from '../domain/date';

export const ANDROID_PKG = 'io.github.sansoll.myfavorites';
export const ANDROID_KEY = 'androidApp';
export const FEED_PARAM = 'af';

export interface SeenApp { pkg: string; label: string }
export interface AutoCount { rule: string; date: DateStr; n: number }
export interface AndroidFeed {
  access: boolean;
  seen: SeenApp[];
  counts: AutoCount[];
  /** 앱이 지금 가진 규칙(화면 설정과 다르면 다시 저장하라고 안내) */
  rules: string[];
}
/** 설정에 남기는 것(폰마다 달라서 백업에는 넣지 않음) */
export interface AndroidState { access: boolean; seen: SeenApp[]; rules: string[]; at: number }

const PKG = /^[A-Za-z][\w]*(\.[A-Za-z_][\w]*)+$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;

/** 규칙 이름: `앱|제목에 든 글자`. 글자가 비면 그 앱 알림 전부. */
export function ruleKey(pkg: string, who = ''): string {
  return `${pkg}|${who.trim()}`;
}

/** TWA는 referrer를 `android-app://앱아이디`로 줍니다. 앱 아이디가 정확히 같아야 합니다(`…myfavorites.evil` 같은 다른 앱은 안 됨). */
export function fromOurApp(referrer: string): boolean {
  const m = /^android-app:\/\/([^/?#]+)(?:[/?#]|$)/.exec(referrer);
  return m?.[1] === ANDROID_PKG;
}

/** 주소에서 소식을 찾습니다: # 뒤(`#/?af=`) 먼저, 없으면 # 앞(`?af=`, 예전 앱). */
export function feedFromLocation(loc: { search: string; hash: string }): AndroidFeed | null {
  const q = loc.hash.indexOf('?');
  return parseFeed(q >= 0 ? loc.hash.slice(q) : '') ?? parseFeed(loc.search);
}

/**
 * `af`를 읽습니다. 모양이 틀리면 버립니다(누구나 주소를 만들 수 있어서 하나하나 검사).
 * 여러 개면 마지막 것을 씁니다: 앱이 진짜 소식을 맨 끝에 붙이므로, 링크에 미리 넣어 둔 가짜는 무시됩니다.
 */
export function parseFeed(search: string): AndroidFeed | null {
  const raw = new URLSearchParams(search).getAll(FEED_PARAM).at(-1);
  if (!raw || raw.length > 60_000) return null;
  let j: unknown;
  try { j = JSON.parse(raw); } catch { return null; }
  if (typeof j !== 'object' || j === null) return null;
  const o = j as Record<string, unknown>;
  const seen: SeenApp[] = [];
  for (const x of Array.isArray(o.seen) ? o.seen.slice(0, 100) : []) {
    const r = x as Record<string, unknown>;
    if (r && str(r.p, 200) && PKG.test(r.p) && str(r.l, 100)) seen.push({ pkg: r.p, label: r.l.trim() || r.p });
  }
  const counts: AutoCount[] = [];
  for (const x of Array.isArray(o.counts) ? o.counts.slice(0, 2000) : []) {
    const r = x as Record<string, unknown>;
    if (r && str(r.r, 300) && str(r.d, 10) && DATE.test(r.d) && Number.isSafeInteger(r.n) && (r.n as number) > 0) {
      counts.push({ rule: r.r, date: r.d, n: Math.min(r.n as number, 9999) });
    }
  }
  const rules = (Array.isArray(o.rules) ? o.rules.slice(0, 200) : []).filter((x): x is string => str(x, 300));
  return { access: o.access === true, seen, counts, rules };
}

/** 주소(# 앞뒤 모두)에서 `af`를 지웁니다(새로 고침·방문 기록에 남지 않게). */
export function stripFeed(): void {
  const u = new URL(window.location.href);
  let changed = false;
  if (u.searchParams.has(FEED_PARAM)) { u.searchParams.delete(FEED_PARAM); changed = true; }
  const q = u.hash.indexOf('?');
  if (q >= 0) {
    const hp = new URLSearchParams(u.hash.slice(q + 1));
    if (hp.has(FEED_PARAM)) {
      hp.delete(FEED_PARAM);
      const rest = hp.toString();
      u.hash = u.hash.slice(1, q) + (rest ? `?${rest}` : '');
      changed = true;
    }
  }
  if (changed) window.history.replaceState(window.history.state, '', u.toString());
}

function intentUrl(path: string, query: Record<string, string> = {}): string {
  const q = new URLSearchParams(query).toString();
  return `intent://${path}${q ? `?${q}` : ''}#Intent;scheme=myfavorites;package=${ANDROID_PKG};end`;
}

/** 테스트에서 바꿔 끼웁니다. */
export const androidLink = {
  open(url: string): void { window.location.href = url; },
};

/** 규칙을 앱에 저장합니다. 사용자가 누른 직후에만 부릅니다(크롬이 누르지 않은 이동은 막음). */
export function sendRules(rules: string[]): void {
  androidLink.open(intentUrl('autocheck/rules', { r: JSON.stringify(rules) }));
}

/** 안드로이드의 「알림 접근」 설정 화면을 엽니다. */
export function openAccessSettings(): void {
  androidLink.open(intentUrl('autocheck/access'));
}

/** 같은 규칙 묶음인지(순서 무관). */
export function sameRules(a: string[], b: string[]): boolean {
  const x = [...new Set(a)].sort();
  const y = [...new Set(b)].sort();
  return x.length === y.length && x.every((v, i) => v === y[i]);
}
