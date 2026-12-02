# OUR ACC JOURNEY — 페이지 (GitHub Pages)

배치와 디자인만 담당하는 페이지. 전시 데이터·추천 문장·숫자는 모두 Apps Script 응답으로 받는다.

## 파일
- `index.html` — 화면 5개 (시작 / 입력 / 로딩 / 결과 / 오류)
- `css/style.css` — 디자인 지시서 값
- `js/config.js` — **Apps Script 주소 한 줄** (`window.API_URL`)
- `js/api.js` — 주고받기 (POST는 `Content-Type: text/plain`으로 JSON 문자열)
- `js/app.js` — 화면 동작
- `mock/` — 가짜 서버와 가짜 포스터. `API_URL`이 비어 있을 때만 불러온다

## 진짜 서버에 붙이기
`js/config.js`에서 `window.API_URL = "https://script.google.com/macros/s/…/exec";` 로 바꾼다.
그러면 `mock/` 폴더는 불러오지 않는다 (지워도 된다).

Apps Script 쪽에 필요한 것
- `doPost(e)`: `JSON.parse(e.postData.contents)` → type이 `recommend` / `reaction`
- `doGet(e)`: `e.parameter.type === "posters"` → `{ "posters": [{ "id": "...", "image": "..." }] }`
- 둘 다 `ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON)`

## 가짜 응답으로 오류 화면 보기
주소 뒤에 `?mock=fail`, `?mock=no_match`, `?mock=closed`, `?mock=invalid`
(가짜 서버는 월요일을 휴관일로 친다)

## 로컬에서 보기
```
python -m http.server 8080
```
