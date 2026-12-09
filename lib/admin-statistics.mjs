const dayMs = 86400000;
const sheetsEpoch = Date.UTC(1899, 11, 30);
const seoul = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', dateStyle: 'short' });
const channels = [
  { id: 'blog', label: '블로그' }, { id: 'insta', label: '인스타' },
  { id: 'community', label: '커뮤니티' }, { id: 'field', label: '현장조사' },
];
const aliases = new Map([
  ['blog', 'blog'], ['블로그', 'blog'], ['naverblog', 'blog'], ['naver_blog', 'blog'], ['naver-blog', 'blog'],
  ['insta', 'insta'], ['instagram', 'insta'], ['인스타', 'insta'], ['인스타그램', 'insta'],
  ['community', 'community'], ['pages_community', 'community'], ['커뮤니티', 'community'],
  ['field', 'field'], ['pages_field', 'field'], ['현장조사', 'field'], ['현장 조사', 'field'],
]);

export const statisticsTabs = ['추천+설문', '방문', '일별 노출'];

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
  let coverageStart = null;
  let fieldStart = null;
  if (dateColumn < 0 || sourceColumn < 0) return { totals, coverageStart, fieldStart };

  for (const row of rows) {
    const day = recordDay(row[dateColumn]);
    if (!day || day > today) continue;
    if (!coverageStart || day < coverageStart) coverageStart = day;
    const id = aliases.get(String(row[sourceColumn] ?? '').trim().toLowerCase());
    if (!id || /^team/i.test(String(row[visitorColumn] ?? '').trim())) continue;
    if (id === 'field' && (!fieldStart || day < fieldStart)) fieldStart = day;
    const key = `${id}/${day}`;
    if (isExposure) {
      const cell = row[countColumn];
      const value = typeof cell === 'string' && cell.trim() ? Number(cell.replaceAll(',', '')) : cell;
      if (Number.isSafeInteger(value) && value >= 0) totals.set(key, value);
    } else {
      totals.set(key, (totals.get(key) || 0) + 1);
    }
  }
  return { totals, coverageStart, fieldStart };
}

export function dailyStatistics(tables, now, blog) {
  const today = seoul.format(now);
  const lastDay = Date.parse(today);
  const days = Array.from({ length: 14 }, (_, index) => isoDay(lastDay - (13 - index) * dayMs));
  const visits = readSeries(tables.get('방문'), '방문 시각', today);
  const actions = readSeries(tables.get('추천+설문'), '결과 본 시각', today);
  const impressions = readSeries(tables.get('일별 노출'), '날짜', today, true);
  for (const [day, count] of blog.rows) impressions.totals.set(`blog/${day}`, count);
  const fieldStart = [visits.fieldStart, actions.fieldStart].filter(Boolean).sort()[0];
  const series = (records, id, fill) => {
    const start = id === 'field' ? fieldStart : records.coverageStart;
    return days.map((day) => records.totals.get(`${id}/${day}`) ?? (fill && start && day >= start ? 0 : null));
  };
  return {
    days, updatedAt: now.toISOString(), blogSource: { status: blog.status, at: blog.at },
    channels: channels.map(({ id, label }) => ({
      id, label, impressions: series(impressions, id, false),
      visits: series(visits, id, true), actions: series(actions, id, true),
    })),
  };
}
