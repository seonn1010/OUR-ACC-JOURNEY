# Apps Script — 페이지용 API (`Api.gs`)

팀 설문 Apps Script 프로젝트(웹 앱 주소 `…AKfycbxOfJDg…/exec`)에 **파일 하나만 추가**한다.
기존 `Code.gs`(= 팀 저장소 `박대식/ACC전시추천설문_AppsScript.gs`)와 `Index.html`은 고치지 않는다.

## 넣는 법 (프로젝트 편집 권한이 있는 사람)
1. 팀 설문 Apps Script 프로젝트 열기
2. 파일 + → 스크립트 → 이름 `Api` → 이 폴더의 `Api.gs` 전체 붙여넣기 → 저장
3. (선택) 함수 `apiTestRecommend` 실행 → 실행 로그에 결과 JSON, `추천+설문` 탭에 test로 시작하는 줄이 생김 (확인 후 그 줄은 지워도 됨)
4. 배포 → 배포 관리 → 지금 웹 앱 배포 옆 연필(수정) → 버전: **새 버전** → 배포
   - "새 배포"를 누르면 주소가 바뀐다. 꼭 "배포 관리 → 수정"으로 한다
   - 액세스는 지금처럼 "모든 사용자"

## 주고받기 (모두 POST, Content-Type: text/plain, 본문은 JSON 문자열)
- `type: "posters"` → `{ posters: [{ id, image }] }` (오늘 열려 있는 전시)
- `type: "recommend"` → 검사 → `추천+설문` 탭에 한 줄 → `{ requestId, situation, items[], note }` 또는 `{ requestId, error }`
- `type: "reaction"` → 같은 requestId 줄의 반응 칸 채움 → `{ requestId }`
- error: `invalid`(보기 밖 값·동의 없음 → 저장 안 함), `closed`(월요일·1월 1일), `no_match`, `server`
- 기존 설문의 `doGet`(설문 화면)은 그대로라, 포스터 목록도 GET이 아니라 POST로 받는다

## 데이터
- 전시 목록·후기 수·키워드 비율·가중치: `Code.gs`의 `EXHIBITIONS`, `RATIO` 등을 그대로 읽는다 (고치면 양쪽에 반영)
- 장소·팁·공식 링크·포스터: `Api.gs`의 `API_META` (팀 저장소 `박대식/ACC전시추천설문_Index.html`에서 옮김)
  - `EXHIBITIONS`에 전시를 추가하면 `API_META`에도 한 줄 추가해야 페이지에 나온다
- 저장: 설문과 **같은 `추천+설문` 탭**에 한 줄씩 (설문 화면에서 온 줄과 섞여 쌓임)
  - 1~16열은 설문 줄과 같은 형식 (응답 번호 = requestId, 유입 경로 = `pages`, 사후 설문 = `안 함`)
  - 기존 칸에 없는 값은 27열부터: 어디서 · 다시 추천 시 뺀 전시 · 추천 전시 id · 결과 · 반응 · 별로 이유 · 반응 시각 (머리글은 저장할 때 자동으로 써짐)
  - 반응은 같은 응답 번호 줄의 31~33열에 채워짐

## 미정
- **reason(추천 근거 문장)은 규칙 미정** → `[후기 숫자 문장]`. 정해지면 `api_reasonText_`만 고친다
- 입장 마감이 따로 없는 전시는 `closing`을 비운다 (페이지에서 안 보임)
