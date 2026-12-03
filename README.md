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
