/**
 * 앱이 불러올 수 있는 곳을 자기 자신, 카카오, OpenStreetMap, 구글(로그인·드라이브 백업)로만 제한합니다(DESIGN 10장, U7-4).
 * 배포 빌드의 index.html에 meta 태그로 넣습니다(vite.config.ts).
 */
export const CSP_DIRECTIVES: Record<string, string[]> = {
  'default-src': ["'self'"],
  // 카카오 지도 SDK는 dapi.kakao.com에서 시작해 daumcdn.net·kakaocdn.net의 파일을 더 불러오고,
  // 검색 결과는 dapi.kakao.com에서 스크립트(JSONP)로 받습니다.
  // 구글 드라이브 백업: 구글 로그인(Google Identity Services)
  'script-src': ["'self'", 'https://*.kakao.com', 'https://*.daumcdn.net', 'https://*.kakaocdn.net', 'https://accounts.google.com'],
  // 의견 보내기: 구글 Apps Script 중계(script.google.com → script.googleusercontent.com으로 넘겨줌)
  'connect-src': ["'self'", 'https://*.kakao.com', 'https://nominatim.openstreetmap.org', 'https://script.google.com', 'https://script.googleusercontent.com', 'https://www.googleapis.com', 'https://accounts.google.com'],
  // 개인정보 처리방침(privacy.html)을 앱 안 창에서 보여 줌
  'frame-src': ["'self'", 'https://accounts.google.com'],
  // 지도 타일: OpenStreetMap(다녀온 곳 지도)
  'img-src': ["'self'", 'blob:', 'data:', 'https://*.daumcdn.net', 'https://tile.openstreetmap.org'],
  'style-src': ["'self'", "'unsafe-inline'", 'https://accounts.google.com'],
  'font-src': ["'self'", 'blob:', 'data:'],
  'worker-src': ["'self'"],
  'manifest-src': ["'self'"],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'none'"],
};

export function cspContent(): string {
  return Object.entries(CSP_DIRECTIVES).map(([k, v]) => `${k} ${v.join(' ')}`).join('; ');
}
