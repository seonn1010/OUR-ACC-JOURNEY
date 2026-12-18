// 전체 요약 · 채널 상세 화면. 데이터는 /api/admin?action=stats 응답(최근 30일, 채널별 노출·방문·행동) 그대로.
// CSP가 style 속성을 막으므로 막대 길이는 element.style로 정한다.
export const channelTabs = [
  { id: 'blog', label: '블로그' },
  { id: 'insta', label: '인스타' },
  { id: 'field', label: '현장조사' },
  { id: 'friends', label: '친구' },
];
const metrics = [
  { key: 'impressions', label: '노출' },
  { key: 'visits', label: '방문' },
  { key: 'actions', label: '행동' },
];
const sourceColor = { blue: '#3b82f6', red: '#f43f5e' };
const quantity = new Intl.NumberFormat('ko-KR');
const shortNumber = new Intl.NumberFormat('ko-KR', { notation: 'compact', maximumFractionDigits: 1 });
const stamp = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'short' });
const chartModels = new WeakMap();
const observer = new ResizeObserver((entries) => {
  for (const { target } of entries) draw(target, chartModels.get(target));
});

function h(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

const num = (value) => (value == null ? '—' : quantity.format(value));
const pct = (part, base) => (part == null || !base ? '—' : `${(part / base * 100).toFixed(1)}%`);
const total = (values) => {
  const data = values.filter((value) => value !== null);
  return data.length ? data.reduce((sum, value) => sum + value, 0) : null;
};

function shortDate(value) {
  const [, month, day] = value.split('-');
  return `${Number(month)}/${Number(day)}`;
}

function bar(ratio, className = 'progress') {
  const track = h('div', className);
  const fill = h('span');
  fill.style.width = `${Math.max(0, Math.min(1, ratio || 0)) * 100}%`;
  track.append(fill);
  return track;
}

// 최근 7일 합계와 그 전 7일 합계 비교 (오늘은 집계 중이라 최근 7일에 포함)
function weekChange(values) {
  const recent = total(values.slice(-7));
  const before = total(values.slice(-14, -7));
  if (recent == null || before == null || !before) return null;
  return (recent - before) / before;
}

function scale(max) {
  if (max <= 4) return { limit: Math.max(1, max), step: 1 };
  const magnitude = 10 ** Math.floor(Math.log10(max / 4));
  const increment = [1, 2, 5, 10].find((factor) => factor * magnitude >= max / 4);
  const step = increment * magnitude;
  return { limit: Math.ceil(max / step) * step, step };
}

function draw(canvas, model) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height || !model) return;
  const pixelRatio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  const context = canvas.getContext('2d');
  context.scale(pixelRatio, pixelRatio);
  const { days, values, limit, step } = model;
  const font = '12px Pretendard, "Malgun Gothic", sans-serif';
  context.font = font;
  const left = Math.max(26, Math.ceil(context.measureText(shortNumber.format(limit)).width) + 12);
  const top = 22;
  const bottom = height - 30;
  const slot = (width - left - 4) / days.length;
  Object.assign(model, { left, slot });
  const barWidth = Math.min(36, Math.max(6, slot * 0.58));
  const y = (value) => bottom - value / limit * (bottom - top);

  context.textBaseline = 'middle';
  context.textAlign = 'right';
  for (let value = 0; value <= limit; value += step) {
    const line = Math.round(y(value)) + 0.5;
    context.strokeStyle = value === 0 ? '#c9d3e3' : '#edf1f7';
    context.beginPath();
    context.moveTo(left, line);
    context.lineTo(width - 4, line);
    context.stroke();
    context.fillStyle = '#5b6780';
    context.fillText(shortNumber.format(value), left - 8, line);
  }

  context.textAlign = 'center';
  values.forEach((value, index) => {
    const x = left + (index + 0.5) * slot;
    if (value > 0) {
      const barTop = Math.min(y(value), bottom - 2);
      if (model.stack) {
        // 출처별로 아래에서부터 쌓는다 (맨 위 칸만 둥글게)
        const parts = model.stack.filter((part) => part.values[index] > 0);
        let base = 0;
        parts.forEach((part, at) => {
          const top = y(base + part.values[index]);
          context.fillStyle = part.color;
          context.beginPath();
          context.roundRect(x - barWidth / 2, top, barWidth, y(base) - top, at === parts.length - 1 ? [4, 4, 0, 0] : 0);
          context.fill();
          base += part.values[index];
        });
      } else {
        context.fillStyle = model.filled?.[index] ? '#bfdbfe' : '#3b82f6';
        context.beginPath();
        context.roundRect(x - barWidth / 2, barTop, barWidth, bottom - barTop, [4, 4, 0, 0]);
        context.fill();
      }
      const label = shortNumber.format(value);
      if (context.measureText(label).width + 4 < slot) {
        context.fillStyle = '#17203a';
        context.fillText(label, x, barTop - 10);
      }
    } else {
      context.fillStyle = value === null ? '#c4cddd' : '#3b82f6';
      context.fillRect(x - (value === null ? 3 : 1.5), bottom - 3, value === null ? 6 : 3, 2);
    }
    const last = index === days.length - 1;
    const interval = slot < 28 ? 3 : slot < 38 ? 2 : 1;
    if (last || (index % interval === 0 && (interval === 1 || days.length - 1 - index >= interval))) {
      context.font = last ? '650 12px Pretendard, "Malgun Gothic", sans-serif' : font;
      context.fillStyle = last ? '#3b82f6' : '#5b6275';
      context.fillText(shortDate(days[index]), x, bottom + 15);
      context.font = font;
    }
  });
}

export function clearCharts(container) {
  for (const chart of container.querySelectorAll('canvas')) observer.unobserve(chart);
  container.replaceChildren();
}

export function rangeLabel({ days, updatedAt }) {
  return `최근 ${days.length}일 · ${shortDate(days[0])}–${shortDate(days.at(-1))} · ${stamp.format(new Date(updatedAt))} 집계`;
}

// 방문 기록이 시작되기 전 날짜는 서버가 방문 = 행동으로 채워 보낸다 (visitsFrom 전)
function filledVisit(channel, day, index) {
  return channel.visits[index] != null && (!channel.visitsFrom || day < channel.visitsFrom);
}

function filledNote(data, channel) {
  if (!data.days.some((day, index) => filledVisit(channel, day, index))) return '';
  return channel.visitsFrom
    ? `${channel.label} 방문은 ${shortDate(channel.visitsFrom)}부터 기록돼, 그 전 날짜(*)의 방문은 행동 수와 같게 채웠습니다.`
    : `${channel.label} 방문 기록이 아직 없어 방문은 행동 수와 같게 채웠습니다(*).`;
}

// 블로그 노출 출처 범례: 색 + 이름 + 합계 (연결 전이면 그렇게 적는다)
function sourceLegend(sources) {
  const list = h('ul', 'source-legend');
  for (const source of sources) {
    const item = h('li');
    const swatch = h('span', `swatch ${source.color}`);
    swatch.setAttribute('aria-hidden', 'true');
    const sum = total(source.values);
    item.append(swatch, h('span', null, source.label),
      h('b', null, source.status === 'pending' ? '자료 연결 전' : sum == null ? '자료 없음' : num(sum)));
    if (source.missing?.length) item.append(h('small', null, `(${source.missing.join(', ')} 확인 못 함)`));
    list.append(item);
  }
  return list;
}

function channelOf(data, id) {
  return data.channels.find((channel) => channel.id === id);
}

function totals(channel) {
  return Object.fromEntries(metrics.map(({ key }) => [key, total(channel[key])]));
}

// ---------- 전체 요약 ----------
// 표에서 채널마다 강조하는 전환율, 브리핑 카드의 주 지표·보조 지표·설명 (건수는 넣지 않는다)
const highlight = { blog: 'visitToAction', insta: 'impressionToVisit' };
const briefings = {
  blog: {
    main: { key: 'visitToAction', label: '방문 → 행동 전환율' }, sub: { key: 'impressionToVisit', label: '노출→방문' },
    text: '검색 유입을 통해 가장 많은 사람에게 도달하는 채널입니다. 클릭으로 이어지는 비율은 완만하지만, 한 번 유입된 방문자는 대부분 실제 서비스 이용까지 이어지는 목적형 채널입니다.',
  },
  insta: {
    main: { key: 'impressionToVisit', label: '노출 → 방문 전환율' }, sub: { key: 'visitToAction', label: '방문→행동' },
    text: '콘텐츠 노출 대비 실제 사이트 방문으로 이어지는 유입 반응이 블로그보다 우수합니다. 유입된 방문자가 서비스 내 행동까지 이어지도록 연결 동선을 보완하는 것이 핵심입니다.',
  },
  field: {
    headline: '오프라인 직접 유입', subText: '전환율 집계 중',
    text: '오프라인 현장 안내 및 QR 코드를 통해 직접 유입되는 채널입니다.',
  },
  friends: {
    main: { key: 'visitToAction', label: '방문 → 행동 전환율' }, sub: { key: 'impressionToVisit', label: '노출→방문' },
    text: '주소 끝에 ?src=friends가 붙은 링크로 들어온 채널입니다.',
  },
};

function rates(row) {
  return { impressionToVisit: pct(row.visits, row.impressions), visitToAction: pct(row.actions, row.visits) };
}

function briefingCard(row, onSelect) {
  const info = briefings[row.id];
  const card = h('section', `card briefing ${row.id}`);
  const head = h('div', 'card-head');
  head.append(h('h3', null, row.label));
  const link = h('button', 'text-button', '상세 보기 →');
  link.type = 'button';
  link.addEventListener('click', () => onSelect(row.id));
  head.append(link);
  card.append(head);
  const rate = rates(row);
  if (info.main) {
    card.append(h('p', 'briefing-label', info.main.label), h('p', 'briefing-value', rate[info.main.key]),
      h('p', 'briefing-sub', `(${info.sub.label} ${rate[info.sub.key]})`));
  } else {
    card.append(h('p', 'briefing-label', '유입 방식'), h('p', 'briefing-value text', info.headline),
      h('p', 'briefing-sub', `(${info.subText})`));
  }
  card.append(h('p', 'briefing-text', info.text));
  return card;
}

export function renderSummary(data, container, onSelect) {
  clearCharts(container);
  const rows = channelTabs.map(({ id }) => {
    const channel = channelOf(data, id);
    return { id, label: channel.label, ...totals(channel) };
  });

  const tableCard = h('section', 'card');
  const head = h('div', 'card-head');
  head.append(h('h3', null, '채널별 최근 30일 합계'), h('p', null, '행을 누르면 채널 상세로 이동합니다'));
  const scroll = h('div', 'table-scroll summary-scroll');
  const table = h('table', 'summary-table');
  const thead = h('thead');
  const headRow = h('tr');
  for (const label of ['채널', '총 노출', '노출 → 방문 (%)', '총 방문', '방문 → 행동 (%)', '총 행동']) {
    const th = h('th', label === '채널' ? null : 'num', label);
    th.scope = 'col';
    headRow.append(th);
  }
  thead.append(headRow);
  const tbody = h('tbody');
  for (const row of rows) {
    const tr = h('tr', 'clickable');
    const name = h('th');
    name.scope = 'row';
    const go = h('button', 'row-link', `${row.label} →`);
    go.type = 'button';
    go.addEventListener('click', (event) => { event.stopPropagation(); onSelect(row.id); });
    name.append(go);
    const rate = rates(row);
    // 채널의 강점 전환율은 배지로 강조 (블로그: 방문→행동, 인스타: 노출→방문)
    const rateCell = (key) => {
      const cell = h('td', 'num rate');
      if (highlight[row.id] === key) cell.append(h('span', `rate-badge ${row.id}`, rate[key]));
      else cell.textContent = rate[key];
      return cell;
    };
    tr.append(name, h('td', 'num', num(row.impressions)), rateCell('impressionToVisit'),
      h('td', 'num', num(row.visits)), rateCell('visitToAction'), h('td', 'num', num(row.actions)));
    tr.addEventListener('click', () => onSelect(row.id));
    tbody.append(tr);
  }
  table.append(thead, tbody);
  scroll.append(table);
  tableCard.append(head, scroll);

  // 채널별 퍼널 요약 브리핑 (전환율 %와 설명만)
  const briefingBlock = h('section', 'summary-block');
  briefingBlock.append(h('h3', 'block-title', '채널별 퍼널 요약 브리핑'));
  const briefingGrid = h('div', 'summary-funnels');
  briefingGrid.append(...rows.map((row) => briefingCard(row, onSelect)));
  briefingBlock.append(briefingGrid);

  // 채널별 상세 요약 (건수 + 단계별 전환율)
  const detailBlock = h('section', 'summary-block');
  detailBlock.append(h('h3', 'block-title', '채널별 상세 요약'));
  const funnels = h('div', 'summary-funnels');
  detailBlock.append(funnels);
  for (const row of rows) {
    const card = h('section', 'card funnel-mini');
    const title = h('div', 'card-head');
    title.append(h('h3', null, row.label));
    const link = h('button', 'text-button', '상세 보기 →');
    link.type = 'button';
    link.addEventListener('click', () => onSelect(row.id));
    title.append(link);
    card.append(title, funnelRows(row));
    funnels.append(card);
  }

  const note = h('p', 'card-note', '노출은 채널마다 세는 방식이 달라(블로그 순방문자 수, 나머지는 직접 입력한 수) 채널끼리 직접 비교하지 않습니다. 방문은 페이지 접속, 행동은 추천 결과 확인 건수입니다. 커뮤니티는 이 화면에서 뺐습니다.');
  const filledLines = channelTabs.map(({ id }) => filledNote(data, channelOf(data, id))).filter(Boolean);
  if (filledLines.length) note.textContent += ` ${filledLines.join(' ').replace(/\(\*\)/g, '')}`;
  container.append(tableCard, briefingBlock, detailBlock, note);
}

// 노출 → 방문 → 행동 (단계별 수치 + 이전 단계 대비 전환율)
function funnelRows(values) {
  const list = h('ol', 'stage-list');
  const first = metrics.map(({ key }) => values[key]).find((value) => value != null) || 0;
  let previous = null;
  for (const { key, label } of metrics) {
    const value = values[key];
    const item = h('li', value == null ? 'empty' : null);
    const top = h('div', 'stage-top');
    top.append(h('span', null, label), h('strong', null, value == null ? '자료 없음' : num(value)));
    const rate = h('p', 'stage-rate');
    if (value == null) rate.textContent = '집계된 자료가 없습니다';
    else if (previous == null) rate.textContent = '기준';
    else rate.append(`${previous.label} 대비 `, h('b', null, pct(value, previous.value)));
    item.append(top, bar(value == null || !first ? 0 : value / first), rate);
    list.append(item);
    if (value != null) previous = { label, value };
  }
  return list;
}

// ---------- 채널 상세 ----------
function kpiCards(data, channel, sums) {
  const grid = h('div', 'kpi-grid');
  metrics.forEach(({ key, label }, index) => {
    const card = h('section', 'card kpi');
    card.append(h('h3', null, label));
    const value = h('p', 'kpi-value');
    if (sums[key] == null) {
      value.classList.add('none');
      value.textContent = '자료 없음';
    } else value.append(document.createTextNode(num(sums[key])), h('small', null, '건'));
    card.append(value);
    const change = weekChange(channel[key]);
    const sub = h('p', 'kpi-sub');
    if (change == null) sub.textContent = '최근 7일 vs 이전 7일 —';
    else {
      const sign = change > 0 ? '▲' : change < 0 ? '▼' : '';
      sub.append('최근 7일 vs 이전 7일 ', h('b', change > 0 ? 'up' : change < 0 ? 'down' : null, `${sign} ${Math.abs(change * 100).toFixed(1)}%`));
    }
    card.append(sub);
    if (key === 'impressions' && channel.impressionSources) card.append(sourceLegend(channel.impressionSources));
    if (key === 'visits' && data.days.some((day, at) => filledVisit(channel, day, at))) {
      card.append(h('p', 'kpi-sub filled', channel.visitsFrom ? `${shortDate(channel.visitsFrom)} 전은 행동 수로 채운 값 포함` : '행동 수로 채운 값'));
    }
    if (index > 0) {
      const base = metrics[index - 1];
      card.append(h('p', 'kpi-sub', `${base.label} 대비 전환율 ${pct(sums[key], sums[base.key])}`));
    }
    grid.append(card);
  });
  return grid;
}

function trendCard(data, channel, sums, selected, onMetric) {
  const card = h('section', 'card trend');
  const head = h('div', 'trend-head');
  const toggle = h('div', 'segmented');
  toggle.setAttribute('role', 'group');
  toggle.setAttribute('aria-label', '차트 지표');
  for (const { key, label } of metrics) {
    const button = h('button', null, `${label} (합계)`);
    button.type = 'button';
    button.setAttribute('aria-pressed', String(key === selected));
    button.addEventListener('click', () => onMetric(key));
    toggle.append(button);
  }
  const metric = metrics.find(({ key }) => key === selected);
  head.append(toggle, h('p', 'trend-total', sums[selected] == null ? '' : `${metric.label} 합계 ${num(sums[selected])}`));
  card.append(head);

  const values = channel[selected];
  if (sums[selected] == null) {
    card.append(h('p', 'empty-banner', `집계된 ${metric.label} 데이터가 없습니다`));
    if (selected === 'impressions' && channel.impressionSources) card.append(sourceLegend(channel.impressionSources));
    return card;
  }
  const chart = h('canvas');
  chart.setAttribute('role', 'img');
  chart.setAttribute('aria-label', `${channel.label} 일별 ${metric.label}. ` + data.days
    .map((day, index) => `${shortDate(day)} ${values[index] === null ? '자료 없음' : quantity.format(values[index])}`).join(', '));
  const filled = selected === 'visits' ? data.days.map((day, index) => filledVisit(channel, day, index)) : null;
  const sources = selected === 'impressions' ? channel.impressionSources : null;
  const stack = sources?.map(({ values: part, color }) => ({ values: part, color: sourceColor[color] }));
  const model = { days: data.days, values, filled, stack, ...scale(Math.max(0, ...values.filter((value) => value !== null))) };
  chartModels.set(chart, model);
  const plot = h('div', 'chart-plot');
  const detail = h('p', 'chart-detail');
  detail.hidden = true;
  const describe = (event) => {
    const index = Math.floor((event.offsetX - model.left) / model.slot);
    if (!Number.isFinite(index) || index < 0 || index >= data.days.length) { detail.hidden = true; return; }
    detail.textContent = `${shortDate(data.days[index])} · ${values[index] === null ? '자료 없음' : quantity.format(values[index])}${filled?.[index] ? ' (행동 수로 채움)' : ''}`;
    detail.hidden = false;
  };
  chart.addEventListener('pointermove', describe);
  chart.addEventListener('pointerdown', describe);
  chart.addEventListener('pointerleave', () => { detail.hidden = true; });
  plot.append(chart, detail);
  card.append(plot);
  if (filled?.some(Boolean)) card.append(h('p', 'chart-legend', '연한 막대: 방문 기록 시작 전이라 행동 수와 같게 채운 날'));
  if (sources) card.append(sourceLegend(sources));
  observer.observe(chart);
  return card;
}

function recentCard(data, channel, sums) {
  const card = h('section', 'card');
  const head = h('div', 'card-head');
  head.append(h('h3', null, '최근 기록 및 주요 지표'));
  card.append(head);

  const days = data.days;
  const peak = (key) => channel[key].reduce((best, value, index) =>
    value != null && value > 0 && (!best || value > best.value) ? { value, day: days[index] } : best, null);
  const counted = channel.visits.filter((value) => value !== null).length;
  const facts = h('dl', 'facts');
  const fact = (label, value) => { const item = h('div'); item.append(h('dt', null, label), h('dd', null, value)); facts.append(item); };
  const topVisit = peak('visits');
  const topAction = peak('actions');
  fact('하루 평균 방문', counted ? `${(sums.visits / counted).toFixed(1)}건` : '—');
  fact('방문 최고', topVisit ? `${shortDate(topVisit.day)} · ${num(topVisit.value)}건` : '—');
  fact('행동 최고', topAction ? `${shortDate(topAction.day)} · ${num(topAction.value)}건` : '—');
  card.append(facts);

  const scroll = h('div', 'table-scroll recent-scroll');
  scroll.tabIndex = 0;
  scroll.setAttribute('role', 'region');
  scroll.setAttribute('aria-label', `${channel.label} 일자별 기록`);
  const table = h('table', 'recent-table');
  const thead = h('thead');
  const headRow = h('tr');
  for (const label of ['날짜', '노출', '방문', '행동', '전환율']) {
    const th = h('th', label === '날짜' ? null : 'num', label);
    th.scope = 'col';
    headRow.append(th);
  }
  thead.append(headRow);
  const tbody = h('tbody');
  for (let index = days.length - 1; index >= 0; index--) {
    const visits = channel.visits[index];
    const actions = channel.actions[index];
    const tr = h('tr', index === days.length - 1 ? 'today' : null);
    tr.append(h('td', null, index === days.length - 1 ? `${shortDate(days[index])} (오늘)` : shortDate(days[index])),
      h('td', 'num', num(channel.impressions[index])),
      h('td', filledVisit(channel, days[index], index) ? 'num filled' : 'num', filledVisit(channel, days[index], index) ? `${num(visits)}*` : num(visits)),
      h('td', 'num', num(actions)),
      h('td', 'num', pct(actions, visits)));
    tbody.append(tr);
  }
  table.append(thead, tbody);
  scroll.append(table);
  card.append(scroll);
  return card;
}

function channelNote(data, id) {
  if (id === 'blog') {
    const status = data.blogSource?.status;
    const label = { live: '팀 저장소 연동', snapshot: '팀 저장소에서 반영한 수치',
      stale: '팀 저장소 마지막 확인값 · 갱신 지연', unavailable: '팀 저장소 갱신 지연' }[status];
    const at = data.blogSource?.at ? ` · ${stamp.format(new Date(data.blogSource.at))} 집계` : '';
    const heeyeon = channelOf(data, 'blog')?.impressionSources?.[1];
    const heeyeonAt = heeyeon?.at ? ` · ${stamp.format(new Date(heeyeon.at))} 수집` : '';
    const heeyeonText = heeyeon && heeyeon.status !== 'pending'
      ? ` 희연블로그 노출은 시트 ‘일별 노출’의 blog_seminiyeon·blog_0228heeyeon 행 합계입니다${heeyeonAt}.` : '';
    return `대식블로그 노출은 네이버 블로그 순방문자 수입니다. 11/30–12/4 과거 수치는 시트 ‘일별 노출’의 blog_daesik_history 행에서 가져옵니다.${label ? ` ${label}${at}` : ''}${heeyeonText}`;
  }
  if (id === 'insta') return '인스타는 insta-ep4처럼 insta 뒤에 이어 붙인 태그까지 합친 수입니다. 노출은 ‘일별 노출’ 탭에 직접 입력한 수입니다.';
  if (id === 'friends') return '친구는 ?src=friends(또는 friend) 링크로 들어온 첫 접속 또는 추천 결과 기록이 생긴 날부터 집계합니다. 노출은 ‘일별 노출’ 탭에 직접 입력한 수입니다.';
  return '현장조사는 첫 접속 또는 추천 결과 기록이 생긴 날부터 집계합니다. 노출은 ‘일별 노출’ 탭에 직접 입력한 수입니다.';
}

export function renderChannel(data, id, container, selected, onMetric) {
  clearCharts(container);
  const channel = channelOf(data, id);
  const sums = totals(channel);
  const bottom = h('div', 'detail-bottom');
  const funnelCard = h('section', 'card');
  const funnelHead = h('div', 'card-head');
  funnelHead.append(h('h3', null, '퍼널 전환 분석'), h('p', null, '노출 → 방문 → 행동, 최근 30일 합계'));
  funnelCard.append(funnelHead, funnelRows(sums));
  bottom.append(funnelCard, recentCard(data, channel, sums));
  container.append(kpiCards(data, channel, sums), trendCard(data, channel, sums, selected, onMetric), bottom,
    h('p', 'card-note', `${channelNote(data, id)} ${filledNote(data, channel)} 방문은 페이지 접속, 행동은 추천 결과 확인 건수입니다. 오늘 수치는 집계 중이며, —는 자료 없음입니다.`));
}
