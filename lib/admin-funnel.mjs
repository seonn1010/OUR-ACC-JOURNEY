import { recordDay } from './admin-statistics.mjs';

// 인스타 퍼널: 인스타그램으로 들어온 사람(익명 ID)이 페이지 안에서 어디까지 갔는지 센다.
// - '방문'          방문 시각 · 익명 ID · 유입 경로 (+ utm_source · utm_medium · utm_campaign · utm_content)
// - '추천+설문'     결과 본 시각 · 익명 ID · 유입 경로 · (기대 …) · (친구 …)
// - '이벤트'        시각 · 익명 ID · 이벤트 · 값 · utm_* (Api.gs type: event가 남김) ← 없으면 해당 단계는 '기록 전'
// - '인스타 인사이트' 날짜 · 게시물 · 방식 · 도달 · 프로필 방문 · 링크 탭  ← 인사이트를 직접 옮겨 적는 탭
export const funnelTabs = ['방문', '추천+설문', '이벤트', '인스타 인사이트'];
export const funnelRanges = [7, 14, 30, 0];

const dayMs = 86400000;
const seoul = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', dateStyle: 'short' });
const NO_UTM = '(UTM 기록 없음)';
const instaSources = new Set(['insta', 'instagram', '인스타', '인스타그램', 'ig']);

const steps = [
  { id: 'visit', label: '방문', note: '인스타 링크로 페이지를 연 사람' },
  { id: 'start', label: '시작하기 누름', note: '첫 화면에서 시작하기를 누른 사람', events: ['start'] },
  { id: 'answer', label: '질문에 답하기 시작', note: '네 질문 중 하나라도 고른 사람', events: ['q_who', 'q_time', 'q_topic', 'q_paid'] },
  { id: 'submit', label: '추천 받기 누름', note: '전시 추천 받기를 누른 사람', events: ['submit'] },
  { id: 'result', label: '추천 결과 확인', note: '추천 결과가 시트에 남은 사람' },
  { id: 'survey_open', label: '설문 열기', note: '설문하고 마치기를 누른 사람', events: ['survey_open'] },
  { id: 'survey', label: '설문 제출', note: '사후 설문을 낸 사람' },
  { id: 'friend', label: '추천 의향 4~5점', note: '친구에게 권하겠다고 답한 사람' },
];
const stepIndex = new Map(steps.map(({ id }, index) => [id, index]));
const eventStep = new Map(steps.flatMap(({ id, events = [] }) => events.map((name) => [name, id])));
const questions = [
  { id: 'q_who', label: '① 누구와 왔어요?' }, { id: 'q_time', label: '② 얼마나 머물러요?' },
  { id: 'q_topic', label: '③ 관심 있는 주제 (선택)' }, { id: 'q_paid', label: '④ 유료 전시도 괜찮아요?' },
];
const resultActions = [
  { id: 'card_next', label: '다른 추천 카드 넘겨 봄' }, { id: 'official_link', label: '공식 페이지 링크 누름' },
  { id: 'retry_open', label: '다시 고를래요 누름' }, { id: 'survey_open', label: '설문하고 마치기 누름' },
];

function headerIndex(values, ...patterns) {
  const headers = (values?.[0] || []).map((value) => String(value).trim());
  return headers.findIndex((header) => patterns.some((pattern) =>
    pattern instanceof RegExp ? pattern.test(header) : header.toLowerCase() === pattern.toLowerCase()));
}

function text(row, column) {
  return column < 0 ? '' : String(row[column] ?? '').trim();
}

function count(cell) {
  const value = typeof cell === 'string' && cell.trim() ? Number(cell.replaceAll(',', '')) : cell;
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function sum(a, b) {
  return b == null ? a : (a ?? 0) + b;
}

function readRows(values, dateHeaders) {
  const dateColumn = headerIndex(values, ...dateHeaders);
  if (dateColumn < 0) return [];
  return (values || []).slice(1).map((row, order) => ({ row, order, day: recordDay(row[dateColumn]) }))
    .filter(({ day }) => day);
}

export function instagramFunnel(tables, now, days = 14) {
  const today = seoul.format(now);
  const from = days > 0 ? new Date(Date.parse(today) - (days - 1) * dayMs).toISOString().slice(0, 10) : '0000-01-01';
  const inRange = (day) => day >= from && day <= today;
  const isTeam = (id) => /^team/i.test(id);
  const people = new Map();
  const visitsTable = tables.get('방문');
  const resultsTable = tables.get('추천+설문');
  const eventsTable = tables.get('이벤트');
  const insightsTable = tables.get('인스타 인사이트');

  const visitColumns = {
    id: headerIndex(visitsTable, '익명 ID'), source: headerIndex(visitsTable, '유입 경로'),
    utmSource: headerIndex(visitsTable, 'utm_source'), medium: headerIndex(visitsTable, 'utm_medium'),
    campaign: headerIndex(visitsTable, 'utm_campaign'),
  };
  const attribution = (row, columns) => ({
    source: text(row, columns.source).toLowerCase(), utmSource: text(row, columns.utmSource ?? -1).toLowerCase(),
    medium: text(row, columns.medium ?? -1).toLowerCase(), campaign: text(row, columns.campaign ?? -1).toLowerCase(),
  });
  const person = (id, origin) => {
    if (!people.has(id)) people.set(id, { origin, reached: -1, events: new Set() });
    return people.get(id);
  };
  const reach = (entry, id) => { entry.reached = Math.max(entry.reached, stepIndex.get(id)); };

  // 첫 방문 값으로 유입을 정한다
  let utmFrom = null;
  const visits = readRows(visitsTable, ['방문 시각']).sort((a, b) => a.day.localeCompare(b.day) || a.order - b.order);
  for (const { row, order, day } of visits) {
    if (visitColumns.utmSource >= 0 && text(row, visitColumns.utmSource) && (!utmFrom || day < utmFrom)) utmFrom = day;
    if (!inRange(day)) continue;
    const id = text(row, visitColumns.id) || `visit#${order}`;
    if (isTeam(id)) continue;
    reach(person(id, attribution(row, visitColumns)), 'visit');
  }

  const resultColumns = { id: headerIndex(resultsTable, '익명 ID'), source: headerIndex(resultsTable, '유입 경로') };
  const surveyColumn = headerIndex(resultsTable, /기대/);
  const friendColumn = headerIndex(resultsTable, /친구/);
  for (const { row, order, day } of readRows(resultsTable, ['결과 본 시각'])) {
    if (!inRange(day)) continue;
    const id = text(row, resultColumns.id) || `result#${order}`;
    if (isTeam(id)) continue;
    const entry = person(id, attribution(row, resultColumns));
    reach(entry, 'result');
    if (surveyColumn >= 0 && text(row, surveyColumn)) reach(entry, 'survey');
    if (friendColumn >= 0 && count(row[friendColumn]) >= 4) reach(entry, 'friend');
  }

  const eventColumns = { id: headerIndex(eventsTable, '익명 ID'), name: headerIndex(eventsTable, '이벤트'), value: headerIndex(eventsTable, '값') };
  const eventRows = eventColumns.id >= 0 && eventColumns.name >= 0 ? readRows(eventsTable, ['시각']) : [];
  const eventsFrom = eventRows.reduce((first, { day }) => (!first || day < first ? day : first), null);
  const errors = new Map();
  // '방문' 탭에 UTM이 없으면 그 사람의 가장 이른 이벤트 줄(utm_* 열)에서 가져온다
  const eventUtm = { utmSource: headerIndex(eventsTable, 'utm_source'), medium: headerIndex(eventsTable, 'utm_medium'),
    campaign: headerIndex(eventsTable, 'utm_campaign') };
  const firstUtm = new Map();
  for (const { row, day } of [...eventRows].sort((a, b) => a.day.localeCompare(b.day) || a.order - b.order)) {
    const id = text(row, eventColumns.id);
    if (eventUtm.utmSource < 0 || !text(row, eventUtm.utmSource) || firstUtm.has(id)) continue;
    firstUtm.set(id, attribution(row, { source: -1, ...eventUtm }));
    if (!utmFrom || day < utmFrom) utmFrom = day;
  }
  for (const [id, entry] of people) {
    const found = firstUtm.get(id);
    if (found && !entry.origin.utmSource) Object.assign(entry.origin, { utmSource: found.utmSource, medium: found.medium, campaign: found.campaign });
  }
  for (const { row, day } of eventRows) {
    const entry = people.get(text(row, eventColumns.id));
    if (!inRange(day) || !entry) continue;
    const name = text(row, eventColumns.name).toLowerCase();
    entry.events.add(name);
    if (eventStep.has(name)) reach(entry, eventStep.get(name));
    if (name === 'error') entry.events.add(`error:${text(row, eventColumns.value) || '알 수 없음'}`);
  }

  const available = new Map(steps.map(({ id, events }) => [id,
    events ? eventRows.length > 0 : id === 'survey' ? surveyColumn >= 0 : id === 'friend' ? friendColumn >= 0 : true]));
  const instagram = [...people.values()].filter(({ origin }) =>
    instaSources.has(origin.source) || instaSources.has(origin.utmSource));
  const tally = (group) => steps.map(({ id }, index) =>
    available.get(id) ? group.filter(({ reached }) => reached >= index).length : null);
  const has = (group, name) => group.filter(({ events }) => events.has(name)).length;

  // 인사이트(직접 옮겨 적은 횟수)
  const insightColumns = {
    campaign: headerIndex(insightsTable, '게시물', 'utm_campaign'), medium: headerIndex(insightsTable, '방식', 'utm_medium'),
    reach: headerIndex(insightsTable, '도달'), profile: headerIndex(insightsTable, '프로필 방문'),
    link: headerIndex(insightsTable, '링크 탭', '링크 클릭'),
  };
  const insightTotals = (keyOf) => {
    const totals = new Map();
    for (const { row, day } of readRows(insightsTable, ['날짜'])) {
      if (!inRange(day)) continue;
      const key = keyOf(row);
      const current = totals.get(key) || { reach: null, profile: null, link: null };
      for (const metric of ['reach', 'profile', 'link']) {
        if (insightColumns[metric] >= 0) current[metric] = sum(current[metric], count(row[insightColumns[metric]]));
      }
      totals.set(key, current);
    }
    return totals;
  };
  const groupBy = (field, insightColumn) => {
    const insights = insightTotals((row) => text(row, insightColumn).toLowerCase() || NO_UTM);
    const groups = new Map();
    for (const entry of instagram) {
      const key = entry.origin[field] || NO_UTM;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(entry);
    }
    for (const key of insights.keys()) if (!groups.has(key)) groups.set(key, []);
    return [...groups].map(([key, group]) => ({
      key, steps: tally(group), ...(insights.get(key) || { reach: null, profile: null, link: null }),
    })).sort((a, b) => b.steps[0] - a.steps[0] || (b.link ?? 0) - (a.link ?? 0) || a.key.localeCompare(b.key));
  };

  const overallInsights = insightTotals(() => 'all').get('all') || { reach: null, profile: null, link: null };
  const started = instagram.filter(({ reached }) => reached >= stepIndex.get('start'));
  const resulted = instagram.filter(({ reached }) => reached >= stepIndex.get('result'));
  for (const entry of instagram) {
    for (const name of entry.events) if (name.startsWith('error:')) errors.set(name.slice(6), (errors.get(name.slice(6)) || 0) + 1);
  }
  const eventsReady = eventRows.length > 0;

  return {
    range: { from: days > 0 ? from : null, to: today, days },
    updatedAt: now.toISOString(),
    insights: { ...overallInsights, tab: Boolean(insightsTable) },
    steps: steps.map(({ id, label, note }, index) => ({ id, label, note, count: tally(instagram)[index] })),
    questions: eventsReady ? { base: started.length, items: questions.map(({ id, label }) => ({ id, label, count: has(started, id) })) } : null,
    resultActions: eventsReady ? { base: resulted.length, items: resultActions.map(({ id, label }) => ({ id, label, count: has(resulted, id) })) } : null,
    errors: eventsReady ? [...errors].map(([value, people]) => ({ value, count: people })).sort((a, b) => b.count - a.count) : null,
    campaigns: groupBy('campaign', insightColumns.campaign),
    mediums: groupBy('medium', insightColumns.medium),
    coverage: {
      eventsFrom, utmFrom, utmColumns: visitColumns.utmSource >= 0 || eventUtm.utmSource >= 0,
      surveyColumn: surveyColumn >= 0 ? String(resultsTable[0][surveyColumn]).trim() : null,
      friendColumn: friendColumn >= 0 ? String(resultsTable[0][friendColumn]).trim() : null,
    },
  };
}
