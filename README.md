# OUR ACC JOURNEY — 페이지 (Vercel: https://our-acc-journey.vercel.app)

배치·디자인·문장 조합을 담당하는 페이지. 입력값 이름과 추천 계산·저장은 팀 설문 Apps Script(`Code.gs`)를 그대로 쓴다.

## 파일
- `index.html` — 화면 (시작 / 입력 / 로딩 / 결과 / 사후 설문 / 다시 고르기 / 끝 / 오류)
  - 버튼의 `data-value`는 팀 설문 값(서버로 가는 값), 버튼 안 글자는 화면용이라 마음대로 바꿔도 됨
- `css/style.css` — 디자인 지시서 값
- `js/config.js` — **Apps Script 주소 한 줄** (`window.API_URL`)
- `js/api.js` — 주고받기 (POST는 `Content-Type: text/plain`으로 JSON 문자열)
- `js/app.js` — 화면 동작 + 결과 문장 조합 (문장 글자는 여기서 바꾼다)
- `mock/` — 가짜 서버와 가짜 포스터. `API_URL`이 비어 있을 때만 불러온다

## 서버 연결
- `js/config.js`의 `API_URL` = 팀 설문 Apps Script 웹 앱 주소
- 그 프로젝트에 `apps-script/Api.gs`를 추가하고 새 버전으로 배포해야 동작한다 → [apps-script/README.md](apps-script/README.md)
- 모든 요청은 POST (`type`: posters / recommend / survey / retry). 주고받는 값은 apps-script/README.md

## 가짜 응답으로 보기
- 주소 뒤에 `?mock=1` → 서버 대신 `mock/` 가짜 응답
- 오류 화면: `?mock=fail`, `?mock=no_match`, `?mock=closed`, `?mock=invalid` (가짜 서버는 월요일을 휴관일로 친다)

## 로컬에서 보기
```
python -m http.server 8080
```

## 기록 관리 (`/admin`)

관리자로 등록한 Google 계정으로 로그인하면 최근 14일간 블로그·인스타·커뮤니티·현장조사 일별 통계가 표시된다. 서울 시간 기준으로 `방문`의 접속 행과 `추천+설문`의 추천 결과 행을 센다. 익명 ID가 `team`으로 시작하는 기록은 집계에서 제외한다.

커뮤니티 링크에는 `?src=community`, 현장조사 QR의 목적지에는 `https://our-acc-journey.vercel.app/?src=field`를 사용한다. 현장조사는 첫 접속 또는 추천 결과 기록이 생긴 날부터 집계한다.

노출 통계는 원본 파일의 `일별 노출` 탭에 `날짜`, `채널`, `노출` 열을 추가하면 표시된다. 채널은 `blog`, `insta`, `community`, `field`를 사용한다. 같은 날짜와 채널에 여러 행이 있으면 해당하는 마지막 숫자를 사용한다. 빈 값은 자료 없음으로 표시한다.

블로그는 팀 저장소의 `marketing/stats.html`에 있는 날짜별 순방문자 수를 우선 표시한다. GitHub 앱을 팀 저장소에만 설치하고 **Contents: Read-only** 권한을 부여한다. Vercel 운영 환경 변수 `ADMIN_BLOG_GITHUB_REPO`에 `owner/repo`, `ADMIN_BLOG_GITHUB_APP_ID`에 앱 ID, `ADMIN_BLOG_GITHUB_APP_KEY`에 앱의 PEM 키를 Base64로 인코딩한 값을 등록한다. 연결이 준비되면 일별 통계를 열거나 새로고침할 때 최대 1분 간격으로 최신 보고서를 확인한다.

자동 연결 대기 중 사용할 최근 수치는 `ADMIN_BLOG_SNAPSHOT` 비밀 환경 변수에 `{"at":"2025-01-02 10:00","rows":[["2025-01-01",12]]}` 형식으로 등록한다. 저장소 조회가 일시적으로 실패하면 현재 서버가 마지막으로 확인한 수치 또는 저장된 사본을 표시한다.

**시트 기록**에서는 연결된 스프레드시트의 탭과 행을 최신 행부터 50개씩 표시한다. 어드민을 열거나 **새로고침**을 누르면 최신 시트 기록을 불러온다.

1. Google Cloud 프로젝트에서 **Google Sheets API**를 사용 설정한다. Google 인증 플랫폼에서 웹 애플리케이션 OAuth 클라이언트를 만들고 승인된 리디렉션 URI에 `https://our-acc-journey.vercel.app/api/admin`을 등록한다. 외부 앱이 테스트 상태라면 관리자 계정을 테스트 사용자에 추가한다.
2. 해당 계정에 원본 기록 시트의 열람 권한이 있는지 확인한다. 시트 ID는 주소에서 `/spreadsheets/d/` 다음에 오는 부분이다.
3. Vercel 프로젝트의 **Production** 환경 변수에 아래 값을 입력하고 배포한다. 범위는 Google 로그인 및 Sheets 읽기 전용이다.

| 변수 | 값 |
| --- | --- |
| `ADMIN_GOOGLE_EMAIL` | 로그인할 관리자 Google 계정 한 개 |
| `ADMIN_TEAM_GOOGLE_EMAILS` | 접속을 허용할 팀원의 Gmail 또는 Google Workspace 이메일. 쉼표나 줄바꿈으로 구분하는 선택 값 |
| `GOOGLE_CLIENT_ID` | 웹 OAuth 클라이언트 ID |
| `GOOGLE_CLIENT_SECRET` | 웹 OAuth 클라이언트 보안 비밀 |
| `ADMIN_SPREADSHEET_ID` | 기존 기록 스프레드시트 ID |
| `ADMIN_SESSION_KEY` | `node -p "require('node:crypto').randomBytes(32).toString('base64url')"`로 생성한 비밀 값 |

팀원을 추가할 때는 팀원의 계정을 Google OAuth 테스트 사용자에도 추가하고, 원본 시트에 열람 권한을 부여한다. 앱은 로그인한 계정의 시트 읽기 권한을 사용한다. 팀원의 접근을 해제하려면 `ADMIN_TEAM_GOOGLE_EMAILS`에서 계정을 빼고 재배포한다.

별도 도메인이나 `http://localhost:<포트>`로 시험할 때는 `ADMIN_ORIGIN`과 OAuth 리디렉션 URI를 함께 설정한다. 대표 관리자 계정이 Gmail 또는 Google Workspace에서 호스팅하는 계정 외에는 해당 계정의 Google OpenID `sub` 값을 `ADMIN_GOOGLE_SUB`에 설정한다. 운영 비밀 값은 Vercel 환경 변수에만 입력한다.

관리자 로그인 및 기록 조회 테스트는 `node --test tests/admin.test.mjs`로 실행한다.
