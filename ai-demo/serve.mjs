// [시안] 로컬 확인용 서버. 저장소 파일을 그대로 보여 주고 POST /api/ask만 api/ask.js로 넘긴다.
// 키 넣기: 저장소 맨 위 .env.local 파일(메모장)에  GEMINI_API_KEY=키  한 줄. 이 파일은 깃에 안 올라간다 (.gitignore)
// 실행: node ai-demo/serve.mjs   → http://localhost:8090/ai-demo/   (키를 바꾸면 서버를 다시 켠다)
// 키가 없으면 AI 칸은 fallback(고정 문장)으로 나온다
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
// .env.local → process.env (파일 값이 터미널에서 넣은 값보다 먼저)
try {
  for (const line of readFileSync(join(root, '.env.local'), 'utf8').replace(/^﻿/, '').split(/\r?\n/)) {
    const m = /^\s*([A-Z_]+)\s*=\s*"?([^"]*?)"?\s*$/.exec(line);
    if (m && m[2]) process.env[m[1]] = m[2];
  }
} catch { /* 파일이 없으면 넘어간다 */ }
// 예시 글자("여기에_키")가 그대로 들어간 경우는 키가 없는 것으로 본다
if (/여기에|^\.\.\.$/.test(process.env.GEMINI_API_KEY || '')) delete process.env.GEMINI_API_KEY;
const { POST } = createRequire(import.meta.url)('../api/ask.js');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png' };
const port = Number(process.env.PORT || 8090);

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  if (url.pathname === '/api/ask') {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const out = await POST(new Request(url, { method: req.method, headers: req.headers, body: req.method === 'POST' ? Buffer.concat(chunks) : undefined }));
    res.writeHead(out.status, Object.fromEntries(out.headers));
    return res.end(await out.text());
  }
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
  if (path.startsWith('..') || /(^|[/\\])\./.test(path)) { res.writeHead(404); return res.end(); }
  if (!path || path.endsWith('/') || path.endsWith('\\')) path = join(path, 'index.html');
  try {
    const body = await readFile(join(root, path));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
}).listen(port, () => console.log(`시안: http://localhost:${port}/ai-demo/  (GEMINI_API_KEY ${process.env.GEMINI_API_KEY ? '있음' : '없음 → fallback'})`));
