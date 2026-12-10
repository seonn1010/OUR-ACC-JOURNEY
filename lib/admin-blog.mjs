import { createPrivateKey, sign } from 'node:crypto';

const refreshMs = 60_000;
const github = 'https://api.github.com';

function snapshotOf(at, entries) {
  const timestamp = typeof at === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(at)
    ? Date.parse(`${at.replace(' ', 'T')}:00+09:00`) : Date.parse(at);
  if (!Number.isFinite(timestamp) || !Array.isArray(entries)) throw new Error('Invalid blog report');
  const rows = new Map();
  for (const entry of entries) {
    if (!Array.isArray(entry)) continue;
    const [day, count] = entry;
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
        !Number.isSafeInteger(count) || count < 0) continue;
    const date = new Date(day);
    if (!Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === day) rows.set(day, count);
  }
  return { at: new Date(timestamp).toISOString(), rows: [...rows] };
}

export function blogSnapshotFromHtml(html) {
  const declaration = /^[\t ]*const[\t ]+DATA\s*=\s*(\{[^\r\n]*\});[\t ]*\r?$/m.exec(html);
  if (!declaration) throw new Error('Blog data declaration not found');
  const { at, channels } = JSON.parse(declaration[1]);
  const blog = Array.isArray(channels) && channels.find(({ name }) => name === '블로그');
  if (!blog || !Array.isArray(blog.rows)) throw new Error('Blog channel not found');
  return snapshotOf(at, blog.rows.map(({ d, seen }) => [d, seen]));
}

// 희연블로그: 팀 저장소 신희연/project/admin/blog-insight/stats-latest.json (ego-browser가 매일 수집)
// { collected_at, blogs: { 아이디: { status: 'ok', uv: { 날짜: 순방문자 수 } } | { status: 'login_required' } } }
// 대식블로그와 같은 '순방문자 수'(uv)를 쓰고, 수집된 블로그들의 날짜별 합을 낸다
export const heeyeonBlogPath = '신희연/project/admin/blog-insight/stats-latest.json';

export function heeyeonSnapshotFromJson(text) {
  const { collected_at: at, blogs } = JSON.parse(text);
  if (!blogs || typeof blogs !== 'object') throw new Error('Blog insight not found');
  const sums = new Map();
  const collected = [];
  const missing = [];
  for (const [name, blog] of Object.entries(blogs)) {
    if (blog?.status !== 'ok' || !blog.uv || typeof blog.uv !== 'object') { missing.push(name); continue; }
    collected.push(name);
    for (const [day, count] of Object.entries(blog.uv)) sums.set(day, (sums.get(day) || 0) + count);
  }
  return { ...snapshotOf(at, [...sums].sort(([a], [b]) => a.localeCompare(b))), collected, missing };
}

function savedSnapshot(value) {
  try {
    const { at, rows } = JSON.parse(value);
    return snapshotOf(at, rows);
  } catch {
    return null;
  }
}

function appSettings(env) {
  const { ADMIN_BLOG_GITHUB_REPO: repo, ADMIN_BLOG_GITHUB_APP_ID: id, ADMIN_BLOG_GITHUB_APP_KEY: pem } = env;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo || '') || !/^\d+$/.test(id || '') || !pem) return null;
  try {
    const key = createPrivateKey(Buffer.from(pem, 'base64'));
    return key.asymmetricKeyType === 'rsa' ? { repo, id, key } : null;
  } catch {
    return null;
  }
}

function appJwt(settings, time) {
  const seconds = Math.floor(time / 1000);
  const encode = (object) => Buffer.from(JSON.stringify(object)).toString('base64url');
  const message = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({ iat: seconds - 60, exp: seconds + 480, iss: settings.id })}`;
  return `${message}.${sign('RSA-SHA256', Buffer.from(message), settings.key).toString('base64url')}`;
}

export function createBlogReader(env, fetchUpstream = fetch, now = Date.now) {
  const saved = savedSnapshot(env.ADMIN_BLOG_SNAPSHOT);
  return createRepoFileReader(env, fetchUpstream, now, {
    path: 'marketing/stats.html', parse: blogSnapshotFromHtml, saved,
  });
}

export function createHeeyeonBlogReader(env, fetchUpstream = fetch, now = Date.now) {
  return createRepoFileReader(env, fetchUpstream, now, { path: heeyeonBlogPath, parse: heeyeonSnapshotFromJson });
}

// 팀 저장소 파일 하나를 GitHub 앱으로 읽는다 (최대 1분 간격). 실패하면 마지막 성공 값 → 저장해 둔 값 순
function createRepoFileReader(env, fetchUpstream, now, { path, parse, saved = null }) {
  const settings = appSettings(env);
  const fallback = saved ? { status: 'snapshot', ...saved }
    : { status: settings ? 'unavailable' : 'none', at: null, rows: [] };
  if (!settings) return async () => fallback;
  const filePath = path.split('/').map(encodeURIComponent).join('/');

  let access;
  let lastGood;
  let cached;
  let refreshAt = 0;
  let pending;

  async function refresh() {
    const signal = AbortSignal.timeout(5500);
    const request = (path, authorization, { raw = false, body } = {}) => fetchUpstream(`${github}${path}`, {
      method: body ? 'POST' : 'GET', redirect: 'error', signal,
      headers: {
        Authorization: `Bearer ${authorization}`, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2026-03-10', ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body && JSON.stringify(body),
    });
    try {
      if (!access || access.expiresAt <= now() + refreshMs) {
        const jwt = appJwt(settings, now());
        const installation = await request(`/repos/${settings.repo}/installation`, jwt);
        if (!installation.ok) throw new Error('GitHub App installation unavailable');
        const { id } = await installation.json();
        if (!Number.isSafeInteger(id) || id <= 0) throw new Error('Invalid GitHub installation');
        const key = await request(`/app/installations/${id}/access_tokens`, jwt, { body: {
          repositories: [settings.repo.split('/')[1]], permissions: { contents: 'read' },
        } });
        if (!key.ok) throw new Error('Installation token unavailable');
        const { token, expires_at: expiry } = await key.json();
        const expiresAt = Date.parse(expiry);
        if (!token || !Number.isFinite(expiresAt)) throw new Error('Invalid installation token');
        access = { token, expiresAt };
      }
      const source = await request(`/repos/${settings.repo}/contents/${filePath}`, access.token, { raw: true });
      if (source.status === 401 || source.status === 404) access = null;
      if (!source.ok) throw new Error('Blog report unavailable');
      lastGood = parse(await source.text());
      return { status: 'live', ...lastGood };
    } catch {
      return lastGood ? { ...lastGood, status: 'stale' } : fallback;
    }
  }

  return async () => {
    if (cached && now() < refreshAt) return cached;
    pending ??= refresh().then((result) => {
      cached = result;
      refreshAt = now() + refreshMs;
      return result;
    }).finally(() => { pending = null; });
    return pending;
  };
}
