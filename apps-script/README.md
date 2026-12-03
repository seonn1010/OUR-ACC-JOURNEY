# Apps Script — 페이지용 연결 파일 (`Api.gs`)

팀 설문 Apps Script 프로젝트(웹 앱 주소 `…AKfycbxOfJDg…/exec`)에 **파일 하나만 추가**한다.
기존 `Code.gs`(= 팀 저장소 `박대식/ACC전시추천설문_AppsScript.gs`)와 `Index.html`은 고치지 않는다.

## 원칙
- **추천 = `Code.gs`의 `getRecommendation()`을 그대로 부른다** → 입력 정리·계산·`추천+설문` 탭 저장까지 설문 화면과 똑같음
- **사후 설문 = `submitResponse()`, 다시 고르기 아쉬운 점 = `submitRetry()` 그대로** → 같은 줄 16~26열 (설문 화면과 같은 칸)
- **받는 이름도 설문 화면과 같음**: `rid, companion, minutes, topics, paid, date, src, seconds`
- **카드 정보는 `Index.html`의 `var D`를 그때그때 읽는다** (복사본 없음) → 설문 화면 카드 정보를 고치면 페이지에도 반영
- **문장·배치는 페이지(`js/app.js`)가 정한다.** 여기서는 값만 돌려준다
- 꼭 받아야 하는 값은 없다. 빠지거나 이상한 값은 설문 화면과 똑같이 기본값 (`toInput_`)

## 넣는 법 (프로젝트 편집 권한이 있는 사람)
1. 팀 설문 Apps Script 프로젝트 열기
2. `Api` 파일 내용을 전부 지우고 이 폴더의 `Api.gs` 전체 붙여넣기 → 저장
3. (선택) 함수 `apiTestRecommend` 실행 → 실행 로그에 결과 JSON, `추천+설문` 탭에 test로 시작하는 줄 (지워도 됨)
4. 배포 → 배포 관리 → 지금 웹 앱 배포 옆 연필(수정) → 버전: **새 버전** → 배포
   - "새 배포"를 누르면 주소가 바뀐다. 꼭 "배포 관리 → 수정"으로 한다

## 주고받기 (모두 POST, Content-Type: text/plain, 본문은 JSON 문자열)
- `type: "posters"` → `{ posters: [{ id, image }] }` (오늘 열려 있는 전시)
- `type: "recommend"` → `{ rid, date, intro, totalMin, fee, logged, choices, items[] }` / 맞는 전시가 없으면 `error: "no_match"`
  - `choices`: 사후 설문·다시 고르기 보기 `{ good: GOOD, bad: BAD }` (Code.gs 목록 그대로)
  - 보기 글자는 설문 값(`커플·친구`, `60/120`, `괜찮음/무료만`)과 페이지 버튼 글자(`친구·커플`, `1시간/2시간`, `유료도 OK`) 둘 다 받음 (`API_ALIAS`)
  - `items[]` (설문 결과 카드와 같은 내용)
    - `title` 카드 제목 · `keywords` #태그 · `line` 장소·시간·요금 줄 · `blurb` 추천 이유
    - `tips` 관람 Tip 여러 줄 (인상파·식객은 통합관람권이 첫 줄) · `hoursBadge` 입장/관람 마감 또는 월요일 휴관
    - `isNew` 새 전시 · `end` 종료일 · `closed` 휴실 기간 · `officialUrl` · `image`
    - 쓰지 않아도 되는 값: `name, minutes, paid, reviews, topicTags, reasons`
- `type: "survey"` → `submitResponse(a)` (추천 때 값 + `expect, why[], whyEtc, friend, seconds2`) → `{ rid }`
- `type: "retry"` → `submitRetry(a)` (추천 때 값 + `why[], whyEtc`) → `{ rid }`
  - 빠진 답이 있으면 Code.gs가 내는 문장을 그대로 `{ rid, error: "invalid", message }`로 돌려줌
- 기존 설문의 `doGet`(설문 화면)은 그대로라, 포스터 목록도 GET이 아니라 POST로 받는다

## 페이지에 자동으로 반영되는 것 / 안 되는 것
- 자동: 전시 추가·삭제, 점수 규칙, 추천 이유 문장, 카드 정보(`Index.html`의 `D`), 사후 설문·다시 고르기 보기(`GOOD/BAD`), 시트 저장 형식
- 페이지도 고쳐야 함: 질문이나 보기를 새로 추가·이름 변경 (페이지 버튼은 `index.html`에 적혀 있음)
  - 페이지 버튼이 보내는 값(`data-value`)은 설문 값과 같음. 화면 글자(버튼 안 글자)는 마음대로 바꿔도 됨

## 미정
- 후기 숫자 문장: 로직이 없어 페이지에서 비워 둠
- "다른 전시 추천받기": `Code.gs`에 "본 전시 빼고 다시 추천"이 없어 버튼을 뺌
