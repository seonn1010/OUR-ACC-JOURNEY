/**
 * OUR ACC JOURNEY — GitHub Pages 페이지용 연결 파일 (팀 설문 프로젝트에 "추가하는" 파일)
 *
 * 넣는 곳: 팀 설문 Apps Script 프로젝트 (박대식/ACC전시추천설문_AppsScript.gs = Code.gs, ACC전시추천설문_Index.html = Index)
 *  - Api 파일 내용을 전부 지우고 이 파일 전체 붙여넣기 → 저장
 *  - 기존 Code.gs·Index.html은 한 글자도 고치지 않는다. 기존 설문(doGet)은 그대로 동작한다
 *  - 배포 → 배포 관리 → (기존 웹 앱) 수정 → 버전: 새 버전 → 배포  (주소는 그대로 유지됨)
 *
 * 원칙 (2026-12-03)
 *  - 추천 = Code.gs getRecommendation() 그대로 부른다 (입력 정리·계산·'추천+설문' 탭 저장까지 설문 화면과 똑같음)
 *  - 받는 이름도 설문 화면과 같다: rid, companion, minutes, topics, paid, date, src, seconds
 *  - 카드 정보는 Index.html의 var D를 그때그때 읽어 고르지 않고 통째로 넘긴다 (복사본·가공 없음)
 *    → 설문 화면 카드 정보를 고치거나 칸을 새로 넣어도 페이지로 그대로 넘어감
 *  - 문장·배치는 페이지(js/app.js)가 정한다. 여기서는 값만 돌려준다
 *  - 사후 설문 = Code.gs submitResponse(), '다시 고를래요' 아쉬운 점 = Code.gs submitRetry() 그대로 (같은 줄 16~26열)
 *  - type: 'run' + fn: 함수 이름 → Code.gs에 새로 생긴 함수도 이 파일을 고치지 않고 페이지에서 부를 수 있다
 *  - 이 파일을 고쳐야 하는 경우는 Index.html의 'var D = { … };' 이름·모양이 바뀔 때뿐
 *
 * 모든 이름에 API_/api_ 를 붙여 Code.gs와 이름이 겹치지 않게 했다 (Apps Script는 파일끼리 전역을 공유함).
 */

// ───────────── 1. 페이지 버튼 글자 → 설문 화면 값 (둘 다 받음) ─────────────
var API_ALIAS = {
  companion: { '친구·커플': '커플·친구' },
  minutes: { '1시간': 60, '2시간': 120 },
  paid: { '유료도 OK': '괜찮음', '유료+무료': '괜찮음' }
};

// ───────────── 2. 입구 ─────────────
// POST (Content-Type: text/plain, 본문은 JSON 문자열)
//  type: posters | recommend | survey(= submitResponse) | retry(= submitRetry) | run(fn: Code.gs 함수 이름)
function doPost(e) {
  var p;
  try { p = JSON.parse(e.postData.contents) || {}; } catch (err) { return api_json_({ error: 'invalid' }); }
  try {
    if (p.type === 'posters') return api_json_(api_posters_());
    if (p.type === 'recommend') return api_json_(api_recommend_(p));
    if (p.type === 'survey') return api_json_(api_run_('submitResponse', p));
    if (p.type === 'retry') return api_json_(api_run_('submitRetry', p));
    if (p.type === 'run') return api_json_(api_run_(p.fn, p));
    if (p.type === 'event') return api_json_(api_event_(p));
  } catch (err) {
    console.error(err);
    return api_json_({ rid: rid_(p), error: 'server' });
  }
  return api_json_({ rid: rid_(p), error: 'invalid' });
}

function api_json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ───────────── 3. 카드 정보: Index.html의 var D, POSTER_BASE, ACC를 읽는다 ─────────────
var API_CARD_CACHE = null;
function api_cards_() {
  if (API_CARD_CACHE) return API_CARD_CACHE;
  var out = { D: {}, posterBase: '' };
  try {
    var html = HtmlService.createHtmlOutputFromFile('Index').getContent();
    var base = /var POSTER_BASE\s*=\s*"([^"]*)"/.exec(html), acc = /var ACC\s*=\s*"([^"]*)"/.exec(html);
    var i = html.indexOf('var D = {'), j = html.indexOf('\n};', i);
    out.posterBase = base ? base[1] : '';
    if (i >= 0 && j > i) {
      out.D = new Function('ACC', 'POSTER_BASE', 'return ' + html.slice(i + 'var D = '.length, j + 2) + ';')(
        acc ? acc[1] : '', out.posterBase);
    }
  } catch (err) { console.error('Index.html 카드 정보 읽기 실패: ' + err); }
  API_CARD_CACHE = out;
  return out;
}

// ───────────── 4. 시작 화면 포스터: 오늘 열려 있는 전시 ─────────────
function api_posters_() {
  var c = api_cards_(), d = todaySeoul_();
  return { posters: EX_ORDER.filter(function (n) {
    var x = EXHIBITIONS[n];
    if (!c.D[n] || !c.D[n].img || d > day_(x.end) || d < day_(x.start)) return false;
    return !(x.closed && d >= day_(x.closed[0]) && d <= day_(x.closed[1]));
  }).map(function (n) { return { id: api_id_(n), image: c.posterBase + c.D[n].img }; }) };
}
function api_id_(n) {
  var d = api_cards_().D[n];
  return d && d.img ? d.img.replace(/_card\.\w+$/, '') : (EXHIBITIONS[n] ? EXHIBITIONS[n].short : '');
}

// ───────────── 5. 추천: Code.gs getRecommendation() 그대로 + 카드 정보 붙이기 ─────────────
function api_normalize_(p) {
  var a = {};
  for (var k in p) if (k !== 'type') a[k] = p[k];
  ['companion', 'minutes', 'paid'].forEach(function (key) {
    if (API_ALIAS[key][a[key]] != null) a[key] = API_ALIAS[key][a[key]];
  });
  a.src = a.src || 'pages';
  return a;
}

function api_recommend_(p) {
  var a = api_normalize_(p);
  var res = getRecommendation(a);   // 계산 + '추천+설문' 탭 저장 (설문 화면과 같은 함수)
  // getRecommendation() 결과를 통째로 + 사후 설문·다시 고르기 보기(Code.gs GOOD/BAD)
  var out = { rid: rid_(a), result: res, choices: { good: GOOD, bad: BAD } };
  if (!res.route.length) out.error = 'no_match';

  // 추천 전시마다 카드 정보(Index.html의 D 한 칸)와 Code.gs 전시 정보를 고르거나 가공하지 않고 통째로 붙인다
  // 무엇을 어떻게 보여줄지(입장 마감·새 전시 계산 등)는 페이지가 정한다
  var c = api_cards_();
  out.items = res.route.map(function (n, i) {
    var d = c.D[n] || {};
    return {
      id: api_id_(n), name: n, rank: i + 1,
      blurb: res.blurbs[i] || '', reasons: res.reasons[i] || '',
      image: d.img ? c.posterBase + d.img : '',
      card: d,                 // Index.html D[전시] 그대로 (t, tags, m, tips, close, entry, start, end, closed, combo, url …)
      data: EXHIBITIONS[n]     // Code.gs EXHIBITIONS[전시] 그대로
    };
  });
  return out;
}

// ───────────── 6. Code.gs 함수 그대로 부르기 (사후 설문·다시 고르기·앞으로 생길 함수) ─────────────
// 설문 화면이 google.script.run으로 부를 수 있는 함수(이름이 _로 끝나지 않는 함수)만 부른다 → 지금보다 더 열리는 것 없음
// 다만 시트를 새로 만드는 setupSheet와 웹 앱 입구(doGet·doPost), 이 파일의 api 함수는 막는다
var API_RUN_BLOCK = ['doGet', 'doPost', 'setupSheet'];
function api_run_(name, p) {
  var a = api_normalize_(p);
  var fn = typeof name === 'string' && /^[A-Za-z][A-Za-z0-9]*$/.test(name) && API_RUN_BLOCK.indexOf(name) < 0 &&
    !/^api/i.test(name) ? globalThis[name] : null;
  if (typeof fn !== 'function') return { rid: rid_(a), error: 'invalid', message: '없는 함수: ' + name };
  delete a.fn;
  var result;
  try { result = fn(a); } catch (err) { return { rid: rid_(a), error: 'invalid', message: String(err && err.message || err) }; }
  return { rid: rid_(a), result: result === undefined ? null : result };
}

// ───────────── 7. 퍼널 이벤트: '이벤트' 탭에 한 줄 (2026-12-09) ─────────────
// 페이지(js/api.js Api.event)가 버튼을 누를 때마다 보낸다. Code.gs는 고치지 않는다.
// 열: 시각 · 익명 ID · 이벤트 · 값 · utm_source · utm_medium · utm_campaign · utm_content (탭이 없으면 만든다)
// 받은 글자는 정해진 모양(영어 소문자·숫자·_·-)만 저장한다 → 시트 수식이 들어갈 수 없다
var API_EVENTS = ['visit', 'start', 'q_who', 'q_time', 'q_topic', 'q_paid', 'submit', 'card_next',
  'official_link', 'retry_open', 'survey_open', 'error'];
var API_EVENT_SHEET_ID = '';   // 비우면 응답 시트와 같은 스프레드시트 (Code.gs sheet_()가 여는 곳, 2026-12-17). 따로 쓰는 시트면 ID를 넣는다
var API_EVENT_HEADERS = ['시각', '익명 ID', '이벤트', '값', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content'];
function api_event_(p) {
  var name = String(p.event || '');
  var vid = String(p.vid || '');
  if (API_EVENTS.indexOf(name) < 0 || !/^(v|team)[a-z0-9]{16}$/.test(vid)) return { error: 'invalid' };
  if (p.hp) return { ok: true };   // 2026-12-17: 숨은 칸에 값이 있으면 봇 → 저장하지 않음 (봇에게는 성공처럼 보임)
  var clean = function (v, max) { v = String(v == null ? '' : v).toLowerCase(); return /^[a-z0-9_-]*$/.test(v) ? v.slice(0, max) : ''; };
  // 2026-12-17: 팀 스크립트는 시트에 붙어 있지 않아(getActiveSpreadsheet()가 비어 있음) '방문' 탭처럼 응답 시트의 스프레드시트에 쓴다
  var book = API_EVENT_SHEET_ID ? SpreadsheetApp.openById(API_EVENT_SHEET_ID) : sheet_().getParent();
  var sheet = book.getSheetByName('이벤트');
  if (!sheet) {
    var lock = LockService.getScriptLock();
    lock.waitLock(5000);
    try {
      sheet = book.getSheetByName('이벤트') || book.insertSheet('이벤트');
      if (sheet.getLastRow() === 0) sheet.appendRow(API_EVENT_HEADERS);
    } finally { lock.releaseLock(); }
  }
  sheet.appendRow([new Date(), vid, name, clean(p.value, 30),
    clean(p.utm_source, 50), clean(p.utm_medium, 50), clean(p.utm_campaign, 50), clean(p.utm_content, 50)]);
  return { ok: true };
}

// ───────────── 8. 편집기에서 돌려 보는 함수 (배포 전 확인용) ─────────────
function apiTestRecommend() {
  var e = { postData: { contents: JSON.stringify({
    type: 'recommend', rid: 'test' + Utilities.getUuid().replace(/-/g, '').slice(0, 12).toLowerCase(),
    companion: '가족', minutes: 120, topics: ['체험'], paid: '괜찮음', src: 'pages' }) } };
  Logger.log(doPost(e).getContent());
}
function apiTestEvent() {
  var e = { postData: { contents: JSON.stringify({ type: 'event', event: 'start', vid: 'team0000000000000000',
    utm_source: 'instagram', utm_medium: 'story', utm_campaign: 'test' }) } };
  Logger.log(doPost(e).getContent());   // '이벤트' 탭에 team으로 시작하는 줄 (지워도 됨, 어드민 집계에서는 빠짐)
}
