import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import test from 'node:test';
import { RESULT_SHEET, runDoPost, seoulDateTime } from '../lib/survey-gas.mjs';
import { createSurveyHandler } from '../api/survey.mjs';

const HEAD = ['응답 번호', '결과 본 시각', '동행', '관람 시간', '관심 주제', '유료 전시', '기준일', '추천 동선', '총 시간(분)', '추천 이유',
  '요금', '운영시간·입장 마감', '전시별 점수', '유입 경로', '결과까지 걸린 시간(초)', '사후 설문', '설문 낸 시각', '기대 부합(1~5)', '좋았던 점',
  '아쉬웠던 점', '기타 이유(직접 입력)', '친구 추천(1~5)', '설문까지 걸린 시간(초)', '다시 고름', '다시 고른 이유', '다시 고른 이유 기타(직접 입력)',
  '', '', '', '', '', '', '', '익명 ID'];
const tabs = [RESULT_SHEET, '방문', '방문 요약', '이벤트'];
const snap = (colA = ['응답 번호'], colP = ['사후 설문']) => ({ tabs, data: { [RESULT_SHEET]: { header: HEAD, colA, colP, maxColumns: 34 } } });
const vid = 'team0000000000000000';
const ask = { type: 'recommend', rid: 'abcd1234efgh', companion: '친구·커플', minutes: '2시간', topics: ['명화·그림'], paid: '유료도 OK', vid, src: 'test', seconds: 9 };
const at = new Date('2026-12-17T16:17:09+09:00');

test('날짜는 시트에 있는 줄과 같은 모양', () => {
  assert.equal(seoulDateTime(new Date('2026-12-17T16:17:09+09:00')), '2026. 12. 17 오후 4:17:09');
  assert.equal(seoulDateTime(new Date('2026-12-18T00:05:00+09:00')), '2026. 12. 18 오전 12:05:00');
  assert.equal(seoulDateTime(new Date('2026-12-18T09:05:00+09:00')), '2026. 12. 18 오전 9:05:00');
});

test('추천: Code.gs 결과 + 추천+설문 탭 한 줄 (34열, 익명 ID는 AH)', () => {
  const { body, ops } = runDoPost(JSON.stringify(ask), snap(), at);
  assert.equal(body.rid, 'abcd1234efgh');
  assert.ok(body.result.route.length >= 1);
  assert.equal(body.result.logged, true);
  assert.equal(ops.length, 1);
  assert.equal(ops[0].kind, 'append');
  const row = ops[0].values[0];
  assert.equal(row.length, 34);
  assert.deepEqual([row[0], row[2], row[3], row[13], row[14], row[15], row[33]], ['abcd1234efgh', '커플·친구', '120분', 'test', 9, '안 함', vid]);
});

test('같은 응답 번호는 한 번만, 숨은 칸이 차 있으면 아무것도 안 씀', () => {
  assert.equal(runDoPost(JSON.stringify(ask), snap(['응답 번호', 'abcd1234efgh']), at).ops.length, 0);
  assert.equal(runDoPost(JSON.stringify({ ...ask, hp: 'x' }), snap(), at).ops.length, 0);
  assert.equal(runDoPost(JSON.stringify({ type: 'run', fn: 'logVisit', page: 'vercel', vid, hp: 'x' }), snap(), at).ops.length, 0);
  assert.equal(runDoPost(JSON.stringify({ type: 'event', event: 'visit', vid, hp: 'x' }), snap(), at).ops.length, 0);
});

test('사후 설문·아쉬운 점은 같은 응답 번호 줄을 채움', () => {
  const s = snap(['응답 번호', 'x', 'abcd1234efgh'], ['사후 설문', '안 함', '안 함']);
  const sv = runDoPost(JSON.stringify({ ...ask, type: 'survey', expect: 5, why: ['고르는 시간이 줄었어요'], seconds2: 30 }), s, at).ops;
  assert.deepEqual(sv.map((o) => [o.kind, o.row, o.col]), [['update', 3, 16]]);
  assert.equal(sv[0].values[0][0], '완료');
  const done = snap(['응답 번호', 'abcd1234efgh'], ['사후 설문', '완료']);
  assert.equal(runDoPost(JSON.stringify({ ...ask, type: 'survey', expect: 5, why: ['고르는 시간이 줄었어요'] }), done, at).ops.length, 0);
  const rt = runDoPost(JSON.stringify({ ...ask, type: 'retry', why: ['머물 시간에 맞지 않아요'] }), s, at).ops;
  assert.deepEqual(rt.map((o) => [o.kind, o.row, o.col]), [['update', 1, 24], ['update', 3, 24]]);
});

test('방문·이벤트 기록', () => {
  const v = runDoPost(JSON.stringify({ type: 'run', fn: 'logVisit', page: 'vercel', src: 'insta', vid }), snap(), at).ops;
  assert.deepEqual(v.map((o) => [o.sheet, o.values[0].slice(1)]), [['방문', [vid, 'Vercel 페이지', 'insta']]]);
  const e = runDoPost(JSON.stringify({ type: 'event', event: 'start', vid, utm_source: 'Instagram' }), snap(), at).ops;
  assert.deepEqual(e.map((o) => [o.sheet, o.values[0].slice(1)]), [['이벤트', [vid, 'start', '', 'instagram', '', '', '']]]);
});

test('열쇠가 없으면 Apps Script로 그대로 넘김', async () => {
  const calls = [];
  const handler = createSurveyHandler({}, async (url, options) => { calls.push({ url, options }); return Response.json({ ok: 1 }); });
  const res = await handler(new Request('https://x/api/survey', { method: 'POST', body: '{"type":"posters"}' }));
  assert.deepEqual(await res.json(), { ok: 1 });
  assert.match(calls[0].url, /script\.google\.com\/macros\/s\/.+\/exec$/);
  assert.equal(calls[0].options.body, '{"type":"posters"}');
});

function keyedHandler(writeStatus = 200) {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const calls = [];
  const env = { SURVEY_SA_EMAIL: 'sa@test.iam.gserviceaccount.com', SURVEY_SA_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }), ADMIN_SPREADSHEET_ID: 'sheet_1' };
  const handler = createSurveyHandler(env, async (url, options = {}) => {
    const u = new URL(url); calls.push({ u, options });
    if (u.hostname === 'oauth2.googleapis.com') return Response.json({ access_token: 't', expires_in: 3600 });
    if (u.pathname.endsWith('/sheet_1')) return Response.json({ sheets: tabs.map((title) => ({ properties: { title, gridProperties: { columnCount: 34 } } })) });
    if (u.pathname.includes('values:batchGet')) return Response.json({ valueRanges: [{ values: [HEAD] }, { values: [['응답 번호']] }, { values: [['사후 설문']] }] });
    return Response.json({}, { status: writeStatus });
  }, () => at);
  return { handler, calls };
}

test('열쇠가 있으면 여기서 계산하고 시트에 바로 씀', async () => {
  const { handler, calls } = keyedHandler();
  const res = await handler(new Request('https://x/api/survey', { method: 'POST', body: JSON.stringify(ask) }));
  const body = await res.json();
  assert.equal(body.result.logged, true);
  const write = calls.find((c) => c.u.pathname.includes(':append'));
  assert.ok(write.u.pathname.includes(encodeURIComponent("'추천+설문'!A1")) || decodeURIComponent(write.u.pathname).includes("'추천+설문'!A1"));
  assert.equal(write.u.searchParams.get('valueInputOption'), 'USER_ENTERED');
  const row = JSON.parse(write.options.body).values[0];
  assert.equal(row[1], '2026. 12. 17 오후 4:17:09');
  assert.equal(calls.some((c) => c.u.hostname === 'script.google.com'), false);
});

test('시트 쓰기가 실패해도 추천은 보여 줌 (logged: false)', async () => {
  const { handler } = keyedHandler(500);
  const body = await (await handler(new Request('https://x/api/survey', { method: 'POST', body: JSON.stringify(ask) }))).json();
  assert.ok(body.result.route.length >= 1);
  assert.equal(body.result.logged, false);
});
