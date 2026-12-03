/**
 * OUR ACC JOURNEY — GitHub Pages 페이지용 API (팀 설문 프로젝트에 "추가하는" 파일)
 *
 * 넣는 곳: 팀 설문 Apps Script 프로젝트 (박대식/ACC전시추천설문_AppsScript.gs가 Code.gs로 들어 있는 프로젝트)
 *  - 파일 + → 스크립트 → 이름 Api → 이 파일 전체 붙여넣기 → 저장
 *  - 기존 Code.gs·Index.html은 한 글자도 고치지 않는다. 기존 설문(doGet)은 그대로 동작한다
 *  - 배포 → 배포 관리 → (기존 웹 앱) 수정 → 버전: 새 버전 → 배포  (주소는 그대로 유지됨)
 *
 * 하는 일
 *  - doPost 하나만 새로 만든다 (기존 프로젝트에는 doPost가 없음)
 *  - 전시 데이터·키워드 비율·가중치는 Code.gs의 EXHIBITIONS, RATIO, COMPANION_WEIGHT 등을 그대로 읽는다 (데이터는 한 곳)
 *  - 추천 계산은 Code.gs recommend()와 같은 규칙. 다른 점: 관람일을 받고, exclude를 빼고, 최대 2개
 *  - 저장은 설문과 같은 '추천+설문' 탭에 한 줄씩 (1~16열은 설문과 같은 형식, 유입 경로 = pages)
 *    기존 칸에 없는 값(어디서, 반응 등)은 맨 오른쪽 27열부터 붙인다
 *
 * 주고받는 칸 이름은 작업 요청서 2번 확정본. 바꾸면 페이지(js/app.js)도 같이 바꾼다.
 * 모든 이름에 API_/api_ 를 붙여 Code.gs와 이름이 겹치지 않게 했다 (Apps Script는 파일끼리 전역을 공유함).
 */

// ───────────── 1. 정해진 보기 (페이지 index.html의 data-value와 똑같아야 함) ─────────────
var API_CHOICES = {
  who: ['혼자', '친구·커플', '가족'],
  time: ['1시간', '2시간'],
  paid: ['유료도 OK', '무료만'],
  tastes: ['명화·그림', '체험', '미디어·사운드', '역사·문화', '포토존·인증'],
  from: ['광주시민', '타지인'],
  reaction: ['기대돼요', '보통이에요', '별로예요'],
  reactionReason: ['관심 없는 주제예요', '동행과 안 맞아 보여요', '시간이 부족해 보여요']
};

// 추천 근거 문장 규칙은 아직 미정 (작업 요청서 2번 ⚠️). 정해지면 api_reasonText_만 고친다.
var API_REASON_PLACEHOLDER = '[후기 숫자 문장]';
var API_MAX_ITEMS = 2;

// 페이지 '친구·커플' ↔ Code.gs '커플·친구'
var API_COMPANION = { '혼자': '혼자', '친구·커플': '커플·친구', '가족': '가족' };

// 화면에 보여 줄 정보 (박대식/ACC전시추천설문_Index.html에서 옮김). 키는 Code.gs EXHIBITIONS의 전시 이름
var API_POSTER_BASE = 'https://raw.githubusercontent.com/denispark2/daesik/main/acc_posters/';
var API_ACC_URL = 'https://www.acc.go.kr/main/exhibition.do?PID=0202&action=Read&bnkey=';
var API_META = {
  '인상파, 찬란한 순간들': { id: 'impressionism', place: '문화창조원 복합전시 6·7관', price: '유료 13,000원',
    tip: '주말엔 매표 대기가 있어요, 미리 예매하세요', url: 'EM_0000009913', img: 'impressionism_card.jpg' },
  '길 위의 노마드': { id: 'nomad', place: '아시아문화박물관 상설전시실 1', price: '무료',
    tip: '넓어서 구역 순서대로 보는 게 좋아요', url: 'EM_0000009132', img: 'nomad_card.jpg' },
  '식객: 맛의 뒤편': { id: 'sikgaek', place: '어린이문화원 다목적홀', price: '유료 10,000원',
    tip: '문화패스가 있으면 5,000원이에요', url: 'EM_0000009927', img: 'sikgaek_card.jpg' },
  '몬순으로 열린 세계': { id: 'monsoon', place: '아시아문화박물관 상설전시실 2', price: '무료',
    tip: '생각보다 오래 걸려요, VR은 대기가 있어요', url: 'EM_0000007015', img: 'monsoon_card.jpg' },
  '2026 ACC 미래상: 김영은': { id: 'kimyoungeun', place: '문화창조원 복합전시 1관', price: '무료',
    tip: '60분 순환 재생, 매시 정각에 시작해요', url: 'EM_0000009929', img: 'kimyoungeun_card.jpg' },
  '미틸라 회화': { id: 'mithila', place: '아시아문화박물관 기획전시실 2', price: '무료',
    tip: '안내 영상을 먼저 보면 좋아요', url: 'EM_0000009948', img: 'mithila_card.jpg' },
  '사변적 공동체': { id: 'speculative', place: '문화창조원 창제작 스튜디오', price: '무료',
    tip: '', url: 'EM_0000010284', img: 'speculative_card.jpg' },
  '샤나메의 길': { id: 'shahnameh', place: '아시아문화박물관 아시아이야기지도(B3)', price: '무료',
    tip: '예약 없이 자유 관람이에요', url: 'EM_0000010355', img: 'shahnameh_card.jpg' }
};

// Code.gs에 있고 API_META에도 있는 전시만 쓴다 (전시가 추가되면 API_META에도 한 줄 추가)
function api_names_() { return EX_ORDER.filter(function (n) { return API_META[n]; }); }
function api_nameOf_(id) {
  var names = api_names_();
  for (var i = 0; i < names.length; i++) if (API_META[names[i]].id === id) return names[i];
  return '';
}

// ───────────── 2. 입구 ─────────────
// POST (Content-Type: text/plain, 본문은 JSON 문자열). type: posters | recommend | reaction
function doPost(e) {
  var p;
  try { p = JSON.parse(e.postData.contents); } catch (err) { return api_json_({ error: 'invalid' }); }
  try {
    if (p && p.type === 'posters') return api_json_(api_posters_());
    if (p && p.type === 'recommend') return api_json_(api_handleRecommend_(p));
    if (p && p.type === 'reaction') return api_json_(api_handleReaction_(p));
  } catch (err) {
    console.error(err);
    return api_json_({ requestId: p && p.requestId, error: 'server' });
  }
  return api_json_({ requestId: p && p.requestId, error: 'invalid' });
}

function api_json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// 시작 화면 포스터: 오늘 열려 있는 전시
function api_posters_() {
  var today = api_today_();
  return { posters: api_names_().filter(function (n) {
    return API_META[n].img && api_isOpen_(n, today);
  }).map(function (n) { return { id: API_META[n].id, image: API_POSTER_BASE + API_META[n].img }; }) };
}

// ───────────── 3. 날짜 ─────────────
function api_today_() { return day_(Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd')); }
function api_isDate_(v) { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(day_(v)); }
function api_isClosedDay_(d) { return d.getDay() === 1 || (d.getMonth() === 0 && d.getDate() === 1); } // 월요일·1월 1일
function api_isOpen_(n, d) {
  var x = EXHIBITIONS[n];
  if (d > day_(x.end) || d < day_(x.start)) return false;
  if (x.closed && d >= day_(x.closed[0]) && d <= day_(x.closed[1])) return false;
  return true;
}
// 입장 마감 (Code.gs hoursText_와 같은 규칙). 따로 정해지지 않은 전시는 비움
function api_closing_(n, d) {
  var x = EXHIBITIONS[n], wd = d.getDay();
  var late = x.hours === 'both' && (wd === 3 || wd === 6);
  if (x.entry === 'minus60') return late ? '19:00' : '17:00';
  return x.entry || '';
}

// ───────────── 4. 추천 계산 (Code.gs recommend()와 같은 규칙 + 관람일·exclude·최대 2개) ─────────────
function api_recommend_(a) {
  var d = a.date, topics = a.topics || [], intro = topics.length === 0;
  var paidOk = intro ? false : a.paidOk;
  var cands = api_names_().filter(function (n) {
    if (a.exclude.indexOf(n) >= 0) return false;
    if (!api_isOpen_(n, d)) return false;
    if (EXHIBITIONS[n].paid && !paidOk) return false;
    return true;
  });
  var empty = { route: [], intro: intro };
  if (!cands.length) return empty;

  var w = {}, k;
  for (k in COMPANION_WEIGHT[a.companion]) w[k] = COMPANION_WEIGHT[a.companion][k];
  if (intro) {
    TASTE_KEYS.forEach(function (t) { delete w[t]; });
    for (k in INTRO_ADD) w[k] = (w[k] || 0) + INTRO_ADD[k];
  }
  var raw = {}, sum = 0;
  cands.forEach(function (n) {
    var s = 0, kk;
    for (kk in w) s += ratio_(n, kk) * w[kk];
    for (kk in VISITOR_ADJ) s += ratio_(n, kk) * VISITOR_ADJ[kk];
    raw[n] = s; sum += s;
  });
  var mean = sum / cands.length, shr = {}, mx = -Infinity;
  cands.forEach(function (n) {
    var r = EXHIBITIONS[n].reviews;
    shr[n] = (r * raw[n] + SHRINK * mean) / (r + SHRINK);
    if (shr[n] > mx) mx = shr[n];
  });

  var score = {}, match = {}, flag = {};
  cands.forEach(function (n) {
    var x = EXHIBITIONS[n], s = shr[n] / mx * 100, m = 0;
    topics.forEach(function (t) {
      var g = x.tags[t] || 0;
      if (g === 2) { s += TAG_REP; m += 2; } else if (g === 1) { s += TAG_SUB; m += 1; }
    });
    if (companionMatch_(a.companion, n)) m += 1;
    if (x.paid && paidOk) s += PAID_BONUS;
    if (diffDays_(d, day_(x.start)) < WINDOW_DAYS) { s += NEW_BONUS; m += 1; flag[n] = 1; }
    else if (diffDays_(day_(x.end), d) < WINDOW_DAYS) { s += END_BONUS; m += 1; flag[n] = 1; }
    score[n] = s; match[n] = m;
  });

  var first, pool;
  var byScore = function (p, n) { return score[n] > score[p] ? n : p; };
  if (intro) {
    first = cands.reduce(byScore);
    pool = cands.filter(function (n) {
      if (n === first || !companionMatch_(a.companion, n)) return false;
      var hasRep = Object.keys(EXHIBITIONS[n].tags).some(function (t) { return EXHIBITIONS[n].tags[t] === 2; });
      return hasRep || flag[n];
    });
  } else {
    var tagged = cands.filter(function (n) { return topics.some(function (t) { return EXHIBITIONS[n].tags[t]; }); });
    if (!tagged.length) return empty;
    first = tagged.reduce(byScore);
    pool = cands.filter(function (n) { return n !== first && match[n] >= 2; });
  }

  // 1시간 = 1개, 2시간 = 120분 안에서 점수 합이 가장 큰 2개
  var best = { total: score[first], seq: [first] };
  if (a.minutes === 120) {
    pool.forEach(function (n) {
      var seq = order_([first, n]);
      if (routeMin_(seq) > 120) return;
      var tot = score[first] + score[n];
      if (tot > best.total) best = { total: tot, seq: seq };
    });
  }
  return { route: best.seq.slice(0, API_MAX_ITEMS), intro: intro, scores: score };
}

// ───────────── 5. 결과 문장 ─────────────
function api_josa_(word, withBatchim, without) {
  var c = word.charCodeAt(word.length - 1);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? withBatchim : without;
}
function api_situation_(p) {
  return { '혼자': '혼자', '친구·커플': '친구·커플과', '가족': '가족과' }[p.who] + ' ' + p.time + ' · ' + p.paid;
}
function api_match_(p) {
  var words = [p.who].concat(p.tastes), last = words[words.length - 1];
  return words.join(' · ') + api_josa_(last, '을', '를') + ' 고른 분께';
}
// 추천 근거 — 규칙 미정. 쓸 수 있는 숫자: 후기 수 EXHIBITIONS[n].reviews,
// 키워드별 후기 수 ≈ Math.round(ratio_(n, 키워드) * reviews)  (예: 가족 → '아이 동반')
function api_reasonText_(n, p) { return API_REASON_PLACEHOLDER; }

function api_item_(n, p, d) {
  var x = EXHIBITIONS[n], m = API_META[n];
  return {
    id: m.id, title: n, place: m.place, price: m.price,
    minutes: x.minutes || '',
    closing: api_closing_(n, d),
    match: api_match_(p),
    reason: api_reasonText_(n, p),
    basis: '블로그 후기 ' + x.reviews.toLocaleString('ko-KR') + '개 기준',
    tags: Object.keys(x.tags).filter(function (t) { return API_CHOICES.tastes.indexOf(t) >= 0; }),
    tip: m.tip || '',
    officialUrl: API_ACC_URL + m.url,
    image: m.img ? API_POSTER_BASE + m.img : ''
  };
}

// ───────────── 6. 입력값 검사 (정해진 보기 밖이면 저장하지 않음) ─────────────
function api_isRequestId_(v) { return typeof v === 'string' && /^[a-z0-9]{16}$/.test(v); }

function api_validRecommend_(p) {
  if (p.agree !== true || !api_isRequestId_(p.requestId) || !api_isDate_(p.date)) return false;
  var d = day_(p.date), today = api_today_();
  if (d < today || diffDays_(d, today) > 365) return false;
  var keys = ['who', 'time', 'paid', 'from'];
  for (var i = 0; i < keys.length; i++) if (API_CHOICES[keys[i]].indexOf(p[keys[i]]) < 0) return false;
  if (!Array.isArray(p.tastes) || p.tastes.length > 2) return false;
  if (!p.tastes.every(function (t, j) { return API_CHOICES.tastes.indexOf(t) >= 0 && p.tastes.indexOf(t) === j; })) return false;
  if (!Array.isArray(p.exclude) || p.exclude.length > api_names_().length) return false;
  if (!p.exclude.every(function (id) { return typeof id === 'string' && api_nameOf_(id); })) return false;
  return true;
}

function api_validReaction_(p) {
  if (p.agree !== true || !api_isRequestId_(p.requestId)) return false;
  if (API_CHOICES.reaction.indexOf(p.reaction) < 0) return false;
  if (p.reactionReason != null && p.reactionReason !== '') {
    if (p.reaction !== '별로예요' || API_CHOICES.reactionReason.indexOf(p.reactionReason) < 0) return false;
  }
  return true;
}

// ───────────── 7. 추천 요청 / 반응 ─────────────
function api_handleRecommend_(p) {
  if (!api_validRecommend_(p)) return { requestId: api_isRequestId_(p.requestId) ? p.requestId : '', error: 'invalid' };
  var d = day_(p.date), res = { requestId: p.requestId };
  if (api_isClosedDay_(d)) {
    res.error = 'closed';
  } else {
    var r = api_recommend_({
      companion: API_COMPANION[p.who],
      minutes: p.time === '2시간' ? 120 : 60,
      topics: p.tastes,
      paidOk: p.paid === '유료도 OK',
      date: d,
      exclude: p.exclude.map(api_nameOf_)
    });
    var calc = r;
    if (!r.route.length) {
      res.error = 'no_match';
    } else {
      res.situation = api_situation_(p);
      res.items = r.route.map(function (n) { return api_item_(n, p, d); });
      var allFree = r.route.every(function (n) { return !EXHIBITIONS[n].paid; });
      res.note = (p.paid === '유료도 OK' && !r.intro && allFree) ? '유료까지 봤는데 지금 상황엔 무료 전시가 더 잘 맞아요' : '';
    }
  }
  api_saveRequest_(p, res, calc || null, d);
  return res;
}

function api_handleReaction_(p) {
  if (!api_validReaction_(p)) return { requestId: api_isRequestId_(p.requestId) ? p.requestId : '', error: 'invalid' };
  return api_saveReaction_(p) ? { requestId: p.requestId } : { requestId: p.requestId, error: 'invalid' };
}

// ───────────── 8. 시트 저장: 기존 '추천+설문' 탭에 설문 응답과 같이 ─────────────
// 1~16열은 Code.gs HEADERS와 같은 형식으로 채운다 (Code.gs sheet_()·fmtDate_·feeText_·hoursText_를 그대로 씀).
//  - 유입 경로 = 'pages' (설문 화면에서 온 줄과 구분)
//  - 사후 설문 = '안 함' (페이지에는 사후 설문이 없음)
// 기존 칸에 없는 값은 Code.gs HEADERS 뒤(27열~)에 붙인다. 머리글은 저장할 때마다 다시 써 둔다.
var API_EXTRA_HEADERS = ['어디서(페이지)', '다시 추천 시 뺀 전시(페이지)', '추천 전시 id(페이지)', '결과(페이지)',
  '반응(페이지)', '별로 이유(페이지)', '반응 시각(페이지)'];
// 27열부터 고정 (Code.gs가 2026-12-02 전 버전이라 HEADERS가 짧아도 '다시 고름' 24~26열과 겹치지 않게)
var API_EXTRA_START = Math.max(HEADERS.length, 26) + 1;
function api_col_(name) { return API_EXTRA_START + API_EXTRA_HEADERS.indexOf(name); }

function api_writeExtraHeaders_(sh) {
  sh.getRange(1, API_EXTRA_START, 1, API_EXTRA_HEADERS.length).setValues([API_EXTRA_HEADERS])
    .setFontWeight('bold').setBackground('#cfe2f3');
}

function api_findRow_(sh, requestId) {
  if (sh.getLastRow() < 2) return 0;
  var cell = sh.getRange(2, 1, sh.getLastRow() - 1, 1).createTextFinder(requestId).matchEntireCell(true).findNext();
  return cell ? cell.getRow() : 0;
}

// 추천 동선 ~ 전시별 점수 (Code.gs resultCells_와 같은 모양)
function api_resultCells_(res, calc, d) {
  var route = calc && calc.route && calc.route.length && !res.error ? calc.route : [];
  if (!route.length) {
    var why = res.error === 'closed' ? '휴관일' : '조건에 맞는 전시가 없음';
    return ['추천 전시 없음', 0, why, '', '', ''];
  }
  var lines = function (fn) {
    return route.map(function (n, i) { return (i + 1) + '. ' + EXHIBITIONS[n].short + ': ' + fn(n, i); }).join('\n');
  };
  return [
    route.map(function (n) { return EXHIBITIONS[n].short + ' (' + EXHIBITIONS[n].building + ', ' + EXHIBITIONS[n].minutes + '분)'; }).join(' → '),
    routeMin_(route),
    lines(function (n, i) { return res.items[i].match + ' · ' + res.items[i].reason; }),
    feeText_(route, d) + '\n' + lines(function (n) { return EXHIBITIONS[n].fee; }),
    lines(function (n) { return hoursText_(n, d); }),
    Object.keys(calc.scores).sort(function (a, b) { return calc.scores[b] - calc.scores[a]; })
      .map(function (n) { return EXHIBITIONS[n].short + ' ' + calc.scores[n].toFixed(1); }).join(', ')
  ];
}

// 같은 requestId가 이미 있으면 다시 쓰지 않음 ('다시 시도' 대비)
function api_saveRequest_(p, res, calc, d) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = sheet_();
    api_writeExtraHeaders_(sh);
    if (api_findRow_(sh, p.requestId)) return;
    var row = [p.requestId, new Date(), API_COMPANION[p.who], (p.time === '2시간' ? 120 : 60) + '분', p.tastes.join(', '),
      p.paid === '무료만' ? '무료만' : '괜찮음', fmtDate_(d)]
      .concat(api_resultCells_(res, calc, d), ['pages', '', '안 함']);
    while (row.length < API_EXTRA_START - 1) row.push('');
    row = row.concat([p.from, p.exclude.join(', '),
      res.items ? res.items.map(function (i) { return i.id; }).join(', ') : '', res.error || 'ok', '', '', '']);
    sh.appendRow(row);
  } finally { lock.releaseLock(); }
}

// 반응: 같은 requestId 줄의 반응 칸을 채움. 그 줄이 없으면 저장하지 않음
function api_saveReaction_(p) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = sheet_(), row = api_findRow_(sh, p.requestId);
    if (!row) return false;
    sh.getRange(row, api_col_('반응(페이지)'), 1, 3).setValues([[p.reaction, p.reactionReason || '', new Date()]]);
    return true;
  } finally { lock.releaseLock(); }
}

// ───────────── 9. 편집기에서 돌려 보는 함수 (배포 전 확인용) ─────────────
function apiTestRecommend() {
  var e = { postData: { contents: JSON.stringify({
    requestId: 'test' + Utilities.getUuid().replace(/-/g, '').slice(0, 12).toLowerCase(), type: 'recommend',
    date: Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'), who: '가족', time: '2시간', paid: '유료도 OK',
    tastes: ['체험'], from: '타지인', agree: true, exclude: [] }) } };
  Logger.log(doPost(e).getContent());
}
