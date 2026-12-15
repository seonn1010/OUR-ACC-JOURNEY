// [시안] api/ask.js — 가짜 Gemini 응답으로 지시문 규칙(답의 형식 · 하지 말 것) 확인
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const { createAskHandler } = createRequire(import.meta.url)('../api/ask.js');
const env = { GEMINI_API_KEY: 'test-key' };
const base = { exhibition: '인상파, 찬란한 순간들', who: '혼자', minutes: 60, topics: ['명화·그림'], paid: '괜찮음' };
const EVIDENCE = '후기 232개 중 128개가 원화 이야기를 했어요';

function gemini(answer, status = 200) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] }), { status });
  };
  return { calls, fetchImpl };
}
async function ask(body, answer, e = env) {
  const g = gemini(answer);
  const res = await createAskHandler(e, g.fetchImpl)(new Request('http://localhost/api/ask', { method: 'POST', body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json(), calls: g.calls };
}

test('규칙을 지킨 답은 그대로 내보내고, 키는 헤더로만 보낸다', async () => {
  const r = await ask(base, { reason: '혼자 1시간, 원화 앞에서 천천히 머물기 좋은 전시예요', evidence: EVIDENCE, source_ids: [2] });
  assert.equal(r.status, 200);
  assert.equal(r.body.reason, '혼자 1시간, 원화 앞에서 천천히 머물기 좋은 전시예요');
  assert.equal(r.body.evidence, EVIDENCE);
  assert.equal(r.calls[0].init.headers['x-goog-api-key'], 'test-key');
  assert.ok(!r.calls[0].url.includes('test-key'));
  const sent = JSON.parse(r.calls[0].init.body).contents[0].parts[0].text;
  assert.ok(sent.includes('"번호": 2') && sent.includes(EVIDENCE));
  assert.ok(!sent.includes('길 위의 노마드'), '다른 전시 후기를 섞지 않는다');
});

test('규칙을 어긴 답은 fallback', async () => {
  const cases = [
    [{ reason: 'fallback' }, 'model_fallback'],
    [{ reason: '혼자 보기 좋은 최고의 전시예요', evidence: EVIDENCE, source_ids: [2] }, 'banned_word'],
    [{ reason: '혼자 1시간 보기 좋아요', evidence: EVIDENCE, source_ids: [2] }, 'not_yeyo'],
    [{ reason: '원화 앞에서 천천히 머물기 좋은 전시예요', evidence: EVIDENCE, source_ids: [2] }, 'no_condition'],
    [{ reason: '혼자 1시간 보기 좋은 전시예요', evidence: '후기 232개 중 55%가 만족했어요', source_ids: [2] }, 'evidence_changed'],
    [{ reason: '혼자 1시간 보기 좋은 전시예요', evidence: EVIDENCE, source_ids: [99999] }, 'bad_source'],
    [{ reason: '혼자 1시간 동안 원화 앞에서 아주 천천히 오래오래 머물며 빛을 새롭게 보기 좋은 전시예요', evidence: EVIDENCE, source_ids: [2] }, 'too_long'],
  ];
  for (const [answer, why] of cases) {
    const r = await ask(base, answer);
    assert.equal(r.body.fallback, true, why);
    assert.equal(r.body.why, why);
    assert.equal(r.body.reason, undefined, '막힌 문장은 reason 칸으로 나가지 않는다');
  }
  const ok = await ask(base, { reason: '혼자 1시간, 원화 앞에서 머물기 좋은 그림이에요', evidence: EVIDENCE, source_ids: [2] });
  assert.equal(ok.body.reason, '혼자 1시간, 원화 앞에서 머물기 좋은 그림이에요', '"~이에요"도 받는다');
});

test('근거 숫자가 없거나 키가 없으면 Gemini를 부르지 않는다', async () => {
  const noCount = await ask({ ...base, topics: ['미디어·사운드'], who: '가족' }, {});
  assert.deepEqual(noCount.body, { fallback: true, why: 'no_count' });
  assert.equal(noCount.calls.length, 0);
  const noKey = await ask(base, {}, {});
  assert.deepEqual(noKey.body, { fallback: true, why: 'no_key' });
  assert.equal(noKey.calls.length, 0);
});

test('정해진 값 밖의 입력은 거절', async () => {
  for (const bad of [{ ...base, exhibition: '없는 전시' }, { ...base, minutes: 30 }, { ...base, who: '<script>' }, { ...base, topics: ['체험', '명화·그림', '역사·문화'] }]) {
    assert.equal((await ask(bad, {})).status, 400);
  }
  const get = await createAskHandler(env, gemini({}).fetchImpl)(new Request('http://localhost/api/ask'));
  assert.equal(get.status, 405);
});
