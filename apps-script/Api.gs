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
 *  - 카드 정보(제목·#태그·장소 줄·관람 Tip 등)는 Index.html의 var D를 그때그때 읽는다 (복사본을 두지 않음)
 *    → 설문 화면 카드 정보를 고치면 페이지에도 그대로 반영
 *  - 문장·배치는 페이지(js/app.js)가 정한다. 여기서는 값만 돌려준다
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
// POST (Content-Type: text/plain, 본문은 JSON 문자열). type: posters | recommend | reaction
function doPost(e) {
  var p;
  try { p = JSON.parse(e.postData.contents) || {}; } catch (err) { return api_json_({ error: 'invalid' }); }
  try {
    if (p.type === 'posters') return api_json_(api_posters_());
    if (p.type === 'recommend') return api_json_(api_recommend_(p));
    if (p.type === 'reaction') return api_json_(api_reaction_(p));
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

// 설문 화면 card()와 같은 규칙 (좌상단 시간 표시·새 전시·휴실·종료)
function api_hm_(m) { return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2); }
function api_hoursBadge_(d, w) {
  if (w === 1) return '월요일 휴관';
  if (!d.close) return '';
  var val = typeof d.entry === 'string' ? d.entry : api_hm_((w === 3 || w === 6 ? d.close[1] : d.close[0]) * 60 + (d.entry || 0));
  return (d.entry != null ? '입장 마감 ' : '관람 마감 ') + val;
}
function api_isNew_(d, day) { return !!(d.start && day >= d.start && (new Date(day) - new Date(d.start)) / 864e5 < 14); }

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
function api_recommend_(p) {
  var a = {};
  for (var k in p) if (k !== 'type' && k !== 'hp') a[k] = p[k];
  ['companion', 'minutes', 'paid'].forEach(function (key) {
    if (API_ALIAS[key][a[key]] != null) a[key] = API_ALIAS[key][a[key]];
  });
  a.src = a.src || 'pages';

  var res = getRecommendation(a);   // 계산 + '추천+설문' 탭 저장 (설문 화면과 같은 함수)
  var out = { rid: rid_(a), date: res.date, intro: res.intro, totalMin: res.totalMin, fee: res.fee, logged: res.logged };
  if (!res.route.length) { out.error = 'no_match'; return out; }

  var c = api_cards_(), w = new Date(res.date + 'T00:00:00Z').getUTCDay();
  out.items = res.route.map(function (n, i) {
    var d = c.D[n] || {}, x = EXHIBITIONS[n];
    return {
      id: api_id_(n),
      name: n,                                   // Code.gs 전시 이름
      title: d.t || n,                           // 카드 제목 (설문 화면과 같음)
      keywords: d.tags || [],                    // 카드 #태그
      line: d.m || '',                           // 장소 · 시간 · 요금 줄
      blurb: res.blurbs[i] || '',                // 추천 이유 (Code.gs)
      tips: (d.combo ? ['통합관람권(인상파+식객) 15,000원, 식객 매표소 구매'] : []).concat(d.tips || []),   // 관람 Tip
      hoursBadge: api_hoursBadge_(d, w),         // 좌상단: 입장/관람 마감 또는 월요일 휴관
      isNew: api_isNew_(d, res.date),            // 새 전시
      end: d.end || '',                          // 종료일 (yyyy-MM-dd)
      closed: d.closed || null,                  // 휴실 기간 [시작, 끝]
      officialUrl: d.url || '',
      image: d.img ? c.posterBase + d.img : '',
      // 화면에 안 쓰지만 필요하면 쓸 수 있는 Code.gs 값
      minutes: x.minutes, paid: !!x.paid, reviews: x.reviews, topicTags: x.tags,
      reasons: res.reasons[i] || ''
    };
  });
  return out;
}

// ───────────── 6. 반응 (페이지에만 있는 질문) → 같은 응답 번호 줄의 27열부터 ─────────────
var API_REACTIONS = ['기대돼요', '보통이에요', '별로예요'];
var API_REACTION_REASONS = ['관심 없는 주제예요', '동행과 안 맞아 보여요', '시간이 부족해 보여요'];
var API_EXTRA_HEADERS = ['반응(페이지)', '별로 이유(페이지)', '반응 시각(페이지)'];
var API_EXTRA_START = Math.max(HEADERS.length, 26) + 1;   // Code.gs 칸(1~26열) 바로 뒤

function api_reaction_(p) {
  var rid = rid_(p);
  if (!rid || API_REACTIONS.indexOf(p.reaction) < 0) return { rid: rid, error: 'invalid' };
  var why = p.reaction === '별로예요' && API_REACTION_REASONS.indexOf(p.reactionReason) >= 0 ? p.reactionReason : '';
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var sh = sheet_();
    sh.getRange(1, API_EXTRA_START, 1, API_EXTRA_HEADERS.length).setValues([API_EXTRA_HEADERS])
      .setFontWeight('bold').setBackground('#cfe2f3');
    var cell = sh.getLastRow() < 2 ? null :
      sh.getRange(2, 1, sh.getLastRow() - 1, 1).createTextFinder(rid).matchEntireCell(true).findNext();
    if (!cell) return { rid: rid, error: 'invalid' };
    sh.getRange(cell.getRow(), API_EXTRA_START, 1, 3).setValues([[p.reaction, why, new Date()]]);
  } finally { lock.releaseLock(); }
  return { rid: rid };
}

// ───────────── 7. 편집기에서 돌려 보는 함수 (배포 전 확인용) ─────────────
function apiTestRecommend() {
  var e = { postData: { contents: JSON.stringify({
    type: 'recommend', rid: 'test' + Utilities.getUuid().replace(/-/g, '').slice(0, 12).toLowerCase(),
    companion: '가족', minutes: 120, topics: ['체험'], paid: '괜찮음', src: 'pages' }) } };
  Logger.log(doPost(e).getContent());
}
