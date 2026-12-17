// 팀 페이지 서버 함수 /api/survey (2026-12-17). 받는 값·돌려주는 값은 Apps Script 웹 앱(doPost)과 같다.
//  - 서비스 계정 열쇠가 Vercel 환경변수에 있으면: Code.gs·Api.gs를 여기서 그대로 돌리고 응답 시트에 직접 쓴다
//  - 열쇠가 없으면: 지금 쓰는 Apps Script 웹 앱으로 그대로 넘긴다 (화면·기록 모두 지금과 똑같음)
// 환경변수: SURVEY_SA_EMAIL, SURVEY_SA_KEY(서비스 계정 JSON의 private_key, 또는 그 Base64),
//          SURVEY_SPREADSHEET_ID(없으면 ADMIN_SPREADSHEET_ID), SURVEY_FALLBACK_URL(없으면 아래 주소)
import { createSign } from 'node:crypto';
import { RESULT_SHEET, cellValue, colLetter, needsResultSheet, runDoPost } from '../lib/survey-gas.mjs';

const FALLBACK = 'https://script.google.com/macros/s/AKfycbxOfJDg2Bqsbnnb0zlNJxplrzdTw4ooe4LduVvCXFETbj1B6h-Y_A3a6CiBaRwFLEid/exec';
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets/';
const MAX_BODY = 20000;

function settings(env) {
  let key = env.SURVEY_SA_KEY || '';
  if (key && !key.includes('BEGIN')) { try { key = Buffer.from(key, 'base64').toString('utf8'); } catch { key = ''; } }
  key = key.replace(/\\n/g, '\n');
  const sheet = env.SURVEY_SPREADSHEET_ID || env.ADMIN_SPREADSHEET_ID || '';
  const ready = Boolean(env.SURVEY_SA_EMAIL && key.includes('PRIVATE KEY') && /^[\w-]+$/.test(sheet));
  return { ready, email: env.SURVEY_SA_EMAIL, key, sheet, fallback: env.SURVEY_FALLBACK_URL || FALLBACK };
}

const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });

// 서비스 계정으로 Google 토큰 받기 (1시간짜리, 함수가 살아 있는 동안 다시 씀)
let tokenCache = null;
async function accessToken(cfg, fetchUpstream) {
  if (tokenCache && tokenCache.email === cfg.email && tokenCache.expires > Date.now() + 60000) return tokenCache.token;
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const unsigned = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({
    iss: cfg.email, scope: 'https://www.googleapis.com/auth/spreadsheets',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const signature = createSign('RSA-SHA256').update(unsigned).sign(cfg.key, 'base64url');
  const res = await fetchUpstream('https://oauth2.googleapis.com/token', { method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: unsigned + '.' + signature }) });
  if (!res.ok) throw new Error('google token ' + res.status);
  const data = await res.json();
  tokenCache = { email: cfg.email, token: data.access_token, expires: Date.now() + (data.expires_in || 3600) * 1000 };
  return tokenCache.token;
}

const q = (name) => `'${name.replace(/'/g, "''")}'`;

// 요청 전에 읽어 둘 것: 탭 이름, 그리고 '추천+설문'의 머리글·A열(응답 번호)·P열(사후 설문)
async function snapshot(cfg, token, fetchUpstream, full) {
  const auth = { headers: { Authorization: `Bearer ${token}` } };
  const meta = await fetchUpstream(`${SHEETS}${cfg.sheet}?fields=sheets.properties(title,gridProperties)`, auth);
  if (!meta.ok) throw new Error('sheet meta ' + meta.status);
  const sheets = (await meta.json()).sheets.map((s) => s.properties);
  const snap = { tabs: sheets.map((s) => s.title), data: {} };
  for (const s of sheets) snap.data[s.title] = { maxColumns: s.gridProperties?.columnCount || 0 };
  if (full && snap.tabs.includes(RESULT_SHEET)) {
    const ranges = ['1:1', 'A:A', 'P:P'].map((r) => `ranges=${encodeURIComponent(q(RESULT_SHEET) + '!' + r)}`).join('&');
    const res = await fetchUpstream(`${SHEETS}${cfg.sheet}/values:batchGet?${ranges}&valueRenderOption=FORMATTED_VALUE`, auth);
    if (!res.ok) throw new Error('sheet read ' + res.status);
    const [h, a, p] = (await res.json()).valueRanges.map((v) => v.values || []);
    const d = snap.data[RESULT_SHEET];
    d.header = h[0] || []; d.colA = a.map((r) => r[0] ?? ''); d.colP = p.map((r) => r[0] ?? '');
    d.lastRow = d.colA.length;
  }
  return snap;
}

// 모아 둔 쓰기를 시트에: 한 줄 붙이기는 append, 같은 줄 채우기는 update
async function flush(cfg, token, fetchUpstream, ops) {
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  for (const op of ops) {
    const values = op.values.map((row) => row.map(cellValue));
    let url, method;
    if (op.kind === 'append') {
      url = `${SHEETS}${cfg.sheet}/values/${encodeURIComponent(q(op.sheet) + '!A1')}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
      method = 'POST';
    } else {
      const end = colLetter(op.col + values[0].length - 1) + (op.row + values.length - 1);
      url = `${SHEETS}${cfg.sheet}/values/${encodeURIComponent(q(op.sheet) + '!' + colLetter(op.col) + op.row + ':' + end)}?valueInputOption=USER_ENTERED`;
      method = 'PUT';
    }
    const res = await fetchUpstream(url, { method, headers, body: JSON.stringify({ values }) });
    if (!res.ok) throw new Error(`sheet write ${res.status}`);
  }
}

export function createSurveyHandler(env, fetchUpstream = fetch, clock = () => new Date()) {
  const cfg = settings(env);
  return async function handler(request) {
    if (request.method !== 'POST') return json({ error: 'invalid' }, 405);
    const text = await request.text();
    if (text.length > MAX_BODY) return json({ error: 'invalid' }, 413);

    if (!cfg.ready) {   // 열쇠가 아직 없음 → Apps Script로 그대로 넘김
      const res = await fetchUpstream(cfg.fallback, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: text, redirect: 'follow' });
      if (!res.ok) return json({ error: 'server' }, 502);
      return json(await res.json());
    }

    try {
      const token = await accessToken(cfg, fetchUpstream);
      const snap = await snapshot(cfg, token, fetchUpstream, needsResultSheet(text));
      const { body, ops } = runDoPost(text, snap, clock());
      if (ops.length) {
        try { await flush(cfg, token, fetchUpstream, ops); }
        catch (err) {   // 저장 실패: Apps Script처럼 결과는 보여 주고 logged만 false
          console.error('survey write failed', err.message);
          if (body?.result && typeof body.result === 'object' && 'logged' in body.result) body.result.logged = false;
          else return json({ rid: body?.rid || '', error: 'server' });
        }
      }
      return json(body);
    } catch (err) {
      console.error('survey failed', err.message);
      return json({ error: 'server' });
    }
  };
}

const handler = createSurveyHandler(process.env);
export const POST = handler;
export const GET = handler;
