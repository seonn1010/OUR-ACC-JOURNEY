// AI 추천 이유 시안용 자료 만들기 (지시문: ADS_team4/정선아/ai/my-feature.md)
// 팀 저장소의 CSV 두 개 + js/reasons.js의 후기 숫자를 모아 ai-demo/reason-data.json 하나로 만든다.
// 실행: node ai-demo/build-data.mjs [팀 저장소 경로, 기본 D:/ADS_team4]
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const team = process.argv[2] || 'D:/ADS_team4';
const here = (p) => fileURLToPath(new URL(p, import.meta.url));

function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim()));
  return body.map((r) => Object.fromEntries(head.map((h, k) => [h.trim(), (r[k] || '').trim()])));
}

// ④ 후기 집계 숫자: js/reasons.js(= recommend-reason-examples.md)에 손으로 적어 둔 값
const sandbox = { window: {} };
vm.runInNewContext(readFileSync(here('../js/reasons.js'), 'utf8'), sandbox);
const REASONS = sandbox.window.REASONS;
// 지시문 형식("후기 N개 중 M개가 ○○ 이야기를 했어요")에 맞는 숫자만 넘긴다. 그 밖의 문장은 숫자 없음 → fallback
const COUNT = /^후기 (\d+)개 중 \*\*(\d+)개\*\*가 (.+?) 이야기를 했어요$/;

const exhibitions = parseCsv(readFileSync(`${team}/정선아/exhibition-list.csv`, 'utf8'));
const reviews = parseCsv(readFileSync(`${team}/박대식/blog-output.csv`, 'utf8'));

const out = {};
for (const [name, table] of Object.entries(REASONS)) {
  const info = exhibitions.find((e) => e['전시명'].startsWith(name)) || exhibitions.find((e) => e['전시명'].includes(name));
  const own = reviews
    .filter((r) => r['전시명'] === name)
    .map((r) => ({ id: Number(r['번호']), good: r['좋은 점 한 문장 요약'], bad: r['아쉬운 점 한 문장 요약'] }))
    .filter((r) => r.good || r.bad);
  const counts = {};
  for (const [key, v] of Object.entries(table)) {
    const m = COUNT.exec(v.ev || '');
    if (m) counts[key] = { total: Number(m[1]), hit: Number(m[2]), about: m[3] };
  }
  // 화면이 fallback일 때 보여 줄 고정 문장 (지금 서비스 문장 그대로)
  const fixed = Object.fromEntries(Object.entries(table).map(([k, v]) => [k, { head: v.head, ev: v.ev || '' }]));
  out[name] = {
    info: info ? {
      name: info['전시명'], period: info['기간'], hours: info['시간'], place: info['장소(관)'],
      fee: info['유료/무료'], minutes: info['예상 소요 시간(분, 추정)'] || '확인 못 함', intro: info['한줄소개'],
    } : null,
    reviews: own, counts, fixed,
  };
}

writeFileSync(here('./reason-data.json'), JSON.stringify({
  built: new Date().toISOString().slice(0, 10),
  sources: ['정선아/exhibition-list.csv', '박대식/blog-output.csv', 'js/reasons.js (recommend-reason-examples.md)'],
  exhibitions: out,
}, null, 1));
for (const [k, v] of Object.entries(out)) {
  console.log(`${k}: 전시정보 ${v.info ? '있음' : '없음'}, 후기 ${v.reviews.length}개, 숫자 ${Object.keys(v.counts).join('/') || '없음'}`);
}
