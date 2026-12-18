const dayMs = 86400000;
const sheetsEpoch = Date.UTC(1899, 11, 30);
const seoul = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', dateStyle: 'short' });
const channels = [
  { id: 'blog', label: '블로그' }, { id: 'insta', label: '인스타' },
  { id: 'community', label: '커뮤니티' }, { id: 'field', label: '현장조사' },
  { id: 'friends', label: '친구' },
];
const aliases = new Map([
  ['blog', 'blog'], ['블로그', 'blog'], ['naverblog', 'blog'], ['naver_blog', 'blog'], ['naver-blog', 'blog'],
  // 과거 대식블로그 수치는 희연/다른 팀원과 겹치지 않도록 별도 채널로 보관한다.
  ['blog_daesik_history', 'blog'],
  ['insta', 'insta'], ['instagram', 'insta'], ['인스타', 'insta'], ['인스타그램', 'insta'],
  ['community', 'community'], ['pages_community', 'community'], ['커뮤니티', 'community'],
  ['field', 'field'], ['pages_field', 'field'], ['현장조사', 'field'], ['현장 조사', 'field'],
  ['friends', 'friends'], ['friend', 'friends'], ['친구', 'friends'],
]);
// 시트에서 공유하지 못한 대식 블로그 과거 순방문자 수 (ADS_team4 stats.html).
const daesikHistory = new Map([
  ['2026-11-30', 69], ['2026-12-01', 101], ['2026-12-02', 78],
  ['2026-12-03', 64], ['2026-12-04', 50],
]);
// 게시물별 인스타 태그: insta-ep4 · insta_story처럼 insta 뒤에 -나 _로 이어 붙인 값도 인스타로 센다
const instaTag = /^insta(gram)?[-_]./;
// 첫 접속 또는 추천 결과 기록이 생긴 날부터 집계하는 채널
const lateChannels = new Set(['field', 'friends']);

// 유입 경로 칸 값 → 채널 id (blog · insta · community · field · friends), 모르는 값은 null
export const channelOfSource = (value) => {
  const tag = String(value ?? '').trim().toLowerCase();
  return aliases.get(tag) ?? (instaTag.test(tag) ? 'insta' : null);
};

export const statisticsTabs = ['추천+설문', '방문', '일별 노출'];

// 블로그 노출 출처. 대식블로그 = 일별 노출 탭의 `blog` 행(파랑).
// 희연블로그(빨강) = 같은 탭의 개인 채널 행 `blog_seminiyeon` + `blog_0228heeyeon`.
export const blogSources = [
  { id: 'naver', label: '대식블로그', color: 'blue' },
  { id: 'blog2', label: '희연블로그', color: 'red' },
];
const pendingSource = { status: 'pending', at: null, rows: [] };

function isoDay(timestamp) {
  return new Date(timestamp).toISOString().slice(0, 10);
}

export function recordDay(value) {
  if (Number.isFinite(value)) {
    return value > 0 && value < 2958466 ? isoDay(sheetsEpoch + Math.floor(value) * dayMs) : null;
  }
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(text)) {
    const date = new Date(text);
    return Number.isNaN(date.valueOf()) ? null : seoul.format(date);
  }
  const parts = /^(\d{4})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{1,2})(?=\D|$)/.exec(text);
  if (!parts) return null;
  const [, year, month, day] = parts;
  const key = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const date = Date.parse(key);
  return Number.isFinite(date) && isoDay(date) === key ? key : null;
}

function readSeries(values, dateHeader, today, isExposure = false) {
  const [headings = [], ...rows] = values || [];
  const headers = headings.map((value) => String(value).trim());
  const dateColumn = headers.indexOf(dateHeader);
  const sourceColumn = headers.findIndex((value) => value === '유입 경로' || (isExposure && value === '채널'));
  const visitorColumn = headers.indexOf('익명 ID');
  const countColumn = headers.indexOf('노출');
  const totals = new Map();
  const heeyeonTotals = new Map();
  let coverageStart = null;
  const starts = new Map();   // 채널별로 기록이 처음 생긴 날
  if (dateColumn < 0 || sourceColumn < 0) return { totals, heeyeonTotals, coverageStart, starts };

  for (const row of rows) {
    const day = recordDay(row[dateColumn]);
    if (!day || day > today) continue;
    if (!coverageStart || day < coverageStart) coverageStart = day;
    // '일별 노출' 탭은 채널 이름만 받는다 (게시물별 줄이 채널 합계를 덮어쓰지 않게)
    const source = row[sourceColumn];
    const sourceName = String(source ?? '').trim().toLowerCase();
    if (isExposure && (sourceName === 'blog_seminiyeon' || sourceName === 'blog_0228heeyeon')) {
      const cell = row[countColumn];
      const value = typeof cell === 'string' && cell.trim() ? Number(cell.replaceAll(',', '')) : cell;
      if (Number.isSafeInteger(value) && value >= 0) {
        heeyeonTotals.set(day, (heeyeonTotals.get(day) || 0) + value);
      }
      continue;
    }
    const id = isExposure ? aliases.get(sourceName) : channelOfSource(source);
    if (!id || /^team/i.test(String(row[visitorColumn] ?? '').trim())) continue;
    if (!starts.has(id) || day < starts.get(id)) starts.set(id, day);
    const key = `${id}/${day}`;
    if (isExposure) {
      const cell = row[countColumn];
      const value = typeof cell === 'string' && cell.trim() ? Number(cell.replaceAll(',', '')) : cell;
      if (Number.isSafeInteger(value) && value >= 0) totals.set(key, value);
    } else {
      totals.set(key, (totals.get(key) || 0) + 1);
    }
  }
  return { totals, heeyeonTotals, coverageStart, starts };
}

export function dailyStatistics(tables, now, blog, extraBlog = pendingSource) {
  const today = seoul.format(now);
  const lastDay = Date.parse(today);
  const days = Array.from({ length: 30 }, (_, index) => isoDay(lastDay - (29 - index) * dayMs));
  const visits = readSeries(tables.get('방문'), '방문 시각', today);
  const actions = readSeries(tables.get('추천+설문'), '결과 본 시각', today);
  const impressions = readSeries(tables.get('일별 노출'), '날짜', today, true);
  for (const [day, count] of daesikHistory) {
    if (days.includes(day) && !impressions.totals.has(`blog/${day}`)) {
      impressions.totals.set(`blog/${day}`, count);
    }
  }
  const hasSheetHeeyeon = impressions.heeyeonTotals.size > 0;
  const heeyeonRows = hasSheetHeeyeon ? impressions.heeyeonTotals : new Map(extraBlog.rows);
  const heeyeonStatus = hasSheetHeeyeon ? 'live' : extraBlog.status;
  const heeyeonAt = hasSheetHeeyeon ? null : extraBlog.at;
  const heeyeonMissing = hasSheetHeeyeon ? [] : extraBlog.missing || [];
  for (const [day, count] of blog.rows) impressions.totals.set(`blog/${day}`, count);
  const firstRecord = (id) => [visits.starts.get(id), actions.starts.get(id)].filter(Boolean).sort()[0];
  const series = (records, id, fill) => {
    const start = lateChannels.has(id) ? firstRecord(id) : records.coverageStart;
    return days.map((day) => records.totals.get(`${id}/${day}`) ?? (fill && start && day >= start ? 0 : null));
  };
  return {
    days, updatedAt: now.toISOString(), blogSource: { status: blog.status, at: blog.at },
    // 방문 기록은 채널마다 시작일이 다르다 (예: 블로그 12/8). 그 전 날짜는 방문 = 행동으로 채운다
    // (추천 결과를 본 사람은 페이지에 들어온 사람이므로). visitsFrom 전 날짜가 채운 값이다
    channels: channels.map(({ id, label }) => {
      const visitsFrom = visits.starts.get(id) ?? null;
      const actionSeries = series(actions, id, true);
      const visitSeries = series(visits, id, true)
        .map((value, index) => (!visitsFrom || days[index] < visitsFrom ? actionSeries[index] : value));
      const channel = { id, label, impressions: series(impressions, id, false), visits: visitSeries, actions: actionSeries, visitsFrom };
      if (id !== 'blog') return channel;
      // 블로그 노출 = 대식블로그 + 희연블로그 (둘 다 없으면 null)
      const sources = [
        { ...blogSources[0], status: blog.status, values: channel.impressions },
        { ...blogSources[1], status: heeyeonStatus, at: heeyeonAt, missing: heeyeonMissing,
          values: days.map((day) => heeyeonRows.get(day) ?? null) },
      ];
      channel.impressionSources = sources;
      channel.impressions = days.map((_, index) => {
        const parts = sources.map(({ values }) => values[index]).filter((value) => value != null);
        return parts.length ? parts.reduce((sum, value) => sum + value, 0) : null;
      });
      return channel;
    }),
  };
}
