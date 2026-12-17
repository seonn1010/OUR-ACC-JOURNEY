import assert from 'node:assert/strict';
import test from 'node:test';
import { surveyDashboard } from '../lib/admin-survey.mjs';

const now = new Date('2026-12-09T03:00:00Z');
// 팀 Code.gs HEADERS 순서 + 익명 ID
const headers = ['응답 번호', '결과 본 시각', '동행', '관람 시간', '관심 주제', '유료 전시', '기준일', '추천 동선',
  '총 시간(분)', '추천 이유', '요금', '운영시간·입장 마감', '전시별 점수', '유입 경로', '결과까지 걸린 시간(초)',
  '사후 설문', '설문 낸 시각', '기대 부합(1~5)', '좋았던 점', '아쉬웠던 점', '기타 이유(직접 입력)', '친구 추천(1~5)',
  '설문까지 걸린 시간(초)', '다시 고름', '다시 고른 이유', '다시 고른 이유 기타(직접 입력)', '익명 ID'];
function line(values) {
  const row = Array(headers.length).fill('');
  for (const [name, value] of Object.entries(values)) row[headers.indexOf(name)] = value;
  return row;
}
const route = (...names) => names.map((name) => `${name} (아시아문화박물관, 60분)`).join(' → ');

test('survey dashboard counts inputs, satisfaction, reasons and free text', () => {
  const rows = [
    line({ '결과 본 시각': '2026-12-08 10:00', '유입 경로': 'blog', 동행: '친구와', '관람 시간': '60분', '관심 주제': '체험, 명화·그림', '유료 전시': '괜찮음',
      '추천 동선': route('모네', '몽골'), '사후 설문': '완료', '설문 낸 시각': '2026-12-08 10:05', '기대 부합(1~5)': 5,
      '좋았던 점': '내 취향에 맞는 전시가 나왔어요\n기타 (직접 입력)', '기타 이유(직접 입력)': '동선이 편했어요', '익명 ID': 'v1' }),
    line({ '결과 본 시각': '2026-12-09 11:00', '유입 경로': 'insta', 동행: '혼자', '관람 시간': '120분', '관심 주제': '', '유료 전시': '무료만',
      '추천 동선': route('몽골'), '사후 설문': '완료', '설문 낸 시각': '2026-12-09 11:03', '기대 부합(1~5)': 2,
      '아쉬웠던 점': '머물 시간에 맞지 않아요', '익명 ID': 'v2' }),
    line({ '결과 본 시각': '2026-12-09 12:00', '유입 경로': 'pages_field', 동행: '친구와', '관람 시간': '60분', '관심 주제': '체험', '유료 전시': '괜찮음',
      '추천 동선': route('모네'), '사후 설문': '안 함', '다시 고름': '다시 고름', '다시 고른 이유': '기타 (직접 입력)',
      '다시 고른 이유 기타(직접 입력)': '아이랑 갈 곳이 필요해요', '익명 ID': 'v3' }),
    line({ '결과 본 시각': '2026-12-09 13:00', '유입 경로': 'blog', 동행: '혼자', '사후 설문': '완료', '기대 부합(1~5)': 1, '익명 ID': 'team1' }),
    line({ '결과 본 시각': '2026-11-01 13:00', '유입 경로': 'insta', 동행: '혼자', '사후 설문': '완료', '기대 부합(1~5)': 4, '익명 ID': 'v9' }),
    line({ '결과 본 시각': '2026-12-09 14:00', '유입 경로': '직접', 동행: '혼자', '사후 설문': '완료', '기대 부합(1~5)': 5, '익명 ID': 'v10' }),
    line({ '결과 본 시각': '2026-12-09 15:00', '유입 경로': 'community', 동행: '혼자', '익명 ID': 'v11' }),
  ];
  const data = surveyDashboard(new Map([['추천+설문', [headers, ...rows]]]), now, 14);
  assert.deepEqual(data.missing, []);
  assert.deepEqual(data.kpis, { uses: 3, surveys: 2, scored: 2, positive: 1, retries: 1 });
  assert.deepEqual(data.channels.map(({ id, count }) => [id, count]), [['blog', 1], ['insta', 1], ['field', 1], ['friends', 0]]);
  assert.equal(data.excluded, 2);
  const group = (id) => data.inputs.find((item) => item.id === id);
  assert.deepEqual(group('companion').items.map(({ label, count }) => [label, count]), [['친구와', 2], ['혼자', 1]]);
  assert.equal(group('topics').multi, true);
  assert.deepEqual(group('topics').items.map(({ label, count }) => [label, count]), [['체험', 2], ['고르지 않음', 1], ['명화·그림', 1]]);
  assert.deepEqual(group('top').items.map(({ label, count }) => [label, count]), [['모네', 2], ['몽골', 1]]);
  assert.equal(group('route').items[0].label, '모네');
  assert.deepEqual(data.good.items.map(({ label, count }) => [label, count]), [['기타 (직접 입력)', 1], ['내 취향에 맞는 전시가 나왔어요', 1]]);
  assert.deepEqual(data.bad, { base: 1, items: [{ label: '머물 시간에 맞지 않아요', count: 1, share: 1 }] });
  assert.deepEqual(data.feedback.map(({ kind, text, day, route: course }) => [kind, text, day, course]), [
    ['retry', '아이랑 갈 곳이 필요해요', '2026-12-09', ['모네']],
    ['good', '동선이 편했어요', '2026-12-08', ['모네', '몽골']],
  ]);
  assert.equal(surveyDashboard(new Map([['추천+설문', [headers, ...rows]]]), now, 0).kpis.uses, 4);
});

test('a missing tab or column is reported instead of guessed', () => {
  const data = surveyDashboard(new Map(), now, 0);
  assert.deepEqual(data.missing, ["'추천+설문' 탭"]);
  assert.equal(data.kpis.uses, 0);
  const partial = surveyDashboard(new Map([['추천+설문', [['결과 본 시각', '동행'], ['2026-12-09', '혼자']]]]), now, 0);
  assert.ok(partial.missing.includes("'사후 설문' 열"));
  assert.equal(partial.inputs.find(({ id }) => id === 'minutes').missing, true);
});

test('admin API serves the survey dashboard and remembers the dashboard view through login', async () => {
  const { createAdminHandler } = await import('../api/admin.mjs');
  const origin = 'https://our-acc-journey.vercel.app';
  const email = 'owner@gmail.com';
  const handler = createAdminHandler({
    ADMIN_GOOGLE_EMAIL: email, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret',
    ADMIN_SESSION_KEY: Buffer.alloc(32, 9).toString('base64url'), ADMIN_SPREADSHEET_ID: 'sheet',
  }, async (input) => {
    const url = new URL(input);
    if (url.hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 't', expires_in: 3600 });
    if (url.hostname === 'openidconnect.googleapis.com') return Response.json({ email, email_verified: true, sub: 's' });
    if (url.pathname.endsWith('/values:batchGet')) {
      assert.deepEqual(url.searchParams.getAll('ranges'), ["'추천+설문'"]);
      return Response.json({ valueRanges: [{ values: [headers, line({ '결과 본 시각': '2026-12-09', '유입 경로': 'insta', 동행: '혼자', '익명 ID': 'v1' })] }] });
    }
    return Response.json({ properties: { title: 'ACC' }, sheets: [{ properties: { title: '추천+설문', sheetId: 0, index: 0, sheetType: 'GRID' } }] });
  }, () => now);
  const route = `${origin}/api/admin`;
  assert.equal((await handler(new Request(`${route}?action=survey`))).status, 401);
  const begin = await handler(new Request(`${route}?action=login&view=dashboard`));
  const flow = begin.headers.getSetCookie()[0].split(';')[0];
  const state = new URL(begin.headers.get('location')).searchParams.get('state');
  const bad = await handler(new Request(`${route}?code=c&state=wrong`, { headers: { cookie: flow } }));
  assert.equal(bad.headers.get('location'), '/admin?view=dashboard&error=signin');
  const end = await handler(new Request(`${route}?code=c&state=${state}`, { headers: { cookie: flow } }));
  assert.equal(end.headers.get('location'), '/admin?view=dashboard');
  const cookie = end.headers.getSetCookie().find((value) => value.startsWith('__Host-oaj-admin=')).split(';')[0];
  assert.equal((await handler(new Request(`${route}?action=survey&days=3`, { headers: { cookie } }))).status, 400);
  const response = await handler(new Request(`${route}?action=survey&days=0`, { headers: { cookie } }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).kpis.uses, 1);
  // 다른 화면 값은 무시하고 기본 화면으로
  const other = await handler(new Request(`${route}?action=login&view=records`));
  const otherState = new URL(other.headers.get('location')).searchParams.get('state');
  const otherEnd = await handler(new Request(`${route}?code=c&state=${otherState}`, { headers: { cookie: other.headers.getSetCookie()[0].split(';')[0] } }));
  assert.equal(otherEnd.headers.get('location'), '/admin');
});

test('survey dashboard counts friend links as their own channel', () => {
  const rows = [
    line({ '결과 본 시각': '2026-12-09 10:00', '유입 경로': 'friends', 동행: '커플·친구', '익명 ID': 'f1' }),
    line({ '결과 본 시각': '2026-12-09 11:00', '유입 경로': 'friend', 동행: '혼자', '익명 ID': 'f2' }),
    line({ '결과 본 시각': '2026-12-09 12:00', '유입 경로': 'blog', 동행: '가족', '익명 ID': 'f3' }),
  ];
  const data = surveyDashboard(new Map([['추천+설문', [headers, ...rows]]]), now, 14);
  assert.equal(data.kpis.uses, 3);
  assert.deepEqual(data.channels.map(({ id, count }) => [id, count]), [['blog', 1], ['insta', 0], ['field', 0], ['friends', 2]]);
  assert.equal(data.excluded, 0);
});
