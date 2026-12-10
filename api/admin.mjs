import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { dailyStatistics, statisticsTabs } from '../lib/admin-statistics.mjs';
import { createBlogReader, createHeeyeonBlogReader } from '../lib/admin-blog.mjs';
import { funnelRanges, funnelTabs, instagramFunnel } from '../lib/admin-funnel.mjs';
import { surveyDashboard, surveyRanges, surveyTabs } from '../lib/admin-survey.mjs';

const siteOrigin = 'https://our-acc-journey.vercel.app';
const oauthCookie = '__Host-oaj-oauth';
const sessionCookie = '__Host-oaj-admin';
const oauthLifetime = 600;
const pageSize = 50;
const sheetsScope = 'https://www.googleapis.com/auth/spreadsheets.readonly';
const normalizeEmail = (value) => typeof value === 'string' ? value.trim().toLowerCase() : '';

function configuration(env) {
  const { ADMIN_GOOGLE_EMAIL, ADMIN_TEAM_GOOGLE_EMAILS = '', ADMIN_GOOGLE_SUB, ADMIN_SESSION_KEY, ADMIN_SPREADSHEET_ID,
    GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, ADMIN_ORIGIN = siteOrigin } = env;
  const ownerEmail = normalizeEmail(ADMIN_GOOGLE_EMAIL);
  if (!ownerEmail || !GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET ||
      !/^[\w-]{43}$/.test(ADMIN_SESSION_KEY || '') || !/^[\w-]+$/.test(ADMIN_SPREADSHEET_ID || '')) return null;
  const origin = URL.parse(ADMIN_ORIGIN);
  if (!origin || origin.origin !== ADMIN_ORIGIN ||
      !(origin.protocol === 'https:' || (origin.protocol === 'http:' && origin.hostname === 'localhost'))) return null;
  const allowedEmails = new Set([ownerEmail, ...ADMIN_TEAM_GOOGLE_EMAILS.split(/[,\s]+/).map(normalizeEmail).filter(Boolean)]);
  return {
    origin: origin.origin, ownerEmail, allowedEmails, ownerSubject: ADMIN_GOOGLE_SUB?.trim(),
    key: Buffer.from(ADMIN_SESSION_KEY, 'base64url'), spreadsheet: ADMIN_SPREADSHEET_ID,
    clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET,
    redirectUri: `${origin.origin}/api/admin`,
  };
}

function allowsAccount(config, email, subject) {
  return Boolean(subject) && config.allowedEmails.has(email) &&
    (email !== config.ownerEmail || !config.ownerSubject || subject === config.ownerSubject);
}

function cookie(name, value, maxAge) {
  return `${name}=${value}; Path=/; Max-Age=${maxAge}; Secure; HttpOnly; SameSite=Lax`;
}

function seal(name, data, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(name));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(data)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
}

function openCookie(request, name, key) {
  const prefix = `${name}=`;
  const value = request.headers.get('cookie')?.split(/;\s*/).find((part) => part.startsWith(prefix));
  if (!value) return null;
  try {
    const data = Buffer.from(value.slice(prefix.length), 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
    decipher.setAAD(Buffer.from(name));
    decipher.setAuthTag(data.subarray(12, 28));
    const payload = JSON.parse(Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]));
    return payload.expires > Date.now() ? payload : null;
  } catch {
    return null;
  }
}

function headers(cookies = []) {
  const result = new Headers({
    'Cache-Control': 'private, no-store, max-age=0', 'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex',
  });
  for (const value of cookies) result.append('Set-Cookie', value);
  return result;
}

function json(data, status = 200, cookies) {
  return Response.json(data, { status, headers: headers(cookies) });
}

function redirect(location, cookies) {
  const responseHeaders = headers(cookies);
  responseHeaders.set('Location', location);
  return new Response(null, { status: 303, headers: responseHeaders });
}

// 로그인 뒤 돌아갈 화면. ?view=dashboard(입력·설문 대시보드 단독)만 이어 준다
const homeFor = (view) => (view === 'dashboard' ? '/admin?view=dashboard' : '/admin');
const withError = (home, code) => `${home}${home.includes('?') ? '&' : '?'}error=${code}`;

function beginLogin(config, view) {
  const state = randomBytes(32).toString('base64url');
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: config.clientId, redirect_uri: config.redirectUri, response_type: 'code',
    scope: `openid email ${sheetsScope}`, state, code_challenge: challenge,
    code_challenge_method: 'S256', prompt: 'select_account',
  });
  if (config.allowedEmails.size === 1) url.searchParams.set('login_hint', config.ownerEmail);
  const flow = seal(oauthCookie, {
    state, verifier, view: view === 'dashboard' ? 'dashboard' : '', expires: Date.now() + oauthLifetime * 1000,
  }, config.key);
  return redirect(url.href, [cookie(oauthCookie, flow, oauthLifetime)]);
}

async function finishLogin(request, query, config, fetchGoogle) {
  const flow = openCookie(request, oauthCookie, config.key);
  const clear = [cookie(oauthCookie, '', 0)];
  const code = query.get('code');
  const home = homeFor(flow?.view);
  if (!flow || flow.state !== query.get('state') || !code) return redirect(withError(home, 'signin'), clear);

  try {
    const tokenReply = await fetchGoogle('https://oauth2.googleapis.com/token', {
      method: 'POST', body: new URLSearchParams({
        client_id: config.clientId, client_secret: config.clientSecret, code,
        code_verifier: flow.verifier, redirect_uri: config.redirectUri, grant_type: 'authorization_code',
      }),
    });
    if (!tokenReply.ok) return redirect(withError(home, 'signin'), clear);
    const { access_token: token, expires_in: lifetime, scope } = await tokenReply.json();
    if (!token || !Number.isFinite(lifetime) || lifetime <= 0) return redirect(withError(home, 'signin'), clear);
    if (scope && !scope.split(' ').includes(sheetsScope)) return redirect(withError(home, 'scope'), clear);
    const profileReply = await fetchGoogle('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!profileReply.ok) return redirect(withError(home, 'signin'), clear);
    const profile = await profileReply.json();
    const email = normalizeEmail(profile.email);
    const googleManagedEmail = email.endsWith('@gmail.com') || Boolean(profile.hd);
    const ownerMatchesSubject = email === config.ownerEmail && config.ownerSubject === profile.sub;
    if (profile.email_verified !== true || !allowsAccount(config, email, profile.sub) ||
        (!googleManagedEmail && !ownerMatchesSubject)) return redirect(withError(home, 'account'), clear);

    const maxAge = Math.min(3600, lifetime);
    const session = seal(sessionCookie, {
      token, email, subject: profile.sub, expires: Date.now() + maxAge * 1000,
    }, config.key);
    return redirect(home, [...clear, cookie(sessionCookie, session, maxAge)]);
  } catch {
    return redirect(withError(home, 'signin'), clear);
  }
}

class SheetError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
  }
}

async function readSheet(fetchGoogle, token, url) {
  const response = await fetchGoogle(url, { headers: { Authorization: `Bearer ${token}` } });
  if (response.ok) return response.json();
  if (response.status === 401) throw new SheetError(401, 'session');
  if (response.status === 404) throw new SheetError(404, 'sheet_missing');
  if (response.status === 403) {
    const details = (await response.json().catch(() => ({}))).error?.details || [];
    if (details.some(({ reason }) => reason === 'SERVICE_DISABLED')) throw new SheetError(503, 'sheet_api');
    throw new SheetError(403, 'sheet_access');
  }
  if (response.status === 429) throw new SheetError(429, 'sheet_busy');
  throw new SheetError(502, 'sheet_unavailable');
}

async function loadRecords(action, query, config, session, fetchGoogle, clock, readBlog) {
  const blog = action === 'stats' ? Promise.all([readBlog.daesik(), readBlog.heeyeon()]) : null;
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${config.spreadsheet}`;
  const fields = 'properties(title),sheets(properties(sheetId,title,index,sheetType))';
  const workbook = await readSheet(fetchGoogle, session.token, `${base}?${new URLSearchParams({ fields })}`);
  const tabs = (workbook.sheets || []).map(({ properties }) => properties)
    .filter((tab) => tab.sheetType === 'GRID').sort((a, b) => a.index - b.index)
    .map(({ sheetId, title }) => ({ id: sheetId, title }));
  if (action === 'workbook') return json({
    title: workbook.properties.title, tabs, email: session.email,
    source: `https://docs.google.com/spreadsheets/d/${config.spreadsheet}/edit`,
  });
  async function readTables(wanted) {
    const titles = wanted.filter((title) => tabs.some((tab) => tab.title === title));
    const tables = new Map();
    if (titles.length) {
      const params = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER' });
      for (const title of titles) params.append('ranges', `'${title}'`);
      const { valueRanges = [] } = await readSheet(fetchGoogle, session.token, `${base}/values:batchGet?${params}`);
      titles.forEach((title, index) => tables.set(title, valueRanges[index]?.values));
    }
    return tables;
  }
  if (action === 'stats') {
    const tables = await readTables(statisticsTabs);
    const [daesik, heeyeon] = await blog;
    return json(dailyStatistics(tables, clock(), daesik, heeyeon));
  }
  if (action === 'funnel') {
    const days = Number(query.get('days') ?? 14);
    if (!funnelRanges.includes(days)) return json({ error: 'range' }, 400);
    return json(instagramFunnel(await readTables(funnelTabs), clock(), days));
  }
  if (action === 'survey') {
    const days = Number(query.get('days') ?? 0);
    if (!surveyRanges.includes(days)) return json({ error: 'range' }, 400);
    return json(surveyDashboard(await readTables(surveyTabs), clock(), days));
  }

  const tab = tabs.find(({ id }) => String(id) === query.get('tab'));
  const requested = Number(query.get('page') ?? 1);
  if (!tab || !Number.isSafeInteger(requested) || requested < 1) return json({ error: 'range' }, 400);
  const range = `'${tab.title.replaceAll("'", "''")}'`;
  const result = await readSheet(fetchGoogle, session.token,
    `${base}/values/${encodeURIComponent(range)}?valueRenderOption=FORMATTED_VALUE`);
  const [columnHeaders = [], ...rows] = result.values || [];
  const records = rows.filter((row) => row.some((value) => value !== '' && value != null)).reverse();
  const pages = Math.max(1, Math.ceil(records.length / pageSize));
  const page = Math.min(pages, requested);
  const width = rows.reduce((max, row) => Math.max(max, row.length), columnHeaders.length);
  return json({
    headers: Array.from({ length: width }, (_, index) => columnHeaders[index] || `열 ${index + 1}`),
    rows: records.slice((page - 1) * pageSize, page * pageSize), total: records.length, page, pages,
  });
}

export function createAdminHandler(env, fetchUpstream = fetch, clock = () => new Date()) {
  const config = configuration(env);
  const readBlog = { daesik: createBlogReader(env, fetchUpstream), heeyeon: createHeeyeonBlogReader(env, fetchUpstream) };
  const fetchGoogle = (url, options) => fetchUpstream(url, {
    ...options, redirect: 'error', signal: AbortSignal.timeout(8000),
  });
  return async (request) => {
    if (!config) return json({ error: 'setup' }, 503);
    const url = new URL(request.url);
    if (url.origin !== config.origin) return json({ error: 'origin' }, 403);
    const query = url.searchParams;
    const callback = query.has('state') || query.has('code') || query.has('error');
    const action = query.get('action') || (callback ? 'callback' : 'workbook');
    if (action === 'logout' && request.method === 'POST') {
      if (request.headers.get('origin') !== config.origin) return json({ error: 'origin' }, 403);
      return json({}, 200, [cookie(sessionCookie, '', 0)]);
    }
    if (request.method !== 'GET') return json({ error: 'method' }, 405);
    if (action === 'login') return beginLogin(config, query.get('view'));
    if (action === 'callback') return finishLogin(request, url.searchParams, config, fetchGoogle);
    if (!['workbook', 'rows', 'stats', 'funnel', 'survey'].includes(action)) return json({ error: 'action' }, 404);

    const session = openCookie(request, sessionCookie, config.key);
    if (!session || !allowsAccount(config, session.email, session.subject)) {
      return json({ error: 'session' }, 401);
    }
    try {
      return await loadRecords(action, url.searchParams, config, session, fetchGoogle, clock, readBlog);
    } catch (error) {
      if (error instanceof SheetError) {
        const clear = error.status === 401 ? [cookie(sessionCookie, '', 0)] : [];
        return json({ error: error.message }, error.status, clear);
      }
      return json({ error: 'sheet_unavailable' }, 502);
    }
  };
}

const handler = createAdminHandler(process.env);
export const GET = handler;
export const POST = handler;
