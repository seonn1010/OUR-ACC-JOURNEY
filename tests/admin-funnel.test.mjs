import assert from 'node:assert/strict';
import test from 'node:test';
import { instagramFunnel } from '../lib/admin-funnel.mjs';

const now = new Date('2026-12-09T03:00:00Z');
const counts = (data) => Object.fromEntries(data.steps.map(({ id, count }) => [id, count]));

test('today: only visits, results and survey answers are recorded', () => {
  const tables = new Map([
    ['방문', [['방문 시각', '페이지', '익명 ID', '유입 경로'],
      ['2026-12-08', 'vercel', 'v1', 'insta'], ['2026-12-08', 'vercel', 'v2', 'insta'],
      ['2026-12-09', 'vercel', 'v3', 'instagram'], ['2026-12-09', 'vercel', 'v1', 'pages'],
      ['2026-12-09', 'vercel', 'v4', 'blog'], ['2026-12-09', 'vercel', 'team1', 'insta'],
      ['2026-11-01', 'vercel', 'v5', 'insta']]],
    ['추천+설문', [['결과 본 시각', '유입 경로', '익명 ID', '기대에 맞았나요', '친구에게 권할 생각'],
      ['2026-12-08', 'insta', 'v1', 5, 5], ['2026-12-09', 'insta', 'v2', '', ''],
      ['2026-12-09', 'blog', 'v4', 4, 4], ['2026-12-09', 'insta', 'team1', 5, 5]]],
  ]);
  const data = instagramFunnel(tables, now, 14);
  assert.deepEqual(counts(data), {
    visit: 3, start: null, answer: null, submit: null, result: 2, survey_open: null, survey: 1, friend: 1,
  });
  assert.equal(data.questions, null);
  assert.equal(data.coverage.surveyColumn, '기대에 맞았나요');
  assert.equal(data.coverage.utmColumns, false);
  assert.deepEqual(data.campaigns.map(({ key }) => key), ['(UTM 기록 없음)']);
  assert.equal(data.insights.tab, false);
});

test('events, UTM and insights fill every step and group by post', () => {
  const tables = new Map([
    ['방문', [['방문 시각', '익명 ID', '유입 경로', 'utm_source', 'utm_medium', 'utm_campaign'],
      ['2026-12-09', 'v1', 'insta', 'instagram', 'story', 'walk_1209'],
      ['2026-12-09', 'v2', 'insta', 'instagram', 'social', 'walk_1209'],
      ['2026-12-09', 'v3', 'insta', 'instagram', 'dm', 'food_1210'],
      ['2026-12-09', 'v1', 'insta', 'instagram', 'social', 'food_1210']]],
    ['추천+설문', [['결과 본 시각', '유입 경로', '익명 ID', '기대', '친구'], ['2026-12-09', 'insta', 'v1', 4, 2]]],
    ['이벤트', [['시각', '익명 ID', '이벤트', '값'],
      ['2026-12-09', 'v1', 'start', ''], ['2026-12-09', 'v1', 'q_who', '가족'], ['2026-12-09', 'v1', 'submit', ''],
      ['2026-12-09', 'v1', 'card_next', ''], ['2026-12-09', 'v2', 'start', ''], ['2026-12-09', 'v2', 'q_paid', ''],
      ['2026-12-09', 'v3', 'start', ''], ['2026-12-09', 'v3', 'error', 'no_match'], ['2026-12-09', 'v9', 'start', '']]],
    ['인스타 인사이트', [['날짜', '게시물', '방식', '도달', '프로필 방문', '링크 탭'],
      ['2026-12-09', 'walk_1209', 'social', '1,200', 80, 30], ['2026-12-09', 'walk_1209', 'story', 300, '', 12],
      ['2026-12-01', 'old_post', 'social', 999, 9, 9]]],
  ]);
  const data = instagramFunnel(tables, now, 7);
  assert.deepEqual(counts(data), {
    visit: 3, start: 3, answer: 2, submit: 1, result: 1, survey_open: 1, survey: 1, friend: 0,
  });
  assert.deepEqual(data.insights, { reach: 1500, profile: 80, link: 42, tab: true });
  assert.deepEqual(data.questions.items.map(({ count }) => count), [1, 0, 0, 1]);
  assert.equal(data.questions.base, 3);
  assert.equal(data.resultActions.items.find(({ id }) => id === 'card_next').count, 1);
  assert.deepEqual(data.errors, [{ value: 'no_match', count: 1 }]);
  const walk = data.campaigns.find(({ key }) => key === 'walk_1209');
  assert.deepEqual([walk.steps[0], walk.steps[4], walk.reach, walk.link], [2, 1, 1500, 42]);
  assert.ok(!data.campaigns.some(({ key }) => key === 'old_post'));
  assert.deepEqual(data.mediums.map(({ key, steps }) => [key, steps[0]]), [['social', 1], ['story', 1], ['dm', 1]]);
});

test('admin API serves the funnel only to signed-in admins and checks the period', async () => {
  const { createAdminHandler } = await import('../api/admin.mjs');
  const origin = 'https://our-acc-journey.vercel.app';
  const email = 'owner@gmail.com';
  const handler = createAdminHandler({
    ADMIN_GOOGLE_EMAIL: email, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret',
    ADMIN_SESSION_KEY: Buffer.alloc(32, 7).toString('base64url'), ADMIN_SPREADSHEET_ID: 'sheet',
  }, async (input) => {
    const url = new URL(input);
    if (url.hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 't', expires_in: 3600 });
    if (url.hostname === 'openidconnect.googleapis.com') return Response.json({ email, email_verified: true, sub: 's' });
    if (url.pathname.endsWith('/values:batchGet')) {
      assert.deepEqual(url.searchParams.getAll('ranges'), ["'방문'", "'추천+설문'"]);
      return Response.json({ valueRanges: [
        { values: [['방문 시각', '익명 ID', '유입 경로'], ['2026-12-09', 'v1', 'insta']] },
        { values: [['결과 본 시각', '익명 ID', '유입 경로']] },
      ] });
    }
    return Response.json({ properties: { title: 'ACC' }, sheets: ['방문', '추천+설문', '일별 노출'].map((title, index) => ({
      properties: { title, sheetId: index, index, sheetType: 'GRID' } })) });
  }, () => now);
  const route = `${origin}/api/admin`;
  assert.equal((await handler(new Request(`${route}?action=funnel`))).status, 401);
  const begin = await handler(new Request(`${route}?action=login`));
  const state = new URL(begin.headers.get('location')).searchParams.get('state');
  const end = await handler(new Request(`${route}?code=c&state=${state}`, { headers: { cookie: begin.headers.getSetCookie()[0].split(';')[0] } }));
  const cookie = end.headers.getSetCookie().find((value) => value.startsWith('__Host-oaj-admin=')).split(';')[0];
  assert.equal((await handler(new Request(`${route}?action=funnel&days=3`, { headers: { cookie } }))).status, 400);
  const response = await handler(new Request(`${route}?action=funnel&days=30`, { headers: { cookie } }));
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /no-store/);
  const data = await response.json();
  assert.equal(data.steps[0].count, 1);
  assert.equal(data.range.days, 30);
});

test('UTM written by Api.gs events is used when the visit tab has none', () => {
  const tables = new Map([
    ['방문', [['방문 시각', '익명 ID', '유입 경로'], ['2026-12-09', 'v1', 'insta'], ['2026-12-09', 'v2', 'pages'],
      ['2026-12-09', 'v3', 'pages']]],
    ['추천+설문', [['결과 본 시각', '익명 ID', '유입 경로']]],
    ['이벤트', [['시각', '익명 ID', '이벤트', '값', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content'],
      ['2026-12-09', 'v1', 'start', '', 'instagram', 'social', 'walk_1209', ''],
      ['2026-12-09', 'v1', 'visit', '', 'instagram', 'story', 'walk_1209', ''],
      ['2026-12-09', 'v2', 'visit', '', 'instagram', 'dm', 'walk_1209', ''],
      ['2026-12-09', 'v3', 'visit', '', '', '', '', '']]],
  ]);
  const data = instagramFunnel(tables, now, 7);
  assert.deepEqual(counts(data).visit, 2);
  assert.equal(counts(data).start, 1);
  assert.deepEqual(data.campaigns.map(({ key, steps }) => [key, steps[0]]), [['walk_1209', 2]]);
  assert.deepEqual(data.mediums.map(({ key }) => key).sort(), ['dm', 'social']);
  assert.equal(data.coverage.utmFrom, '2026-12-09');
});
