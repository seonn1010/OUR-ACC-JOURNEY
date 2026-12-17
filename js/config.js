// 서버 주소. 비워 두면 가짜 응답(mock/mock-api.js)으로 돌아간다.
// 2026-12-17: 같은 Vercel 주소의 서버 함수(/api/survey)로 바꿈. 받는 값·돌려주는 값은 Apps Script 웹 앱과 같다.
//  - Vercel 환경변수에 서비스 계정 열쇠가 있으면 /api/survey가 Code.gs를 직접 돌리고 응답 시트에 쓴다
//  - 열쇠가 없으면 /api/survey가 아래 Apps Script 주소로 그대로 넘긴다 (지금과 똑같이 동작)
// 주소 뒤에 ?mock=1 을 붙여 열면 서버 대신 가짜 응답으로 화면만 확인할 수 있다.
var TEAM_URL = "/api/survey";
// 서버 함수가 오류를 내면 화면이 이 Apps Script 주소로 한 번 더 보낸다 (js/api.js)
window.API_FALLBACK = "https://script.google.com/macros/s/AKfycbxOfJDg2Bqsbnnb0zlNJxplrzdTw4ooe4LduVvCXFETbj1B6h-Y_A3a6CiBaRwFLEid/exec";
window.API_URL = new URLSearchParams(location.search).has("mock") ? "" : TEAM_URL;

// 퍼널 이벤트 기록 (2026-12-09 준비, 2026-12-17 켬). Api.gs의 type: event가 배포되어 있어야 한다.
// 켜면 버튼을 누를 때마다 '이벤트' 탭에 한 줄씩 남는다 (어드민 → 인스타 퍼널)
window.EVENT_LOG = true;   // 2026-12-17 켬 (Api.gs type: event 배포와 같이)
