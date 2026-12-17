// Apps Script 웹 앱 주소. 비워 두면 가짜 응답(mock/mock-api.js)으로 돌아간다.
// 팀 설문 프로젝트(+ apps-script/Api.gs) 웹 앱 주소.
// 주소 뒤에 ?mock=1 을 붙여 열면 서버 대신 가짜 응답으로 화면만 확인할 수 있다.
var TEAM_URL = "https://script.google.com/macros/s/AKfycbxOfJDg2Bqsbnnb0zlNJxplrzdTw4ooe4LduVvCXFETbj1B6h-Y_A3a6CiBaRwFLEid/exec";
window.API_URL = new URLSearchParams(location.search).has("mock") ? "" : TEAM_URL;

// 퍼널 이벤트 기록 (2026-12-09 준비, 2026-12-17 켬). Api.gs의 type: event가 배포되어 있어야 한다.
// 켜면 버튼을 누를 때마다 '이벤트' 탭에 한 줄씩 남는다 (어드민 → 인스타 퍼널)
window.EVENT_LOG = true;   // 2026-12-17 켬 (Api.gs type: event 배포와 같이)
