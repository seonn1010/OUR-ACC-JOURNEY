// 입력·설문 대시보드 화면 (lib/admin-survey.mjs가 만든 값을 그린다)
const quantity = new Intl.NumberFormat('ko-KR');
const num = (value) => (value == null ? '—' : quantity.format(value));
const percent = (part, base) => (base ? `${(part / base * 100).toFixed(1)}%` : '—');
const kindLabel = { good: '좋았던 점 · 기타', bad: '아쉬웠던 점 · 기타', retry: '다시 고른 이유 · 기타' };

function h(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function shortDate(value) {
  if (!value) return '';
  const [, month, day] = value.split('-');
  return `${Number(month)}/${Number(day)}`;
}

export function surveyRangeText({ range, updatedAt }) {
  const at = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'short' })
    .format(new Date(updatedAt));
  const span = range.from ? `${shortDate(range.from)}–${shortDate(range.to)}` : '기록 없음';
  return `${range.days ? `최근 ${range.days}일` : '전체 기간'} · ${span} · ${at} 집계`;
}

export function clearSurvey(container) {
  container.replaceChildren();
}

function kpiCard(label, value, unit, sub) {
  const card = h('section', 'card kpi');
  card.append(h('h3', null, label));
  const big = h('p', 'kpi-value');
  if (value == null) {
    big.classList.add('none');
    big.textContent = '자료 없음';
  } else big.append(document.createTextNode(value), h('small', null, unit));
  card.append(big);
  for (const line of [].concat(sub)) if (line) card.append(h('p', 'kpi-sub', line));
  return card;
}

function kpis(data) {
  const { uses, surveys, scored, positive, retries } = data.kpis;
  const grid = h('div', 'kpi-grid');
  grid.append(
    kpiCard('총 코스 추천 이용 수', num(uses), '건', ['결과 화면까지 본 수 (팀원 기록 제외)', retries ? `그중 '다시 고를래요' ${num(retries)}건` : null]),
    kpiCard('설문 응답 완료 수', num(surveys), '건', `추천 이용 대비 응답률 ${percent(surveys, uses)}`),
    kpiCard('긍정 만족도 비율', scored ? (positive / scored * 100).toFixed(1) : null, '%',
      scored ? `'기대 부합' 4~5점 ${num(positive)}명 / 응답 ${num(scored)}명` : '설문 응답이 아직 없습니다'),
  );
  return grid;
}

// 가로 막대 목록: 라벨 · 막대 · 건수(비율)
function barList(items, base, tone, emptyText) {
  if (!items.length) return h('p', 'survey-empty', emptyText);
  const list = h('ol', `survey-bars ${tone}`);
  const top = Math.max(...items.map(({ count }) => count));
  for (const { label, count } of items) {
    const item = h('li');
    const head = h('div', 'survey-bar-head');
    head.append(h('span', null, label), h('b', null, `${num(count)}건 · ${percent(count, base)}`));
    const track = h('div', 'survey-track');
    const fill = h('span');
    fill.style.width = `${top ? count / top * 100 : 0}%`;
    track.append(fill);
    item.append(head, track);
    list.append(item);
  }
  return list;
}

function inputCard(group) {
  const card = h('section', 'card survey-card');
  const head = h('div', 'card-head');
  head.append(h('h3', null, group.label),
    h('p', null, group.missing ? `'${group.header}' 열 확인 못 함` : group.multi ? `${num(group.base)}명 기준 · 여러 개 선택이라 합이 100%를 넘음` : `${num(group.base)}명 기준`));
  card.append(head);
  if (!group.missing) card.append(barList(group.items, group.base, 'blue', '아직 기록이 없습니다'));
  return card;
}

function scoreStrip(expect) {
  const total = expect.reduce((sum, { count }) => sum + count, 0);
  const strip = h('div', 'score-strip');
  for (const { score, count } of expect) {
    const cell = h('div', score >= 4 ? 'good' : 'bad');
    cell.append(h('span', null, `${score}점`), h('b', null, num(count)), h('small', null, percent(count, total)));
    strip.append(cell);
  }
  return strip;
}

function reasonCard(title, note, block, tone) {
  const card = h('section', 'card survey-card');
  const head = h('div', 'card-head');
  head.append(h('h3', null, title), h('p', null, `${note} ${num(block.base)}명 기준 · 여러 개 선택`));
  card.append(head, barList(block.items, block.base, tone, '아직 응답이 없습니다'));
  return card;
}

function feedCard(data) {
  const card = h('section', 'card survey-feed');
  const head = h('div', 'card-head');
  head.append(h('h3', null, '자유 의견'),
    h('p', null, data.feedbackTotal > data.feedback.length ? `최신 ${num(data.feedback.length)}건 / 전체 ${num(data.feedbackTotal)}건` : `${num(data.feedbackTotal)}건 · 최신순`));
  card.append(head);
  if (!data.feedback.length) {
    card.append(h('p', 'survey-empty', "아직 적힌 의견이 없습니다. 설문의 '기타 (직접 입력)'에 적은 글이 여기에 모입니다."));
    return card;
  }
  const list = h('ul', 'feed-list');
  for (const item of data.feedback) {
    const entry = h('li', `feed-item ${item.kind}`);
    const meta = h('div', 'feed-meta');
    meta.append(h('span', `pill ${item.kind}`, kindLabel[item.kind]), h('time', null, shortDate(item.day)));
    if (item.score) meta.append(h('span', 'feed-score', `기대 부합 ${item.score}점`));
    entry.append(meta, h('p', 'feed-text', item.text));
    if (item.route.length) entry.append(h('p', 'feed-route', `추천 코스: ${item.route.join(' → ')}`));
    list.append(entry);
  }
  card.append(list);
  return card;
}

export function renderSurvey(data, container) {
  const blocks = [];
  if (data.missing.length) {
    blocks.push(h('p', 'survey-warning', `시트에서 ${data.missing.join(', ')}을 찾지 못해 그 부분은 비워 두었습니다.`));
  }
  blocks.push(kpis(data));

  const inputs = h('section', 'survey-area');
  inputs.append(h('h3', 'area-title', 'A. 사용자 입력 — 어떤 걸 골랐나'));
  const inputGrid = h('div', 'survey-grid');
  inputGrid.append(...data.inputs.map(inputCard));
  inputs.append(inputGrid);

  const reviews = h('section', 'survey-area');
  reviews.append(h('h3', 'area-title', 'B. 설문 후기 — 어떻게 평가했나'));
  const scoreCard = h('section', 'card survey-card');
  const scoreHead = h('div', 'card-head');
  scoreHead.append(h('h3', null, '기대에 잘 맞았나요 (1~5점)'), h('p', null, '4~5점은 좋았던 점, 1~3점은 아쉬웠던 점을 고름'));
  scoreCard.append(scoreHead, scoreStrip(data.expect));
  const reasonGrid = h('div', 'survey-grid two');
  reasonGrid.append(
    reasonCard('좋았던 점', '4~5점', data.good, 'good'),
    reasonCard('아쉬웠던 점', '1~3점', data.bad, 'bad'),
  );
  reviews.append(scoreCard, reasonGrid);
  if (data.retry.base) reviews.append(reasonCard("'다시 고를래요'를 누른 이유", '다시 고른', data.retry, 'bad'));
  reviews.append(feedCard(data));

  const note = h('p', 'card-note',
    "근거: 구글 시트 '추천+설문' 탭. 결과 본 시각 기준으로 기간을 자르고, 팀원 기록(team으로 시작하는 익명 ID)은 뺍니다. " +
    "팀 설문에는 따로 쓰는 주관식 칸이 없어서, 자유 의견은 '기타 (직접 입력)'에 적은 글입니다.");
  container.replaceChildren(...blocks, inputs, reviews, note);
}
