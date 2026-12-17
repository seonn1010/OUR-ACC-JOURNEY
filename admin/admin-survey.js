// 입력·설문 대시보드 (벤토 그리드). lib/admin-survey.mjs가 만든 값을 그린다
// 배치: 윗줄 [추천 받은 수 · 채널별] [사용자 입력 분포] [인기 추천 코스 TOP]
//       아랫줄 [후기 설문 요약] [좋았던 점] [아쉬웠던 점] (응답이 아직 적어 간단히만)
const quantity = new Intl.NumberFormat('ko-KR');
const num = (value) => (value == null ? '—' : quantity.format(value));
const percent = (part, base) => (base ? `${(part / base * 100).toFixed(1)}%` : '—');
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

// ── 윗줄 왼쪽: 추천 받은 수 + 채널별 + 1등 전시 ──
function recommendCard(data) {
  const { uses, retries } = data.kpis;
  const card = h('section', 'card bento-recommend');
  card.append(cardHead('추천 받은 수', '결과 화면까지 본 수'));
  const big = h('p', 'recommend-value');
  big.append(document.createTextNode(num(uses)), h('small', null, '건'));
  card.append(big);
  const list = h('ul', 'recommend-channels');
  const top = Math.max(0, ...data.channels.map(({ count }) => count));
  for (const { id, label, count } of data.channels) {
    const item = h('li', `recommend-channel ${id}`);
    const track = h('div', 'recommend-track');
    const fill = h('span');
    fill.style.width = `${top ? count / top * 100 : 0}%`;
    track.append(fill);
    item.append(h('span', 'recommend-label', label), track, h('b', null, `${num(count)}건 · ${percent(count, uses)}`));
    list.append(item);
  }
  card.append(list);
  const facts = h('div', 'recommend-facts');
  const fact = (label, value) => {
    const box = h('div', 'recommend-fact');
    box.append(h('span', null, label), h('b', null, value));
    return box;
  };
  const first = data.inputs.find(({ id }) => id === 'top');
  const leader = first && !first.missing ? first.items[0] : null;
  facts.append(
    fact('1등으로 가장 많이 추천된 전시', leader ? `${leader.label} · ${num(leader.count)}회` : '기록 없음'),
    fact('다시 고름', `${num(retries)}건`),
  );
  card.append(facts);
  card.append(h('p', 'recommend-note', data.excluded
    ? `그 외 유입(직접 접속 등) ${num(data.excluded)}건은 뺐습니다` : '블로그·인스타·현장조사·친구 유입만 셉니다'));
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

// ── 윗줄 오른쪽: 인기 추천 코스 TOP ──
function rankCard({ label, count, share }, rank) {
  const card = h('li', 'rank-card');
  const head = h('div', 'rank-head');
  head.append(h('span', 'board-rank', `${rank}위`), h('b', null, `${num(count)}회 · ${Math.round(share * 100)}%`));
  const tags = h('ul', 'feed-tags');
  tags.append(...label.split(' → ').map((name) => h('li', null, name)));
  card.append(head, tags);
  return card;
}

function coursesCard(data) {
  const route = data.inputs.find(({ id }) => id === 'route');
  const card = h('section', 'card bento-courses');
  card.append(cardHead('인기 추천 코스 TOP', route?.missing ? '열 확인 못 함' : `${num(route?.base ?? 0)}건 중`));
  const items = route?.items || [];
  if (!items.length) {
    card.append(h('p', 'survey-empty', '아직 추천 기록이 없습니다'));
    return card;
  }
  const list = h('ol', 'rank-list');
  list.append(...items.map((item, index) => rankCard(item, index + 1)));
  card.append(list);
  return card;
}

// ── 아랫줄: 3칸 보드 [후기 설문 요약] [좋았던 점] [아쉬웠던 점] (응답이 아직 적어 칸마다 상위 3개만) ──
function column(tone, title, note, cards, emptyText) {
  const section = h('section', `board-col ${tone}`);
  const head = h('div', 'board-head');
  const pill = h('span', 'board-pill');
  const dot = h('span', `dot ${tone === 'bad' ? 'coral' : tone === 'good' ? 'mint' : 'sky'}`);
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

function statCard(label, value, sub) {
  const card = h('li', 'board-card stat');
  const head = h('div', 'board-card-head');
  head.append(h('span', 'board-stat-label', label), h('b', 'board-stat-value', value));
  card.append(head);
  if (sub) card.append(h('p', 'board-sub', sub));
  return card;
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

function board(data) {
  const { uses, surveys, scored, positive } = data.kpis;
  const grid = h('div', 'bento-board');
  const limit = 3;
  const topOf = (items) => Math.max(0, ...items.map(({ count }) => count));
  const votes = (group, tag) => group.items.slice(0, limit).map((item) => voteCard(item, topOf(group.items), tag));
  const opinions = (kinds) => data.feedback.filter(({ kind }) => kinds.includes(kind)).slice(0, 2).map(opinionCard);
  const scoreTotal = data.expect.reduce((sum, { count }) => sum + count, 0);
  const scoreSum = data.expect.reduce((sum, { score, count }) => sum + score * count, 0);
  grid.append(
    column('survey', '후기 설문', `응답 ${num(surveys)}건`, [
      statCard('응답률', percent(surveys, uses), `추천 이용 ${num(uses)}건 중 ${num(surveys)}건`),
      statCard('긍정 만족도', scored ? `${(positive / scored * 100).toFixed(1)}%` : '—', scored ? `4~5점 ${num(positive)} / ${num(scored)}명` : '응답 없음'),
      statCard('기대 점수 평균', scoreTotal ? `${(scoreSum / scoreTotal).toFixed(1)}점` : '—', `1~5점 · ${num(scoreTotal)}명`),
    ], '아직 응답이 없습니다'),
    column('good', '좋았던 점', `4~5점 ${num(data.good.base)}명`,
      [...votes(data.good, 'mint'), ...opinions(['good'])], '아직 응답이 없습니다'),
    column('bad', '아쉬웠던 점', `1~3점 ${num(data.bad.base)}명${data.retry.base ? ` · 다시 고름 ${num(data.retry.base)}명` : ''}`,
      [...votes(data.bad, 'coral'),
        ...data.retry.items.slice(0, limit).map((item) => voteCard({ ...item, label: `다시 고른 이유 · ${item.label}` }, topOf(data.retry.items), 'yellow')),
        ...opinions(['bad', 'retry'])], '아직 응답이 없습니다'),
  );
  return grid;
}

export function renderSurvey(data, container) {
  const blocks = [];
  if (data.missing.length) {
    blocks.push(h('p', 'survey-warning', `시트에서 ${data.missing.join(', ')}을 찾지 못해 그 부분은 비워 두었습니다.`));
  }
  const top = h('div', 'bento');
  top.append(recommendCard(data), inputsCard(data.inputs), coursesCard(data));
  const note = h('p', 'card-note',
    "근거: 구글 시트 '추천+설문' 탭. 유입 경로가 블로그·인스타·현장조사·친구인 줄만 세고, 결과 본 시각 기준으로 기간을 자르며, 팀원 기록(team으로 시작하는 익명 ID)은 뺍니다. " +
    "후기와 의견은 설문의 '기타 (직접 입력)'에 적은 글입니다. 식사·카페는 서비스가 받는 입력이 아니라 집계하지 않습니다.");
  container.replaceChildren(...blocks, top, board(data), note);
}
