# OUR ACC JOURNEY — 페이지 (GitHub Pages)

배치와 디자인만 담당하는 페이지. 전시 데이터·추천 문장·숫자는 모두 Apps Script 응답으로 받는다.

## 파일
- `index.html` — 화면 5개 (시작 / 입력 / 로딩 / 결과 / 오류)
- `css/style.css` — 디자인 지시서 값
- `js/config.js` — **Apps Script 주소 한 줄** (`window.API_URL`)
- `js/api.js` — 주고받기 (POST는 `Content-Type: text/plain`으로 JSON 문자열)
- `js/app.js` — 화면 동작
- `mock/` — 가짜 서버와 가짜 포스터. `API_URL`이 비어 있을 때만 불러온다

## 서버 연결
- `js/config.js`의 `API_URL` = 팀 설문 Apps Script 웹 앱 주소
- 그 프로젝트에 `apps-script/Api.gs`를 추가하고 새 버전으로 배포해야 동작한다 → [apps-script/README.md](apps-script/README.md)
- 모든 요청은 POST (`type`: posters / recommend / reaction)

## 가짜 응답으로 보기
- 주소 뒤에 `?mock=1` → 서버 대신 `mock/` 가짜 응답
- 오류 화면: `?mock=fail`, `?mock=no_match`, `?mock=closed`, `?mock=invalid` (가짜 서버는 월요일을 휴관일로 친다)

## 로컬에서 보기
```
python -m http.server 8080
```
