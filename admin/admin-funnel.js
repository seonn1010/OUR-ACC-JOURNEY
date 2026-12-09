// 인스타 퍼널 화면. CSP가 style 속성을 막으므로 막대 길이는 element.style로 정한다.
const quantity = new Intl.NumberFormat('ko-KR');
const stamp = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'short' });
const NOT_YET = '기록 전';

function h(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

const num = (value) => (value == null ? '—' : quantity.format(value));
const pct = (part, base) => (part == null || !base ? '—' : `${(part / base * 100).toFixed(1)}%`);

function bar(ratio, className = 'funnel-bar') {
  const track = h('div', className);
  const fill = h('span');
  fill.style.width = `${Math.max(0, Math.min(1, ratio || 0)) * 100}%`;
  track.append(fill);
  return track;
}

function notices(data) {
  const list = [];
  const { coverage, insights } = data;
  if (!coverage.eventsFrom) list.push('‘이벤트’ 탭 기록이 아직 없어 시작하기·질문·추천 받기·설문 열기 단계와 질문별·결과 화면 행동은 기록 전입니다.');
  else if (data.range.from && coverage.eventsFrom > data.range.from) list.push(`이벤트 기록은 ${coverage.eventsFrom}부터 있습니다. 그 전 방문자는 다음 단계 기록으로만 셉니다.`);
  if (!coverage.utmColumns || !coverage.utmFrom) list.push('UTM 기록(‘이벤트’ 탭 또는 ‘방문’ 탭의 utm 열)이 아직 없어 게시물·방식별 표는 ‘(UTM 기록 없음)’으로 묶입니다. 지금은 ?src=insta로 들어온 방문만 인스타로 셉니다.');
  if (!insights.tab) list.push('‘인스타 인사이트’ 탭이 없어 도달·프로필 방문·링크 탭이 비어 있습니다. 열: 날짜 · 게시물 · 방식 · 도달 · 프로필 방문 · 링크 탭');
  if (!coverage.surveyColumn) list.push('‘추천+설문’ 탭에서 ‘기대’가 들어간 열을 찾지 못해 설문 제출 단계가 기록 전입니다.');
  if (!coverage.friendColumn) list.push('‘추천+설문’ 탭에서 ‘친구’가 들어간 열을 찾지 못해 추천 의향 단계가 기록 전입니다.');
  return list;
}

function insightBoxes({ insights }) {
  const wrap = h('div', 'insight-boxes');
  for (const [key, label] of [['reach', '도달'], ['profile', '프로필 방문'], ['link', '링크 탭']]) {
    const box = h('div', 'insight-box');
    box.append(h('span', null, label), h('strong', null, num(insights[key])));
    wrap.append(box);
  }
  return wrap;
}

function stepList(steps) {
  const first = steps[0].count || 0;
  const list = h('ol', 'funnel-steps');
  let previous = null;
  steps.forEach((step, index) => {
    const item = h('li');
    if (step.count == null) item.className = 'pending';
    const label = h('div', 'funnel-label');
    label.append(h('b', null, `${index + 1}. ${step.label}`), h('span', null, step.note));
    const value = h('div', 'funnel-number');
    if (step.count == null) value.textContent = NOT_YET;
    else value.append(document.createTextNode(num(step.count)), h('small', null, '명'));
    const rate = h('div', 'funnel-rate');
    if (step.count == null) rate.textContent = '기록이 생기면 채워집니다';
    else if (!index) rate.textContent = '기준';
    else {
      rate.append('직전 단계(', previous.label, ')의 ', h('b', null, pct(step.count, previous.count)), ` · 방문의 ${pct(step.count, first)}`);
    }
    item.append(label, value, bar(step.count == null ? 0 : first ? step.count / first : 0), rate);
    list.append(item);
    if (step.count != null) previous = step;
  });
  return list;
}

function biggestDrop(steps) {
  let worst = null;
  let previous = null;
  for (const step of steps) {
    if (step.count == null) continue;
    if (previous?.count) {
      const loss = 1 - step.count / previous.count;
      if (!worst || loss > worst.loss) worst = { loss, from: previous.label, to: step.label, people: previous.count - step.count };
    }
    previous = step;
  }
  if (!worst || worst.people <= 0) return null;
  const note = h('p', 'funnel-drop');
  note.append('가장 많이 빠지는 곳: ', h('b', null, `${worst.from} → ${worst.to}`), ` · ${num(worst.people)}명 (${(worst.loss * 100).toFixed(1)}%) 이탈`);
  return note;
}

function rateCard(title, baseLabel, block) {
  const card = h('section', 'funnel-card');
  card.append(h('h3', null, title));
  if (!block) {
    card.append(h('p', 'funnel-empty', `${NOT_YET} · ‘이벤트’ 탭이 생기면 채워집니다`));
    return card;
  }
  card.append(h('p', 'funnel-sub', `${baseLabel} ${num(block.base)}명 기준`));
  for (const item of block.items) {
    const row = h('div', 'rate-row');
    row.append(h('span', null, item.label), h('b', null, pct(item.count, block.base)), h('small', null, `${num(item.count)}명`),
      bar(block.base ? item.count / block.base : 0, 'rate-bar'));
    card.append(row);
  }
  return card;
}

function groupTable(title, caption, groups) {
  const section = h('section', 'funnel-group');
  const head = h('div', 'funnel-group-head');
  head.append(h('h3', null, title), h('p', null, caption));
  const scroll = h('div', 'table-scroll');
  scroll.tabIndex = 0;
  scroll.setAttribute('role', 'region');
  scroll.setAttribute('aria-label', title);
  const table = h('table', 'funnel-table');
  const thead = h('thead');
  const header = h('tr');
  for (const label of ['값', '도달', '프로필 방문', '링크 탭', '방문', '추천 결과', '설문 제출', '방문 → 결과', '방문 → 설문']) {
    const th = h('th', label === '값' ? null : 'num', label);
    th.scope = 'col';
    header.append(th);
  }
  thead.append(header);
  const body = h('tbody');
  if (!groups.length) {
    const tr = h('tr');
    const td = h('td', 'funnel-empty', '이 기간에 인스타 방문이 없습니다');
    td.colSpan = 9;
    tr.append(td);
    body.append(tr);
  }
  for (const group of groups) {
    const [visit, , , , result, , survey] = group.steps;
    const tr = h('tr');
    if (visit < 10) tr.className = 'thin';
    const name = h('td');
    name.append(group.key.startsWith('(') ? group.key : h('code', null, group.key));
    tr.append(name);
    for (const value of [group.reach, group.profile, group.link, visit, result, survey]) tr.append(h('td', 'num', num(value)));
    tr.append(h('td', 'num', pct(result, visit)), h('td', 'num', pct(survey, visit)));
    body.append(tr);
  }
  table.append(thead, body);
  scroll.append(table);
  section.append(head, scroll);
  return section;
}

export function clearFunnel(container) {
  container.replaceChildren();
}

export function renderFunnel(data, container, rangeText) {
  rangeText.textContent = `${data.range.from ? `${data.range.from} ~ ${data.range.to}` : `전체 ~ ${data.range.to}`} · ${stamp.format(new Date(data.updatedAt))} 기준`;
  const parts = [];
  const list = notices(data);
  if (list.length) {
    const box = h('ul', 'funnel-notices');
    for (const line of list) box.append(h('li', null, line));
    parts.push(box);
  }

  const outside = h('section', 'funnel-block');
  const outsideHead = h('div', 'funnel-block-head');
  outsideHead.append(h('h3', null, '인스타 안 (인사이트에서 옮겨 적은 횟수)'), h('p', null, '횟수라서 아래 사람 수와 바로 나누어 비교하지 않습니다'));
  outside.append(outsideHead, insightBoxes(data));
  parts.push(outside);

  const inside = h('section', 'funnel-block');
  const insideHead = h('div', 'funnel-block-head');
  insideHead.append(h('h3', null, '우리 페이지 안 (익명 ID 기준 사람 수)'), h('p', null, '그 단계까지 간 사람. 뒤 단계에 기록이 있으면 앞 단계도 지난 것으로 셉니다'));
  inside.append(insideHead);
  const drop = biggestDrop(data.steps);
  if (drop) inside.append(drop);
  inside.append(stepList(data.steps));
  parts.push(inside);

  const cards = h('div', 'funnel-cards');
  cards.append(
    rateCard('질문별 응답률', '시작하기 누른', data.questions),
    rateCard('결과 화면에서 한 행동', '추천 결과 본', data.resultActions),
  );
  if (data.errors?.length) {
    const errors = h('section', 'funnel-card');
    errors.append(h('h3', null, '오류 화면을 본 사람'));
    for (const { value, count } of data.errors) {
      const row = h('div', 'rate-row');
      row.append(h('code', null, value), h('b', null, `${num(count)}명`));
      errors.append(row);
    }
    cards.append(errors);
  }
  parts.push(cards);

  parts.push(
    groupTable('게시물별 (utm_campaign)', '방문자 많은 순 · 방문 10명 미만은 회색(표본 적음)', data.campaigns),
    groupTable('방식별 (utm_medium)', 'social = 게시물→프로필 링크 · story = 스토리 링크 · dm = DM 답장', data.mediums),
  );
  container.replaceChildren(...parts);
}
