import { channelOfSource, recordDay } from './admin-statistics.mjs';

// 입력·설문 대시보드: 팀 스크립트가 쌓는 '추천+설문' 탭 한 장으로 계산한다.
// 머리글 이름(팀 Code.gs HEADERS)으로 열을 찾으므로 열 순서가 바뀌어도 된다. 없는 열은 '확인 못 함'으로 둔다.
export const surveyTabs = ['추천+설문'];
export const surveyRanges = [7, 14, 30, 0];
// 유입 경로가 이 네 채널인 줄만 센다 (직접 접속·커뮤니티·예전 경로는 뺀다)
export const surveyChannels = [
  { id: 'blog', label: '블로그' }, { id: 'insta', label: '인스타' }, { id: 'field', label: '현장조사' }, { id: 'friends', label: '친구' },
];
const countedChannels = new Set(surveyChannels.map(({ id }) => id));

const dayMs = 86400000;
const seoul = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', dateStyle: 'short' });
const ETC = '기타 (직접 입력)';

// 영역 A: 사용자가 고른 값. multi = 한 사람이 여러 개 고를 수 있음 (비율 합이 100%를 넘는다)
const inputGroups = [
  { id: 'companion', label: '동행', header: '동행' },
  { id: 'minutes', label: '관람 시간', header: '관람 시간' },
  { id: 'topics', label: '관심 주제', header: '관심 주제', multi: true, empty: '고르지 않음' },
  { id: 'paid', label: '유료 전시', header: '유료 전시' },
  { id: 'top', label: '1등으로 추천된 전시', header: '추천 동선', pick: (text) => exhibitions(text)[0] },
  { id: 'route', label: '추천 코스 순위', header: '추천 동선', pick: (text) => exhibitions(text).join(' → ') || null, limit: 5 },
];

// '모네 (아시아문화박물관, 60분) → 몽골 (…)' → ['모네', '몽골']
function exhibitions(text) {
  if (!text || text === '추천 전시 없음') return [];
  return text.split('→').map((part) => part.replace(/\s*\(.*$/, '').trim()).filter(Boolean);
}

const cellText = (value) => String(value ?? '').trim();
const lines = (value) => cellText(value).split('\n').map((part) => part.trim()).filter(Boolean);

function tally(values, base, limit) {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
  const items = [...counts].map(([label, count]) => ({ label, count, share: base ? count / base : 0 }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ko'));
  return limit ? items.slice(0, limit) : items;
}

// 시각 칸 정렬용 값 (시트 일련번호 또는 문자열 날짜)
function stamp(value) {
  if (Number.isFinite(value)) return value;
  const day = recordDay(value);
  return day ? Date.parse(day) / dayMs + 25569 : 0;
}

export function surveyDashboard(tables, now, days = 0) {
  const today = seoul.format(now);
  const from = days ? new Date(Date.parse(today) - (days - 1) * dayMs).toISOString().slice(0, 10) : null;
  const [headings = [], ...rows] = tables.get('추천+설문') || [];
  const headers = headings.map(cellText);
  const col = (name) => headers.indexOf(name);
  const at = {
    seen: col('결과 본 시각'), vid: col('익명 ID'), survey: col('사후 설문'), sent: col('설문 낸 시각'),
    expect: headers.findIndex((name) => /^기대 부합/.test(name)), good: col('좋았던 점'), bad: col('아쉬웠던 점'),
    source: col('유입 경로'), etc: col('기타 이유(직접 입력)'), route: col('추천 동선'), retry: col('다시 고름'),
    retryWhy: col('다시 고른 이유'), retryEtc: col('다시 고른 이유 기타(직접 입력)'),
  };
  const missing = [];
  if (!tables.has('추천+설문')) missing.push("'추천+설문' 탭");
  else for (const name of ['결과 본 시각', '유입 경로', '사후 설문', '기대 부합(1~5)', '좋았던 점', '아쉬웠던 점']) {
    const index = name.startsWith('기대') ? at.expect : col(name);
    if (index < 0) missing.push(`'${name}' 열`);
  }

  // 범위 안의 결과 줄 (팀원 기록 제외, 블로그·인스타·현장조사·친구 유입만)
  const used = [];
  const channelCounts = new Map(surveyChannels.map(({ id }) => [id, 0]));
  let excluded = 0;
  let firstDay = null;
  for (const row of rows) {
    const day = at.seen >= 0 ? recordDay(row[at.seen]) : null;
    if (!day || day > today) continue;
    if (at.vid >= 0 && /^team/i.test(cellText(row[at.vid]))) continue;
    const channel = at.source >= 0 ? channelOfSource(row[at.source]) : null;
    if (!countedChannels.has(channel)) {
      if (!from || day >= from) excluded += 1;
      continue;
    }
    if (!firstDay || day < firstDay) firstDay = day;
    if (from && day < from) continue;
    channelCounts.set(channel, channelCounts.get(channel) + 1);
    used.push({ row, day });
  }

  const surveyed = used.filter(({ row }) => at.survey >= 0 && cellText(row[at.survey]) === '완료');
  const scores = surveyed.map(({ row }) => Number(row[at.expect])).filter((score) => score >= 1 && score <= 5);
  const positive = scores.filter((score) => score >= 4).length;
  const retried = used.filter(({ row }) => at.retry >= 0 && cellText(row[at.retry]) === '다시 고름');

  const inputs = inputGroups.map(({ id, label, header, multi, empty, pick, limit }) => {
    const index = col(header);
    if (index < 0) return { id, label, header, missing: true, base: 0, items: [] };
    const values = [];
    for (const { row } of used) {
      const text = cellText(row[index]);
      if (multi) {
        const parts = text.split(',').map((part) => part.trim()).filter(Boolean);
        values.push(...(parts.length ? parts : [empty]));
      } else {
        const value = pick ? pick(text) : text;
        if (value) values.push(value);
      }
    }
    return { id, label, header, multi: !!multi, base: used.length, items: tally(values, used.length, limit) };
  });

  const goodRows = surveyed.filter(({ row }) => Number(row[at.expect]) >= 4);
  const badRows = surveyed.filter(({ row }) => Number(row[at.expect]) <= 3);
  const reasons = (list, index) => tally(list.flatMap(({ row }) => (index >= 0 ? lines(row[index]) : [])), list.length);

  // 자유 의견: 팀 설문의 주관식은 '기타 (직접 입력)' 두 칸뿐이다
  const feedback = [];
  for (const { row, day } of used) {
    const route = at.route >= 0 ? exhibitions(cellText(row[at.route])) : [];
    const score = Number(row[at.expect]) || null;
    const text = at.etc >= 0 ? cellText(row[at.etc]) : '';
    if (text && at.survey >= 0 && cellText(row[at.survey]) === '완료') {
      feedback.push({
        day: recordDay(row[at.sent]) || day, order: stamp(row[at.sent]) || stamp(row[at.seen]),
        kind: score >= 4 ? 'good' : 'bad', score, route, text,
      });
    }
    const retryText = at.retryEtc >= 0 ? cellText(row[at.retryEtc]) : '';
    if (retryText) feedback.push({ day, order: stamp(row[at.seen]), kind: 'retry', score: null, route, text: retryText });
  }
  feedback.sort((a, b) => b.order - a.order);

  return {
    range: { days, from: from || firstDay, to: today },
    updatedAt: now.toISOString(),
    missing,
    channels: surveyChannels.map(({ id, label }) => ({ id, label, count: channelCounts.get(id) })),
    excluded,
    kpis: { uses: used.length, surveys: surveyed.length, scored: scores.length, positive, retries: retried.length },
    expect: [1, 2, 3, 4, 5].map((score) => ({ score, count: scores.filter((value) => value === score).length })),
    inputs,
    good: { base: goodRows.length, items: reasons(goodRows, at.good) },
    bad: { base: badRows.length, items: reasons(badRows, at.bad) },
    retry: { base: retried.length, items: reasons(retried, at.retryWhy) },
    feedback: feedback.slice(0, 60).map(({ order, ...item }) => item),
    feedbackTotal: feedback.length,
    etcLabel: ETC,
  };
}
