# OUR ACC JOURNEY — 페이지 (Vercel: https://our-acc-journey.vercel.app)

배치·디자인·문장 조합을 담당하는 페이지. 입력값 이름과 추천 계산·저장은 팀 설문 `Code.gs`를 그대로 쓴다 (2026-12-17부터 같은 Vercel 프로젝트의 서버 함수에서 실행).

## 파일
- `index.html` — 화면 (시작 / 입력 / 로딩 / 결과 / 사후 설문 / 다시 고르기 / 끝 / 오류)
  - 버튼의 `data-value`는 팀 설문 값(서버로 가는 값), 버튼 안 글자는 화면용이라 마음대로 바꿔도 됨
- `css/style.css` — 디자인 지시서 값
- `js/config.js` — **서버 주소 한 줄** (`window.API_URL` = `/api/survey`)
- `api/survey.mjs` + `lib/survey-gas.mjs` — 서버 함수. `apps-script/Code.gs`·`Api.gs`를 그대로 돌려 추천하고 응답 시트에 쓴다 (아래 '서버 연결')
- `js/api.js` — 주고받기 (POST는 `Content-Type: text/plain`으로 JSON 문자열)
- `js/app.js` — 화면 동작 + 결과 문장 조합 (문장 글자는 여기서 바꾼다)
- `food.html` — 맛집·카페 추천 (지도·가게 목록·말로 찾기). 결과 화면의 `맛집 추천받기`를 누르면 iframe으로 덮어서 연다. 직접 고치지 말고 팀 저장소 `박대식/ACC전시별_맛집동선_시안.html`에서 다시 만든다. 문장으로 찾기는 `dongmyeong-matjip.vercel.app/api/ask`를 부르며, 그쪽 `ALLOWED_ORIGINS`에 이 주소가 있어야 동작한다
- `mock/` — 가짜 서버와 가짜 포스터. `API_URL`이 비어 있을 때만 불러온다

## 서버 연결 (2026-12-17부터 Vercel 서버 함수)
- `js/config.js`의 `API_URL` = `/api/survey` (같은 Vercel 주소의 서버 함수 `api/survey.mjs`)
- `/api/survey`는 `apps-script/Code.gs`·`Api.gs`를 **한 글자도 고치지 않고** Node 안에서 그대로 돌린다 (`lib/survey-gas.mjs`). 추천 계산·시트에 쓰는 한 줄 모양이 Apps Script와 같다
  - 시트 쓰기만 Google Sheets API로 바꿨다: 같은 탭(`추천+설문`·`방문`·`이벤트`), 같은 열, 같은 응답 번호 줄 채우기, 숨은 칸(hp) 막기, 팀원(`team…`) 표시
  - 날짜는 서울 시간 `2026. 12. 17 오후 4:17:09` 모양으로 써서 시트가 날짜 값으로 읽는다
- 전시를 바꿀 때는 지금처럼 `apps-script/Code.gs`(계산)와 `apps-script/Index.html`(카드 정보)을 고쳐 PR로 합치면 팀 페이지에 바로 반영된다. 설문 링크(`/exec`)에도 반영하려면 Apps Script 편집기에 붙여 넣고 새 버전으로 배포한다
- 모든 요청은 POST (`type`: posters / recommend / survey / retry / run / event). 주고받는 값은 apps-script/README.md

### 시트에 직접 쓰려면: 서비스 계정 열쇠 (팀원이 직접)
열쇠가 없으면 `/api/survey`는 요청을 설문 Apps Script 웹 앱으로 그대로 넘긴다 (화면·기록이 지금과 똑같음). 아래를 마치면 다음 배포부터 Vercel이 직접 쓴다.
1. Google Cloud 프로젝트(어드민 로그인에 쓰는 곳)에서 **Google Sheets API**가 켜져 있는지 확인 → IAM 및 관리자 → 서비스 계정 → 만들기 (역할은 주지 않아도 됨)
2. 그 서비스 계정 → 키 → 키 추가 → JSON. 받은 파일은 저장소·채팅에 올리지 않는다
3. 응답 스프레드시트 「ACC 전시 추천 설문 (응답)」 → 공유 → 서비스 계정 이메일(`…@….iam.gserviceaccount.com`)을 **편집자**로 추가
4. Vercel 프로젝트 → Settings → Environment Variables (Production)

| 변수 | 값 |
| --- | --- |
| `SURVEY_SA_EMAIL` | JSON 파일의 `client_email` |
| `SURVEY_SA_KEY` | JSON 파일의 `private_key` 전체 (`-----BEGIN PRIVATE KEY-----`부터 끝까지). 줄바꿈이 문제면 Base64로 바꿔 넣어도 됨 |
| `SURVEY_SPREADSHEET_ID` | 선택. 비우면 `ADMIN_SPREADSHEET_ID`(같은 응답 시트)를 쓴다 |

5. Deployments → 마지막 배포 → Redeploy. 그다음 `?team=1`로 열어 추천 한 번 받고 `추천+설문` 탭에 `team…` 줄이 생기는지 확인 (확인 뒤 지워도 됨)

## 가짜 응답으로 보기
- 주소 뒤에 `?mock=1` → 서버 대신 `mock/` 가짜 응답
- 오류 화면: `?mock=fail`, `?mock=no_match`, `?mock=closed`, `?mock=invalid` (가짜 서버는 월요일을 휴관일로 친다)

## 로컬에서 보기
```
python -m http.server 8080
```

## 기록 관리 (`/admin`)

관리자로 등록한 Google 계정으로 로그인하면 `전체 요약 · 블로그 · 인스타 · 현장조사 · 친구 · 입력·설문 대시보드 · 시트 기록` 탭이 보인다. 전체 요약은 네 채널의 최근 30일 노출·방문·행동 합계와 방문→행동 전환율을 비교하고, 행을 누르면 채널 상세로 이동한다. 채널 상세는 KPI 카드, 지표를 바꿔 보는 일별 막대 차트, 퍼널 전환과 일자별 기록을 보여 준다. 서울 시간 기준으로 `방문`의 접속 행과 `추천+설문`의 추천 결과 행을 센다. 익명 ID가 `team`으로 시작하는 기록은 집계에서 제외한다. 커뮤니티는 화면에서 뺐다(서버 집계는 그대로). 채널별로 `방문` 탭에 기록이 처음 생긴 날(예: 블로그 12/8) 전의 방문 수는 그날 행동 수와 같게 채우고, 화면에 연한 막대와 `*`로 표시한다.

커뮤니티 링크에는 `?src=community`, 현장조사 QR의 목적지에는 `https://our-acc-journey.vercel.app/?src=field`를 사용한다. 현장조사와 친구는 첫 접속 또는 추천 결과 기록이 생긴 날부터 집계한다.

유입 태그(`?src=`)는 `lib/admin-statistics.mjs`의 `channelOfSource`가 채널로 묶는다. 인스타는 `insta`와 `insta-ep4`·`insta_story`처럼 `insta` 뒤에 `-`나 `_`로 이어 붙인 값을 모두 합치고, 친구는 `friends`와 `friend`를 합친다. 예전 현장 QR의 `acc`와 그 밖의 값은 채널에 넣지 않는다(시트에는 그대로 남는다).

노출 통계는 원본 파일의 `일별 노출` 탭에 `날짜`, `채널`, `노출` 열을 추가하면 표시된다. 채널은 `blog`, `insta`, `community`, `field`, `friends`를 사용한다. 같은 날짜와 채널에 여러 행이 있으면 해당하는 마지막 숫자를 사용한다. 빈 값은 자료 없음으로 표시한다.

블로그 노출은 대식블로그(파랑)와 희연블로그(빨강)를 쌓아 보여 준다. 대식블로그는 팀 저장소의 `marketing/stats.html`에 있는 날짜별 순방문자 수, 희연블로그는 같은 저장소 `신희연/project/admin/blog-insight/stats-latest.json`의 블로그별 순방문자 수(`uv`) 합계다. 로그인이 필요해 수집되지 않은 블로그는 범례에 "확인 못 함"으로 적는다. 두 파일 모두 아래 GitHub 앱으로 읽는다. GitHub 앱을 팀 저장소에만 설치하고 **Contents: Read-only** 권한을 부여한다. Vercel 운영 환경 변수 `ADMIN_BLOG_GITHUB_REPO`에 `owner/repo`, `ADMIN_BLOG_GITHUB_APP_ID`에 앱 ID, `ADMIN_BLOG_GITHUB_APP_KEY`에 앱의 PEM 키를 Base64로 인코딩한 값을 등록한다. 연결이 준비되면 일별 통계를 열거나 새로고침할 때 최대 1분 간격으로 최신 보고서를 확인한다.

자동 연결 대기 중 사용할 최근 수치는 `ADMIN_BLOG_SNAPSHOT` 비밀 환경 변수에 `{"at":"2025-01-02 10:00","rows":[["2025-01-01",12]]}` 형식으로 등록한다. 저장소 조회가 일시적으로 실패하면 현재 서버가 마지막으로 확인한 수치 또는 저장된 사본을 표시한다.

**입력·설문 대시보드**는 `추천+설문` 탭 한 장으로 계산한다 (`lib/admin-survey.mjs`). 유입 경로가 블로그·인스타·현장조사·친구인 줄만 세고, 직접 접속·커뮤니티 등 그 외 유입은 빼며 뺀 건수를 화면에 적는다. 위에 총 코스 추천 이용 수 · 설문 응답 완료 수 · 긍정 만족도 비율('기대 부합' 4~5점)을 두고, A 영역에 동행·관람 시간·관심 주제·유료 전시·1등 추천 전시·추천 코스 순위의 선택 분포를, B 영역에 점수 분포·좋았던 점·아쉬웠던 점·'다시 고를래요' 이유와 자유 의견을 보여 준다. 팀 설문에는 주관식 칸이 따로 없어서 자유 의견은 '기타 (직접 입력)'에 적은 글이다. 열은 팀 Code.gs 머리글 이름으로 찾고, 못 찾은 열은 화면에 '확인 못 함'으로 적는다.

`/admin?view=dashboard`로 열면 탭 줄·계정 이메일·로그아웃 없이 입력·설문 대시보드만 보인다. 로그인은 그대로 필요하고(등록된 Google 계정만), 로그인 뒤에도 이 화면으로 돌아온다. 화면에서 숨기는 것이라 같은 계정으로 `/admin`을 열면 다른 탭도 볼 수 있다.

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

### 인스타 상세 퍼널 (`/admin` → 인스타 탭 아래)

첫 방문의 유입 경로가 `insta`(`insta-ep4`처럼 이어 붙인 태그 포함)이거나 `utm_source=instagram`인 사람을 익명 ID 기준으로 센다. 단계: 방문 → 시작하기 → 질문 답하기 → 추천 받기 → 추천 결과 → 설문 열기 → 설문 제출. 뒤 단계 기록이 있으면 앞 단계도 지난 것으로 센다. 기록이 없는 단계는 `기록 전`으로 표시한다.

- `방문` 탭: `utm_source`, `utm_medium`, `utm_campaign` 열이 있으면 게시물(`utm_campaign`)·방식(`utm_medium`)별로 묶는다.
- `추천+설문` 탭: 이름에 `기대`가 들어간 열에 값이 있으면 설문 제출로 센다. (2026-12-10: 친구 추천 문항을 빼기로 해서 '추천 의향 4~5점' 단계는 없앴다)
- `이벤트` 탭 (`시각`, `익명 ID`, `이벤트`, `값`, `utm_*`): `Api.gs`의 `type: "event"`가 남긴다 (켜는 법은 apps-script/README.md). `방문` 탭에 UTM 열이 없으면 이 탭의 UTM을 쓴다. 이벤트: `visit`, `start`, `q_who`, `q_time`, `q_topic`, `q_paid`, `submit`, `card_next`, `official_link`, `retry_open`, `survey_open`, `error`(값: 오류 종류).
- `인스타 인사이트` 탭 (`날짜`, `게시물`, `방식`, `도달`, `프로필 방문`, `링크 탭`): 인스타 인사이트 숫자를 직접 옮겨 적는다. `게시물`·`방식`은 링크의 `utm_campaign`·`utm_medium`과 같은 값으로 쓴다.
