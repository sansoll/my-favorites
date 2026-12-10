# 안드로이드 앱 (TWA + 알림 자동 체크)

웹 앱(https://sansoll.github.io/my-favorites/)을 감싼 앱입니다. PWABuilder 대신 이 폴더를 GitHub Actions(`안드로이드 앱` 워크플로)가 빌드합니다.
웹 앱만으로는 할 수 없는 **알림으로 자동 체크**가 들어 있습니다.

## 들어 있는 것

| 파일 | 하는 일 |
|---|---|
| `LauncherActivity` | 웹 앱을 엽니다. 주소의 # 뒤 `#/?af=`(서버로 가지 않음)에 알림 접근 여부, 알림 보낸 앱 목록(이름만), 규칙별 날짜별 횟수를 붙입니다. 소식은 우리 웹 앱 주소(`homeUrl`)에만 붙고, 다른 앱이 다른 사이트로 열게 시켜도 붙지 않습니다. |
| `NotiCounter` | 알림 접근을 켰을 때만 작동. 규칙(앱 + 제목 글자)에 맞는 알림 **횟수만** 셉니다. 제목·내용은 저장하지 않습니다. |
| `BridgeActivity` | 웹 앱이 누른 `intent://autocheck/rules`(규칙 저장), `intent://autocheck/access`(알림 접근 설정 열기)를 받습니다. |
| `AutoCheck` | 위 계산(단위 테스트 `AutoCheckTest`). 횟수는 최근 14일, 앱 목록은 40개까지. |
| `DelegationService` | 웹 앱의 정기 결제 알림을 이 앱 이름으로 띄웁니다. |

웹 쪽은 `src/services/android.ts`(주고받는 모양), `src/data/android.ts`, `src/screens/check/AutoCheck.tsx`입니다. 모양을 바꾸면 양쪽을 같이 고칩니다.

## 빌드

- `android/**`가 바뀌어 main에 올라가거나 Actions에서 `안드로이드 앱` → `Run workflow`를 누르면 빌드합니다.
- 결과(Actions 실행 화면 아래 Artifacts): `app-release.aab`(Play 업로드용), `app-debug.apk`(폰에 바로 설치해 보기용).
- 버전 번호는 실행 번호입니다.

## 서명 (처음 한 번, 사용자가 직접)

Play 업로드용 AAB는 **업로드 키**로 서명해야 합니다. 키는 저장소에 올리지 않고 저장소 비밀값에만 넣습니다.

1. PC에서 키 만들기(자바가 있으면 `keytool`):
   `keytool -genkeypair -v -keystore upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000`
2. `upload.jks`를 base64 글자로 바꾸기: 맥·리눅스 `base64 -i upload.jks`, 윈도 PowerShell `[Convert]::ToBase64String([IO.File]::ReadAllBytes("upload.jks"))`
3. GitHub 저장소 › Settings › Secrets and variables › Actions에 넣기:
   `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`(=upload), `ANDROID_KEY_PASSWORD`
4. `upload.jks`와 비밀번호는 따로 안전하게 보관합니다. Play 앱 서명을 쓰면 잃어버려도 Play에 재설정을 요청할 수 있습니다.

## 주소창 없이 열리게 (Digital Asset Links)

`https://sansoll.github.io/.well-known/assetlinks.json`(저장소 `sansoll/sansoll.github.io`)에 앱 아이디와 SHA-256 지문을 넣습니다.
Play Console › 앱 무결성 › 앱 서명에 나오는 **앱 서명 키**와 **업로드 키** 지문을 둘 다 넣으면 Play에서 받은 앱과 직접 설치한 앱 모두 주소창이 안 뜹니다.
디버그 APK는 실행마다 다른 디버그 키라 주소창이 보일 수 있고, 그때는 알림 자동 체크 소식도 받지 않습니다(웹이 `android-app://` referrer를 확인).

## Play 정책 메모

- 알림 접근(`BIND_NOTIFICATION_LISTENER_SERVICE`)은 사용자가 안드로이드 설정에서 직접 켭니다. 켜기 전에 앱 안에서 무엇을 읽고 무엇을 저장하지 않는지 알리고 동의 버튼을 누르게 합니다(눈에 띄는 공개).
- 읽은 알림은 폰 밖으로 보내지 않습니다. 처리방침 4장에 적었습니다.
- `QUERY_ALL_PACKAGES`는 쓰지 않습니다. 앱 이름은 바탕화면 아이콘이 있는 앱만 봅니다(`<queries>`).
