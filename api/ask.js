// [시안] AI 추천 이유 한 줄 — Gemini 호출 서버 함수 (지시문: ADS_team4/정선아/ai/my-feature.md)
// 아직 서비스 화면(index.html)에 연결하지 않았다. 시안 화면은 /ai-demo/
//
// 요청: POST /api/ask  { exhibition: "전시명", who, minutes, topics: [], paid }
//   → 브라우저는 고른 조건과 전시 이름만 보낸다. 후기·숫자는 서버가 ai-demo/reason-data.json에서 꺼낸다
//     (화면에서 아무 글이나 보내 Gemini 키를 쓰게 만들 수 없게)
// 응답: { reason, evidence, source_ids }  또는  { fallback: true, why }
//   fallback이면 화면은 지금처럼 js/reasons.js 고정 문장을 보여 준다
//
// 환경 변수: GEMINI_API_KEY (필수, 코드·화면에 적지 않는다), GEMINI_MODEL (선택)
const DATA = require('../ai-demo/reason-data.json');

// 2026-12-15 확인: gemini-2.5-flash는 새 사용자에게 막힘(404). gemini-3.5-flash는 무료 하루 20번이라
// 매번 부르기엔 모자람 → flash-lite (같은 8개 조합 8/8 통과, 1~4초). 바꾸려면 GEMINI_MODEL 환경 변수
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const WHO = { '혼자': '혼자', '커플·친구': '친구·커플', '가족': '가족' };
const TOPICS = ['명화·그림', '체험', '미디어·사운드', '역사·문화', '포토존·인증'];
const PAID = { '괜찮음': '괜찮음', '무료만': '무료만' };
const BANNED = ['최고의', '꼭 봐야', '인생 전시', '초보'];

// 지시문 1(역할) · 3(답의 형식) · 4(하지 말 것)
const SYSTEM = `너는 광주 ACC(국립아시아문화전당)에 처음 오는 사람에게 전시를 소개하는 안내자다.
이 사람은 야구·공연·여행 같은 다른 일로 광주에 당일치기로 왔고, 일정 사이에 1~2시간이 비어 있다.
너의 일은 이 사람이 고른 조건에 이 전시가 왜 맞는지를, 다녀간 사람들의 후기를 근거로 한 줄로 알려 주는 것이다.
홍보 문구를 쓰는 게 아니라, 후기에 적힌 사실을 이 사람의 상황에 맞게 골라 주는 것이다.

[넘겨 주는 자료] ① 사용자가 고른 조건 ② 전시 정보 ③ 후기 요약(번호, 좋은 점, 아쉬운 점) ④ 후기 집계 숫자

[답의 형식] 아래 JSON 하나만 답한다. 설명이나 인사말은 붙이지 않는다.
{"reason": "큰 글씨 한 줄", "evidence": "작은 글씨 근거 한 줄", "source_ids": [번호]}
- reason: 띄어쓰기 포함 40자 안쪽 한 문장. 사용자 조건 중 하나 이상(누구와, 머물 시간, 관심사)을 문장에 넣는다
- reason 끝: "○○ 전시예요"처럼 이름씨(명사) + "예요/이에요"로 끝낸다. "좋아요", "있어요", "돼요"로 끝내지 않는다. 마침표는 붙이지 않는다
- reason 길이: 40자를 넘길 것 같으면 꾸미는 말을 빼고 조건 하나와 후기 사실 하나만 남긴다
- 좋은 예: "혼자 1시간, 원화 앞에서 천천히 머물기 좋은 전시예요"
- 나쁜 예: "친구와 포토존에서 사진 찍기 좋아요"(끝이 "좋아요"), "혼자 1시간 동안 인도 여성들의 삶과 문화가 담긴 전통 회화를 둘러보기 좋은 전시예요"(40자 넘음)
- evidence: ④번 숫자를 그대로 쓴다. 형식: "후기 N개 중 M개가 ○○ 이야기를 했어요"
- source_ids: reason의 근거가 된 ③번 후기의 번호 1~2개
- 근거가 부족하면 reason에 "fallback"만 적는다

[하지 말 것]
- ③번 후기 요약에 없는 표현과 사실을 만들지 않는다. (예: 후기에 "색감"이 없으면 "색감이 강렬해요"라고 쓰지 않는다)
- ④번 숫자를 바꾸거나 반올림하거나 새로 계산하지 않는다. 키워드가 나온 글의 수를 "좋았다", "만족했다"는 사람 수로 바꿔 쓰지 않는다.
- 다른 전시의 후기를 섞지 않는다. 이 전시 후기가 없으면 "fallback"을 답한다.
- 아쉬운 점을 감추려고 사실과 다르게 쓰지 않는다. 사용자 조건과 정면으로 부딪히는 아쉬운 점(예: 1시간인데 "오래 걸린다"는 후기가 많음)이 있으면 "fallback"을 답한다.
- "최고의", "꼭 봐야 할", "인생 전시" 같은 과장된 말과 이모지를 쓰지 않는다.
- 미술 전문용어를 풀지 않고 쓰지 않는다.
- 사용자를 "미술 초보"처럼 단정해서 부르지 않는다.
- JSON 밖에 다른 글을 쓰지 않는다.`;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

// 브라우저가 보낸 조건을 정해진 값만 남기고 걸러 낸다
function readInput(body) {
  if (!body || typeof body !== 'object') return null;
  const ex = DATA.exhibitions[body.exhibition];
  const who = WHO[body.who];
  const minutes = Number(body.minutes);
  const topics = Array.isArray(body.topics) ? [...new Set(body.topics)].filter((t) => TOPICS.includes(t)) : [];
  const paid = PAID[body.paid];
  if (!ex || !who || ![60, 120].includes(minutes) || topics.length > 2 || !paid) return null;
  return { name: body.exhibition, ex, who: body.who, whoLabel: who, minutes, topics, paid };
}

// ④ 고른 관심사(고른 순서) → 없으면 동행
function pickCount(input) {
  for (const key of input.topics.length ? input.topics : [input.who]) {
    if (input.ex.counts[key]) return { key, ...input.ex.counts[key] };
  }
  return null;
}

function buildPrompt(input, count) {
  const evidence = `후기 ${count.total}개 중 ${count.hit}개가 ${count.about} 이야기를 했어요`;
  return {
    evidence,
    text: JSON.stringify({
      '① 사용자가 고른 조건': {
        '누구와': input.whoLabel, '머물 시간': `${input.minutes / 60}시간`,
        '관심사': input.topics.length ? input.topics : '고르지 않음', '유료 전시': input.paid,
      },
      '② 전시 정보': input.ex.info || { name: input.name, '나머지': '확인 못 함' },
      '③ 후기 요약': input.ex.reviews.map((r) => ({ '번호': r.id, '좋은 점': r.good || '없음', '아쉬운 점': r.bad || '없음' })),
      '④ 후기 집계 숫자': { '전체 후기 수': count.total, [`${count.about} 이야기가 나온 후기 수`]: count.hit, '그대로 쓸 문장': evidence },
    }, null, 1),
  };
}

// 지시문 3·4를 서버에서 한 번 더 확인한다. 하나라도 어기면 fallback
function check(answer, input, evidence) {
  if (!answer || typeof answer !== 'object') return 'not_json';
  const { reason, source_ids: ids } = answer;
  if (reason === 'fallback') return 'model_fallback';
  if (typeof reason !== 'string' || !reason.trim()) return 'no_reason';
  if ([...reason].length > 40) return 'too_long';
  // 지시문은 "~예요". 받침 뒤에는 "~이에요"가 맞춤법이라 둘 다 받는다
  if (!/(예요|에요)\.?$/.test(reason.trim())) return 'not_yeyo';
  if (/\p{Extended_Pictographic}/u.test(reason)) return 'emoji';
  if (BANNED.some((w) => reason.includes(w))) return 'banned_word';
  const conditions = [...input.whoLabel.split('·'), '아이', '둘이', `${input.minutes / 60}시간`, ...input.topics.flatMap((t) => t.split('·'))];
  if (!conditions.some((w) => reason.includes(w))) return 'no_condition';
  if (String(answer.evidence || '').replace(/\*\*/g, '').trim() !== evidence) return 'evidence_changed';
  const known = new Set(input.ex.reviews.map((r) => r.id));
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > 2 || !ids.every((id) => known.has(id))) return 'bad_source';
  return '';
}

function createAskHandler(env = process.env, fetchImpl = fetch) {
  return async function POST(request) {
    if (request.method !== 'POST') return json({ error: 'method' }, 405);
    const raw = await request.text();
    if (raw.length > 2000) return json({ error: 'too_large' }, 413);
    let body;
    try { body = JSON.parse(raw); } catch { return json({ error: 'bad_json' }, 400); }
    const input = readInput(body);
    if (!input) return json({ error: 'bad_input' }, 400);

    // 근거가 없으면 Gemini를 부르지 않는다
    const count = pickCount(input);
    if (!count) return json({ fallback: true, why: 'no_count' });
    if (!input.ex.reviews.length) return json({ fallback: true, why: 'no_reviews' });

    const key = env.GEMINI_API_KEY;
    if (!key) return json({ fallback: true, why: 'no_key' });
    const model = /^[\w.-]+$/.test(env.GEMINI_MODEL || '') ? env.GEMINI_MODEL : DEFAULT_MODEL;
    const prompt = buildPrompt(input, count);

    let answer;
    try {
      const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM }] },
          contents: [{ role: 'user', parts: [{ text: prompt.text }] }],
          // 3.x 모델은 답하기 전에 '생각'에 토큰을 먼저 쓴다. 300이면 생각만 하다 답이 잘렸다 (2026-12-15 확인)
          generationConfig: {
            temperature: 0.3, maxOutputTokens: 2048, responseMimeType: 'application/json',
            thinkingConfig: { thinkingLevel: 'low' },
          },
        }),
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) return json({ fallback: true, why: `gemini_${res.status}` });
      const data = await res.json();
      const cand = data?.candidates?.[0];
      if (cand?.finishReason && cand.finishReason !== 'STOP') return json({ fallback: true, why: `gemini_${cand.finishReason.toLowerCase()}` });
      const text = cand?.content?.parts?.filter((p) => !p.thought).map((p) => p.text || '').join('') || '';
      answer = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
    } catch (error) {
      return json({ fallback: true, why: error?.name === 'TimeoutError' ? 'gemini_timeout' : 'gemini_error' });
    }
    const why = check(answer, input, prompt.evidence);
    // draft: 막힌 AI 답 (시안 화면에서 왜 막혔는지 보려고. 서비스에 붙일 때는 빼도 된다)
    if (why) return json({ fallback: true, why, ...(why === 'model_fallback' ? {} : { draft: answer }) });
    return json({ reason: answer.reason.trim(), evidence: prompt.evidence, source_ids: answer.source_ids, model });
  };
}

const handler = createAskHandler();

// Vercel용: 이 저장소엔 package.json이 없어 .js가 CommonJS로 읽힌다.
// CommonJS에서 확실히 되는 (req, res) 함수를 기본으로 내보내고, 안에서 위 handler(Request → Response)를 부른다
async function vercel(req, res) {
  let body;
  if (req.method === 'POST') {
    if (typeof req.body === 'string') body = req.body;
    else if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) body = JSON.stringify(req.body);
    else if (Buffer.isBuffer(req.body)) body = req.body.toString('utf8');
    else { const chunks = []; for await (const c of req) chunks.push(c); body = Buffer.concat(chunks).toString('utf8'); }
  }
  const out = await handler(new Request(`https://local${req.url || '/api/ask'}`, { method: req.method, body }));
  res.statusCode = out.status;
  out.headers.forEach((v, k) => res.setHeader(k, v));
  res.end(await out.text());
}

module.exports = vercel;
module.exports.POST = handler;
module.exports.createAskHandler = createAskHandler;
module.exports.check = check;
module.exports.pickCount = pickCount;
