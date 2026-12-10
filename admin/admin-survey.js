// 입력·설문 대시보드 (벤토 그리드). lib/admin-survey.mjs가 만든 값을 그린다
// 배치: [요약: 링 차트 + 미니 카드 3개 + 점수] [입력 분포: 가로 누적 막대] [최근 후기 피드]
//       [좋았던 점 컬럼] [아쉬웠던 점 컬럼] [인기 추천 코스 TOP 컬럼]
const quantity = new Intl.NumberFormat('ko-KR');
const num = (value) => (value == null ? '—' : quantity.format(value));
const percent = (part, base) => (base ? `${(part / base * 100).toFixed(1)}%` : '—');
const svgNs = 'http://www.w3.org/2000/svg';
// 누적 막대 조각 색 (파스텔 블루 · 민트 · 핑크 · 옐로우 · 퍼플, 나머지는 회색)
const segmentTones = ['sky', 'mint', 'coral', 'yellow', 'purple'];
const kindInfo = {
  good: { badge: '좋', label: '좋았던 점' },
  bad: { badge: '아', label: '아쉬웠던 점' },
  retry: { badge: '다', label: '다시 고른 이유' },
};

function h(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function svg(tag, attributes) {
  const node = document.createElementNS(svgNs, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  return node;
}

function shortDate(value) {
  if (!value) return '';
  const [, month, day] = value.split('-');
  return `${Number(month)}/${Number(day)}`;
}

function cardHead(title, note) {
  const head = h('div', 'card-head');
  head.append(h('h3', null, title));
  if (note) head.append(h('p', null, note));
  return head;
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

// ── 좌상단: 링 차트 (추천 이용 → 설문 응답 전환율, 응답 중 긍정은 민트) ──
function ringCard(kpis) {
  const { uses, surveys, scored, positive } = kpis;
  const card = h('section', 'card bento-ring');
  card.append(cardHead('설문 응답 전환율', '추천 이용 대비'));
  const body = h('div', 'ring-body');
  const size = 132;
  const radius = 52;
  const length = 2 * Math.PI * radius;
  const chart = svg('svg', { viewBox: `0 0 ${size} ${size}`, width: size, height: size, class: 'ring', role: 'img',
    'aria-label': `추천 이용 ${num(uses)}건 중 설문 응답 ${num(surveys)}건, ${percent(surveys, uses)}` });
  const ring = (className, from, share) => svg('circle', {
    class: className, cx: size / 2, cy: size / 2, r: radius, fill: 'none', 'stroke-width': 16,
    'stroke-dasharray': `${Math.max(0, share * length)} ${length}`, 'stroke-dashoffset': -from * length,
    transform: `rotate(-90 ${size / 2} ${size / 2})`,
  });
  const positiveShare = uses ? positive / uses : 0;
  const otherShare = uses ? (surveys - positive) / uses : 0;
  chart.append(
    ring('ring-track', 0, 1),
    ring('ring-other', positiveShare, otherShare),
    ring('ring-positive', 0, positiveShare),
  );
  const center = h('div', 'ring-center');
  center.append(h('strong', null, uses ? `${Math.round(surveys / uses * 100)}%` : '—'), h('span', null, '응답'));
  const wrap = h('div', 'ring-wrap');
  wrap.append(chart, center);
  const legend = h('ul', 'ring-legend');
  const item = (tone, label, value) => {
    const li = h('li');
    const dot = h('span', `dot ${tone}`);
    dot.setAttribute('aria-hidden', 'true');
    li.append(dot, h('span', null, label), h('b', null, value));
    return li;
  };
  legend.append(
    item('mint', '응답 · 4~5점', `${num(positive)}건`),
    item('sky', '응답 · 그 외 점수', `${num(Math.max(0, scored - positive) + (surveys - scored))}건`),
    item('track', '응답 안 함', `${num(Math.max(0, uses - surveys))}건`),
  );
  body.append(wrap, legend);
  card.append(body);
  return card;
}

// ── 좌상단: 미니 파스텔 카드 3개 ──
function miniCards(kpis) {
  const { uses, surveys, scored, positive, retries } = kpis;
  const row = h('div', 'mini-row');
  const mini = (tone, label, value, unit, sub) => {
    const card = h('section', `mini ${tone}`);
    card.append(h('h3', null, label));
    const big = h('p', 'mini-value');
    if (value == null) big.append(h('span', 'none', '자료 없음'));
    else big.append(document.createTextNode(value), h('small', null, unit));
    card.append(big, h('p', 'mini-sub', sub));
    return card;
  };
  row.append(
    mini('yellow', '총 추천 이용 수', num(uses), '건', retries ? `다시 고름 ${num(retries)}건` : '결과 화면까지 본 수'),
    mini('pink', '설문 완료 수', num(surveys), '건', `응답률 ${percent(surveys, uses)}`),
    mini('mint', '긍정 만족도', scored ? (positive / scored * 100).toFixed(1) : null, '%', scored ? `4~5점 ${num(positive)} / ${num(scored)}명` : '응답 없음'),
  );
  return row;
}

function scoreCard(expect) {
  const total = expect.reduce((sum, { count }) => sum + count, 0);
  const card = h('section', 'card bento-score');
  card.append(cardHead('기대에 잘 맞았나요', `1~5점 · ${num(total)}명`));
  const strip = h('div', 'score-strip');
  for (const { score, count } of expect) {
    const cell = h('div', score >= 4 ? 'good' : 'bad');
    cell.append(h('span', null, `${score}점`), h('b', null, num(count)), h('small', null, percent(count, total)));
    strip.append(cell);
  }
  card.append(strip);
  return card;
}

// ── 중앙 상단: 사용자 입력 분포 (가로 누적 막대) ──
function stackRow(group) {
  const row = h('li', 'stack-row');
  const head = h('div', 'stack-head');
  const selections = group.items.reduce((sum, { count }) => sum + count, 0);
  head.append(h('span', 'stack-label', group.label),
    h('span', 'stack-note', group.missing ? `'${group.header}' 열 확인 못 함`
      : group.multi ? `${num(group.base)}명 · 선택 ${num(selections)}개 기준` : `${num(group.base)}명`));
  row.append(head);
  if (group.missing || !selections) {
    row.append(h('p', 'survey-empty', group.missing ? '시트에서 이 열을 찾지 못했습니다' : '아직 기록이 없습니다'));
    return row;
  }
  // 상위 5개 + 그 외
  const shown = group.items.slice(0, segmentTones.length);
  const rest = group.items.slice(segmentTones.length).reduce((sum, { count }) => sum + count, 0);
  const parts = shown.map((item, index) => ({ ...item, tone: segmentTones[index] }));
  if (rest) parts.push({ label: '그 외', count: rest, tone: 'rest' });
  const bar = h('div', 'stack-bar');
  bar.setAttribute('role', 'img');
  bar.setAttribute('aria-label', parts.map(({ label, count }) => `${label} ${percent(count, selections)}`).join(', '));
  const legend = h('ul', 'stack-legend');
  for (const part of parts) {
    const share = part.count / selections;
    const segment = h('span', `seg ${part.tone}`, share >= 0.12 ? `${Math.round(share * 100)}%` : '');
    segment.style.width = `${share * 100}%`;
    bar.append(segment);
    const item = h('li');
    const dot = h('span', `dot ${part.tone}`);
    dot.setAttribute('aria-hidden', 'true');
    item.append(dot, h('span', null, part.label), h('b', null, `${num(part.count)} · ${percent(part.count, selections)}`));
    legend.append(item);
  }
  row.append(bar, legend);
  return row;
}

function inputsCard(inputs) {
  const card = h('section', 'card bento-inputs');
  card.append(cardHead('사용자 입력 분포', '추천받을 때 고른 값'));
  const list = h('ol', 'stack-list');
  list.append(...inputs.filter(({ id }) => id !== 'route').map(stackRow));
  card.append(list);
  return card;
}

// ── 우측 상단: 최근 후기 피드 ──
function feedCard(data) {
  const card = h('section', 'card bento-feed');
  card.append(cardHead('최근 후기', data.feedbackTotal > data.feedback.length
    ? `최신 ${num(data.feedback.length)} / ${num(data.feedbackTotal)}건` : `${num(data.feedbackTotal)}건 · 최신순`));
  if (!data.feedback.length) {
    card.append(h('p', 'survey-empty', "아직 적힌 의견이 없습니다. 설문의 '기타 (직접 입력)'에 적은 글이 여기에 모입니다."));
    return card;
  }
  const list = h('ul', 'feed-list');
  for (const item of data.feedback) {
    const info = kindInfo[item.kind];
    const entry = h('li', `feed-item ${item.kind}`);
    const badge = h('span', `feed-badge ${item.kind}`, info.badge);
    badge.setAttribute('aria-hidden', 'true');
    const body = h('div', 'feed-body');
    const meta = h('p', 'feed-meta');
    meta.append(h('b', null, info.label), document.createTextNode(` · ${shortDate(item.day)}${item.score ? ` · ${item.score}점` : ''}`));
    body.append(meta, h('p', 'feed-text', item.text));
    if (item.route.length) {
      const tags = h('ul', 'feed-tags');
      tags.setAttribute('aria-label', '추천 코스');
      tags.append(...item.route.map((name) => h('li', null, name)));
      body.append(tags);
    }
    entry.append(badge, body);
    list.append(entry);
  }
  card.append(list);
  return card;
}

// ── 하단: 컬럼 보드 ──
function column(tone, title, note, cards, emptyText) {
  const section = h('section', `board-col ${tone}`);
  const head = h('div', 'board-head');
  const pill = h('span', 'board-pill');
  const dot = h('span', `dot ${tone === 'top' ? 'purple' : tone === 'bad' ? 'coral' : 'mint'}`);
  dot.setAttribute('aria-hidden', 'true');
  pill.append(dot, document.createTextNode(title));
  head.append(pill, h('span', 'board-count', note));
  section.append(head);
  const list = h('ol', 'board-cards');
  if (cards.length) list.append(...cards);
  else list.append(h('li', 'board-empty', emptyText));
  section.append(list);
  return section;
}

function voteCard({ label, count, share }, top, tag) {
  const card = h('li', 'board-card');
  const head = h('div', 'board-card-head');
  head.append(h('span', `board-tag ${tag}`, `${Math.round(share * 100)}%`), h('b', null, `${num(count)}표`));
  const track = h('div', 'board-track');
  const fill = h('span', tag);
  fill.style.width = `${top ? count / top * 100 : 0}%`;
  track.append(fill);
  card.append(head, h('p', 'board-label', label), track);
  return card;
}

function opinionCard(item) {
  const card = h('li', 'board-card opinion');
  card.append(h('span', 'board-tag quote', `의견 · ${shortDate(item.day)}`), h('p', 'board-label', item.text));
  return card;
}

function rankCard({ label, count, share }, rank) {
  const card = h('li', 'board-card rank');
  const head = h('div', 'board-card-head');
  head.append(h('span', 'board-rank', `${rank}위`), h('b', null, `${num(count)}회 · ${Math.round(share * 100)}%`));
  const tags = h('ul', 'feed-tags');
  tags.append(...label.split(' → ').map((name) => h('li', null, name)));
  card.append(head, tags);
  return card;
}

function board(data) {
  const grid = h('div', 'bento-board');
  const topOf = (items) => Math.max(0, ...items.map(({ count }) => count));
  const opinions = (kinds) => data.feedback.filter(({ kind }) => kinds.includes(kind)).slice(0, 3).map(opinionCard);
  const route = data.inputs.find(({ id }) => id === 'route');
  const goodTop = topOf(data.good.items);
  const badTop = topOf(data.bad.items);
  grid.append(
    column('good', '좋았던 점', `4~5점 ${num(data.good.base)}명`,
      [...data.good.items.map((item) => voteCard(item, goodTop, 'mint')), ...opinions(['good'])], '아직 응답이 없습니다'),
    column('bad', '아쉬웠던 점', `1~3점 ${num(data.bad.base)}명${data.retry.base ? ` · 다시 고름 ${num(data.retry.base)}명` : ''}`,
      [...data.bad.items.map((item) => voteCard(item, badTop, 'coral')),
        ...data.retry.items.map((item) => voteCard({ ...item, label: `다시 고른 이유 · ${item.label}` }, topOf(data.retry.items), 'yellow')),
        ...opinions(['bad', 'retry'])], '아직 응답이 없습니다'),
    column('top', '인기 추천 코스 TOP', route?.missing ? '열 확인 못 함' : `${num(route?.base ?? 0)}건 중`,
      (route?.items || []).map((item, index) => rankCard(item, index + 1)), '아직 추천 기록이 없습니다'),
  );
  return grid;
}

export function renderSurvey(data, container) {
  const blocks = [];
  if (data.missing.length) {
    blocks.push(h('p', 'survey-warning', `시트에서 ${data.missing.join(', ')}을 찾지 못해 그 부분은 비워 두었습니다.`));
  }
  // 어느 채널에서 온 이용인지 (이 대시보드는 블로그·인스타·현장조사 유입만 센다)
  const channelBar = h('div', 'channel-chips');
  channelBar.append(h('span', 'channel-chips-label', '유입 채널'));
  for (const { id, label, count } of data.channels) {
    const chip = h('span', `channel-chip ${id}`);
    chip.append(document.createTextNode(label), h('b', null, `${num(count)}건`));
    channelBar.append(chip);
  }
  channelBar.append(h('span', 'channel-chips-note', data.excluded
    ? `그 외 유입(직접 접속 등) ${num(data.excluded)}건은 뺐습니다` : '세 채널 유입만 셉니다'));
  blocks.push(channelBar);
  const top = h('div', 'bento');
  const summary = h('div', 'bento-summary');
  summary.append(ringCard(data.kpis), miniCards(data.kpis), scoreCard(data.expect));
  top.append(summary, inputsCard(data.inputs), feedCard(data));
  const note = h('p', 'card-note',
    "근거: 구글 시트 '추천+설문' 탭. 유입 경로가 블로그·인스타·현장조사인 줄만 세고, 결과 본 시각 기준으로 기간을 자르며, 팀원 기록(team으로 시작하는 익명 ID)은 뺍니다. " +
    "후기와 의견은 설문의 '기타 (직접 입력)'에 적은 글입니다. 식사·카페는 서비스가 받는 입력이 아니라 집계하지 않습니다.");
  container.replaceChildren(...blocks, top, board(data), note);
}
