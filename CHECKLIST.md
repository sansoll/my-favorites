# 요구사항 확인표

[README](README.md)(요구사항)의 항목을 하나씩 테스트와 맞춰 본 표입니다([PLAN](PLAN.md) "요구사항 확인표").

- **단위:** Vitest(`npm test`). 규칙·저장·화면 부품을 하나씩 따로 확인합니다. 파일은 `src/` 안에 있습니다.
- **통합:** Playwright(`npm run e2e`). 갤럭시 화면 크기의 실제 브라우저로 처음부터 끝까지 눌러 봅니다. 파일은 `tests/e2e/`에 있습니다.
- **상태:** `완료` = 자동 테스트가 있고 통과 / `폰 확인` = 자동 테스트로는 볼 수 없어 폰에서 직접 확인 / `2단계` = 안드로이드 앱에서 할 일(지금 범위 밖)

마지막 확인: 2026-11-30, 단위 281개 · 통합 22개 모두 통과

## 통합 흐름 (PLAN S1~S12)

| 번호 | 흐름 | 통합 테스트 | 단위 테스트 | 상태 |
|---|---|---|---|---|
| S1 | 첫 실행 → 대상 추가(프리셋) → 기록 → 첫 화면·내역·통계 금액 | flows S1, m1 | data/flows S1 | 완료 |
| S2 | 기록 수정으로 환불 → 첫 화면·통계 줄어듦 | flows S2 | data/flows S2, repo/m2, history | 완료 |
| S3 | 분류 삭제 → `기타 › 기타`, 내역에 이전 이름 | flows S3 | data/flows S3, repo/m2, history | 완료 |
| S4 | 정기 결제 → 다음 달에 열기 → 기록 생성, 두 번 열어도 한 건 | flows S4, m3 | data/flows S4, repo/m3 | 완료 |
| S5 | 체크 항목 → 오늘 체크 → 달력·집계 → 해제 | flows S5, m4 | data/flows S5, repo/m4, check | 완료 |
| S6 | 장소 → 다녀온 곳 1번 → 같은 날 같은 장소 → 여전히 1번 | flows S6, m6 | data/flows S6, repo/m6 | 완료 |
| S7 | 내보내기 → 모두 지우기 → 불러오기 → 그대로 | m7 | data/m7, settings | 완료 |
| S8 | 오프라인으로 기록·체크 → 다시 열어도 남음 | flows S8, m0 | data/flows S8 | 완료 |
| S9 | 곡 → 떼창·추가 응원 → 보기 전환 → 가사 수정 후 유지 | m8 | domain/cheer, repo/m8, cheer | 완료 |
| S10 | 테마·글꼴 → 껐다 켜도 유지 | m9 | repo/m9, theme | 완료 |
| S11 | 결산 카드 숫자 = 통계 | m10 | domain/recap, recap | 완료 |
| S12 | 튜토리얼 → 기본 프리셋 창 → 고른 것만, 예시 안 남음 | m10 | tutorial, record | 완료 |

## README 항목별

| README 항목 | 단위 테스트 | 통합 테스트 | 상태 |
|---|---|---|---|
| **공통** | | | |
| PWA, 오프라인 작동 | – | m0 설치 조건과 오프라인, flows S8 | 완료 |
| 로그인·서버 없이 폰에만 저장 | data/m7 CSP(자기 자신·카카오·OSM만) | m7, m11 보안 정책 위반 없음 | 완료 |
| 하단 탭 5개 | app/App | m0 | 완료 |
| **튜토리얼** | | | |
| 첫 실행 때만, 강조된 곳을 눌러도 넘어감, 이전·다음·건너뛰기·시작하기 | tutorial | m10 S12 | 완료 |
| 설정에서 다시 보기 | tutorial | – | 완료 |
| 예시는 저장 안 함 | tutorial | m10 S12 | 완료 |
| 기본 프리셋 묻기(가수용·배우용·취미용 / 나중에), 설정에서 다시 추가 | repo/m1, record, history(프리셋 화면) | m10 S12, m1 | 완료 |
| **목록 구조** | | | |
| 대상 → 분류 → 세부, 처음엔 `기타`만, `기타`는 못 지움 | repo/m1, repo/m2, components(편집 목록) | – | 완료 |
| 분류·세부는 대상마다 따로, 통계에서만 공백 뺀 같은 이름 합침 | repo/m1, repo/m6 | – | 완료 |
| 추가·이름 바꾸기·순서·삭제는 기록 화면 `편집`(길게 누르기) | components, record | flows S3 | 완료 |
| 항목 옆 이번 달 금액 | repo/m1(U1-4) | m1, flows S3 | 완료 |
| 프리셋 복사, 고칠 때 적용 범위(프리셋에만/대상 전체/골라서) | repo/m1, repo/m2, history | – | 완료 |
| **지출 기록** | | | |
| 대상 → 분류 → 세부 → 금액 → 저장 → "저장했어요" | record | m1, flows S1 | 완료 |
| 세부 건너뛰면 `기타`, 기타 내용 칸 | repo/m1, record | m6 | 완료 |
| 날짜는 오늘 기본·바꾸기, 미래는 `예정` | domain/date, repo/m1, components(날짜 달력) | – | 완료 |
| 메모는 접어 두고 선택 | place(메모 시트) | m11 | 완료 |
| 장소: 국내 카카오, 해외 OpenStreetMap | repo/m5, place, kakao | m5, m11 | 완료 |
| 이름을 다르게 검색해도 같은 장소 | repo/m5 | flows S6 | 완료 |
| 결과 없음·인터넷 없음 → 이름만, 나중에 연결 | repo/m5, place | m6, flows S6 | 완료 |
| 카카오는 번호·이름만 저장(주소·좌표 없음) | repo/m5 | – | 완료 |
| 지도 열기(국내 카카오맵·해외 구글 지도), 출처 표시 | repo/m5, place | m5, m11 | 완료 |
| 카카오 한도 넘으면 그날만 막힘(청구 없음) | – | – | 폰 확인(카카오 설정) |
| **정기 결제** | | | |
| `매달 반복` 또는 설정에서 등록 | recurring | m3, flows S4 | 완료 |
| 결제일에 자동 기록, 전까지 `예정`, 31일은 마지막 날 | repo/m3, domain/date | flows S4 | 완료 |
| 알림 기본 켜짐·전날 오후 8시, 시간 변경·끄기, 꺼도 안내·자동 기록 유지 | repo/m3, recurring | m3 | 완료 |
| 결제마다 켜기·끄기, 수정·삭제 | repo/m3, recurring | – | 완료 |
| 닫혀 있을 때 정확한 시간 알림 | – | – | 2단계 |
| **내역** | | | |
| 최신순, 대상·기간으로 거르기 | repo/m2, history | – | 완료 |
| 보기 전용 → `수정` → 수정 중에만 `삭제` | history | flows S2 | 완료 |
| 여러 건 옮기기·지우기, `되돌리기` | repo/m2, history | – | 완료 |
| 환불(결제 이하), 집계 = 결제 − 환불, 전액 환불도 남음 | repo/m2, history, data/flows S2 | flows S2 | 완료 |
| **삭제** | | | |
| 범위와 건수를 보여 주고 확인 | history(목록 삭제 확인 창) | flows S3 | 완료 |
| 대상 / 분류 / 세부 / 데이터만 삭제 결과 | repo/m2, history | flows S3 | 완료 |
| `기타`로 옮긴 기록에 이전 이름 | repo/m2, data/flows S3 | flows S3 | 완료 |
| **통계** | | | |
| 월·연, 이전 기간, 기본은 이번 달 | repo/m6, stats | m6 | 완료 |
| 총액, 1위, 대상·분류·세부 랭킹 | repo/m6, stats | m6, flows S1 | 완료 |
| **다녀온 곳** | | | |
| 올해·전체, 많이 간 순·최근 순·많이 쓴 순 | repo/m6 | – | 완료 |
| 횟수·쓴 돈·함께한 대상, 펼치면 날짜별 기록 | repo/m6, stats | m6, flows S6 | 완료 |
| 같은 날 같은 장소는 한 번 | repo/m6, data/flows S6 | flows S6 | 완료 |
| 지도 앱으로 열기, 이름 바꾸기, 나중에 연결 | repo/m5, repo/m6, stats, place | m5 | 완료 |
| **체크 달력** | | | |
| `대상 + 이름` 체크 항목, 여러 개, 켜기·끄기 | repo/m4, check | m4, flows S5 | 완료 |
| 기록 탭 `오늘 체크`, 달력에서 지난 날 체크·해제, 미래는 못 함 | repo/m4, check | flows S5 | 완료 |
| 이번 달·지난달·올해 날 수 | repo/m4, data/flows S5 | flows S5 | 완료 |
| 달력 표지(모든 달·이번 달만), 사진 창문 켜기·끄기 | repo/m4, check | m4 | 완료 |
| 알림으로 자동 체크: 앱·제목 글자 고르기, 동의 안내, 앱이 센 횟수 채우기(지운 날 제외) | repo/autocheck, check | – | 완료(웹) · 폰 확인(안드로이드) |
| **연말 결산** | | | |
| 카드 8장, TOP 3, 빈 카드 건너뛰기 | domain/recap | m10 S11 | 완료 |
| 새해 첫 실행 때 한 번, 처음만 축하 | domain/recap, recap | – | 완료 |
| 밀어서 넘기기, 통계에서 연도 골라 다시 보기, 이미지 공유 | recap | m10 S11 | 완료 |
| **응원법** | | | |
| 대상별·곡별 저장, 제목 검색, 붙여넣기 | repo/m8, domain/cheer, cheer | m8 | 완료 |
| 원본과 응원법 층 따로, 초기화해도 원본 남음 | repo/m8, cheer | m8 | 완료 |
| 떼창 색칠(기본 4색, 설정에서 색), 추가 응원 앞·뒤·줄 위·줄 아래 | domain/cheer, repo/m8, cheer | m8 | 완료 |
| 가사 수정·초기화·곡 삭제는 편집 안 | cheer | m8 | 완료 |
| 응원법 이미지에서 색·하이라이트로 응원법 채우기, 고친 뒤 저장 | domain/cheerImage, cheer | cheer-image | 완료 |
| 곡마다 링크 여러 개(http·https만) | repo/m8, cheer | – | 완료 |
| 응원법·원본·외우기 보기 표 | domain/cheer, cheer | m8 S9 | 완료 |
| 공연장 모드(응원법 보기에서만, 화면 꺼짐 방지) | cheer | m8 | 완료 |
| 펼친 횟수(30분 안 다시 안 셈) | domain/cheer, repo/m8, cheer | – | 완료 |
| **테마와 꾸미기** | | | |
| 기본 테마(라이트·다크), 다섯 가지 색 | repo/m9, theme/color | m9 | 완료 |
| 사진으로 테마, 다른 조합 5개, 스포이드, 한 가지 색 사진 | theme/color, theme | m9 S10 | 완료 |
| 글자색 자동·직접, 대비 낮으면 알리기만 | theme/color, theme | – | 완료 |
| 글꼴 넣기(.ttf·.otf·.woff2), 내보내기에서 뺌 | repo/m9, theme, data/m7 | m9 S10 | 완료 |
| 대상 사진(분류·세부·응원법 위쪽, 내역 아이콘) | repo/m9, theme | – | 완료 |
| 대상 색·분류 색은 통계·내역에만 | data/flows(대상 색), repo/m9 | – | 완료 |
| 시스템 글자 크기 따름 | theme/fontsize | – | 완료(폰에서도 확인) |
| **저장과 내보내기** | | | |
| 영구 저장 요청 | data/db | – | 완료 |
| JSON 하나로 내보내기·불러오기(덮어쓰기 전 확인) | data/m7, settings | m7 S7 | 완료 |
| 사진·표지·글꼴은 내보내기에 없음 | data/m7 | – | 완료 |
| 모든 데이터 지우기(확인 후) | data/m7, settings | m7 | 완료 |
| 링크는 http·https만 | data/m7, repo/m8, cheer | – | 완료 |
| 사진은 줄여서 다시 저장, 촬영 위치 정보 안 남김 | repo/m4(긴 변 900px) | m4, flows(EXIF 빼고 저장) | 완료 |
| 지출 기록·가사를 저장소에 올리지 않음 | – | – | 작업 규칙(코드 아님) |
| **설치** | | | |
| GitHub Pages에 배포, 홈 화면 설치 | – | m0(설치 조건), GitHub Actions 배포 | 완료 |
| 안드로이드 앱(APK) | – | – | 2단계 |
