// Apps Script 웹 앱 주소. 비워 두면 가짜 응답(mock/mock-api.js)으로 돌아간다.
// 팀 설문 프로젝트(+ apps-script/Api.gs) 웹 앱 주소.
// 주소 뒤에 ?mock=1 을 붙여 열면 서버 대신 가짜 응답으로 화면만 확인할 수 있다.
var TEAM_URL = "https://script.google.com/macros/s/AKfycbxOfJDg2Bqsbnnb0zlNJxplrzdTw4ooe4LduVvCXFETbj1B6h-Y_A3a6CiBaRwFLEid/exec";
window.API_URL = new URLSearchParams(location.search).has("mock") ? "" : TEAM_URL;
